var __dirname = typeof __dirname === 'string' ? __dirname : (process.env.LAMBDA_TASK_ROOT || process.cwd());
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const crypto = require('node:crypto');
const { inflateRawSync } = require('node:zlib');
const { promisify } = require('node:util');
const { getStore } = require('@netlify/blobs');

function loadLocalEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fsSync.existsSync(envPath)) return;
  for (const line of fsSync.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}
loadLocalEnv();

let serverlessMode = false;
const scrypt = promisify(crypto.scrypt);
const PORT = Number(process.env.ETARIM_API_PORT || 8083);
const HOST = '127.0.0.1';
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'store.json');
const GEMINI_API_KEY = process.env.ETARIM_GEMINI_API_KEY || process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.ETARIM_GEMINI_MODEL || 'gemini-3.5-flash-lite';
const ADMIN_USERNAME = process.env.ETARIM_ADMIN_USER || (require.main === module ? 'admin' : '');
const ADMIN_PASSWORD = process.env.ETARIM_ADMIN_PASSWORD || (require.main === module ? 'Tarim!Destek2026' : '');
const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
const sessions = new Map();
const responseCache = new Map();
let store = null;
let storeETag = null;
let saveQueue = Promise.resolve();

const DEFAULT_SETTINGS = {
  siteName: 'e-Tarım Destek',
  tagline: 'Tarım desteklerinizi tek yerden takip edin.',
  logoText: 'T',
  logoData: '',
  primaryColor: '#1B5E20',
  announcement: 'Hatırlatma: Mazot ve Gübre Desteği başvurusu için son 5 gün kaldı. Tek tuşla başvurunuzu tamamlayabilirsiniz.',
  supportEmail: '',
  supportPhone: '',
};

const INITIAL_APPLICATIONS = [];
const APPLICATION_STAGES = new Set(['Başvuruya Açık', 'İnceleniyor', 'Onaylandı', 'Cüzdana Aktarıldı', 'Reddedildi']);
const PROFILE_KEYS = ['fullName', 'age', 'gender', 'email', 'phone', 'cityDistrict', 'tcNo', 'cksNo', 'landSize', 'crops', 'bankName', 'iban', 'activities', 'agricultureCrops', 'agricultureLandSize', 'largeLivestockDetails', 'largeLivestockCount', 'smallLivestockDetails', 'smallLivestockCount', 'otherWork', 'otherProducts', 'otherScale'];

function normalizePhone(value = '') {
  return String(value).replace(/[^\d+]/g, '');
}

function normalizeActivities(value) {
  const labels = { agriculture: 'Tarım', livestock: 'Hayvancılık', other: 'Diğer çiftçilik işleri' };
  const allowed = new Set(Object.keys(labels));
  const items = Array.isArray(value) ? value : String(value || '').split(',').map((item) => item.trim());
  return [...new Set(items.map((item) => Object.hasOwn(labels, item) ? item : Object.keys(labels).find((key) => labels[key].toLocaleLowerCase('tr-TR') === String(item).toLocaleLowerCase('tr-TR'))).filter((item) => allowed.has(item)))];
}

function safeUser(user) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone,
    profile: user.profile,
    applications: user.applications,
    walletBalance: user.walletBalance,
    createdAt: user.createdAt,
  };
}

function send(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 3_500_000) throw Object.assign(new Error('İstek boyutu çok büyük.'), { statusCode: 413 });
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('İstek verisi okunamadı.'), { statusCode: 400 });
  }
}

function signedSessionToken(role, userId = null) {
  const session = { role, userId, expiresAt: Date.now() + SESSION_LIFETIME_MS };
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  const secret = process.env.ETARIM_SESSION_SECRET;
  if (!secret) throw Object.assign(new Error('Sunucu oturum anahtarı yapılandırılmamış.'), { statusCode: 503 });
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function getSession(req, role) {
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (serverlessMode) {
    const [payload, signature] = token.split('.');
    if (!payload || !signature || !process.env.ETARIM_SESSION_SECRET) return null;
    const expected = crypto.createHmac('sha256', process.env.ETARIM_SESSION_SECRET).update(payload).digest();
    let actual;
    try { actual = Buffer.from(signature, 'base64url'); } catch { return null; }
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    try {
      const session = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (!session || session.expiresAt < Date.now() || (role && session.role !== role)) return null;
      return session;
    } catch { return null; }
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now() || (role && session.role !== role)) return null;
  return session;
}

function createSession(role, userId = null) {
  if (serverlessMode) return signedSessionToken(role, userId);
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { role, userId, expiresAt: Date.now() + SESSION_LIFETIME_MS });
  return token;
}

async function loadNetlifyStore() {
  const blobs = getStore({ name: 'etarim-destek-data', consistency: 'strong' });
  const entry = await blobs.getWithMetadata('store.json', { type: 'json', consistency: 'strong' });
  storeETag = entry?.etag || null;
  const persisted = entry?.data;
  store = persisted && typeof persisted === 'object' ? persisted : { users: [], settings: DEFAULT_SETTINGS };
  store.users = Array.isArray(store.users) ? store.users : [];
  store.settings = { ...DEFAULT_SETTINGS, ...(store.settings || {}) };
}

function persistStore() {
  const snapshot = JSON.stringify(store, null, 2);
  if (serverlessMode) {
    const blobs = getStore({ name: 'etarim-destek-data', consistency: 'strong' });
    const writeOptions = storeETag ? { onlyIfMatch: storeETag } : { onlyIfNew: true };
    return blobs.set('store.json', snapshot, writeOptions).then((result) => {
      if (!result.modified) throw Object.assign(new Error('Veriler eş zamanlı değişti. Lütfen işlemi yeniden deneyin.'), { statusCode: 409 });
      storeETag = result.etag || storeETag;
    });
  }
  saveQueue = saveQueue.then(() => fs.writeFile(DATA_FILE, snapshot, 'utf8'));
  return saveQueue;
}
function validEmail(email) {
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function validAge(age) {
  return Number.isInteger(Number(age)) && Number(age) >= 13 && Number(age) <= 120;
}

function findDuplicateContact(email, phone, exceptId = null) {
  return store.users.find((user) => user.id !== exceptId && ((email && user.email === email) || (phone && user.phone === phone)));
}

async function hashPassword(password, salt) {
  return (await scrypt(password, salt, 64)).toString('hex');
}

async function updateUserProfile(user, submitted) {
  const email = String(submitted.email ?? user.email ?? '').trim().toLowerCase();
  const phone = normalizePhone(submitted.phone ?? user.phone ?? '');
  const profile = { ...user.profile };
  for (const key of PROFILE_KEYS) {
    if (Object.hasOwn(submitted, key)) profile[key] = key === 'activities' ? normalizeActivities(submitted[key]) : submitted[key];
  }
  profile.email = email;
  profile.phone = phone;
  if (!String(profile.fullName || '').trim()) throw Object.assign(new Error('Ad soyad boş bırakılamaz.'), { statusCode: 400 });
  if (!validAge(profile.age)) throw Object.assign(new Error('Yaş 13 ile 120 arasında bir tam sayı olmalı.'), { statusCode: 400 });
  if (Object.hasOwn(submitted, 'gender') && !['female', 'male', 'unspecified'].includes(String(profile.gender || ''))) throw Object.assign(new Error('Cinsiyet seçimini kontrol edin.'), { statusCode: 400 });
  if (!email && !phone) throw Object.assign(new Error('E-posta veya telefon numarasından en az biri gerekli.'), { statusCode: 400 });
  if (!validEmail(email)) throw Object.assign(new Error('Geçerli bir e-posta adresi girin.'), { statusCode: 400 });
  if (phone && phone.replace(/\D/g, '').length < 10) throw Object.assign(new Error('Telefon numarası en az 10 rakam içermeli.'), { statusCode: 400 });
  if (findDuplicateContact(email, phone, user.id)) throw Object.assign(new Error('Bu e-posta veya telefon başka bir kullanıcıda kayıtlı.'), { statusCode: 409 });
  user.email = email;
  user.phone = phone;
  user.profile = profile;
}

function userById(id) {
  return store.users.find((user) => user.id === id);
}

function getCached(key) {
  const entry = responseCache.get(key);
  if (!entry || entry.expiresAt < Date.now()) return null;
  return entry.value;
}

function setCached(key, value, ttlMs) {
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

async function fetchJson(url, timeoutMs = 12000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw Object.assign(new Error(`Dış servis yanıt vermedi (${response.status}).`), { statusCode: 502 });
  return response.json();
}

async function getWeather(city, district) {
  const cacheKey = `weather:${city}:${district}`.toLocaleLowerCase('tr-TR');
  const cached = getCached(cacheKey);
  if (cached) return cached;
  const searchName = district || city;
  const geocodeUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
  geocodeUrl.search = new URLSearchParams({ name: searchName, count: '12', language: 'tr', format: 'json' }).toString();
  const geocode = await fetchJson(geocodeUrl);
  const results = (geocode.results || []).filter((item) => item.country_code === 'TR');
  let place = results.find((item) => !district || String(item.admin1 || '').toLocaleLowerCase('tr-TR') === city.toLocaleLowerCase('tr-TR'));
  if (!place && district) {
    const cityUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
    cityUrl.search = new URLSearchParams({ name: city, count: '5', language: 'tr', format: 'json' }).toString();
    const cityGeocode = await fetchJson(cityUrl);
    place = (cityGeocode.results || []).find((item) => item.country_code === 'TR');
  }
  if (!place) throw Object.assign(new Error('Bu konum için hava durumu bulunamadı.'), { statusCode: 404 });
  const forecastUrl = new URL('https://api.open-meteo.com/v1/forecast');
  forecastUrl.search = new URLSearchParams({
    latitude: String(place.latitude),
    longitude: String(place.longitude),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    forecast_days: '3',
    timezone: 'auto',
  }).toString();
  const forecast = await fetchJson(forecastUrl);
  return setCached(cacheKey, {
    location: `${place.name}${place.admin1 ? `, ${place.admin1}` : ''}`,
    current: forecast.current,
    daily: forecast.daily,
    attribution: 'Open-Meteo',
  }, 15 * 60 * 1000);
}

async function askGemini(prompt) {
  if (!GEMINI_API_KEY) throw Object.assign(new Error('Yapay zekâ servisi yapılandırılmamış.'), { statusCode: 503 });
  let response;
  try {
    response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(GEMINI_MODEL) + ':generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
      signal: AbortSignal.timeout(45000),
    });
  } catch {
    throw Object.assign(new Error('Yapay zekâ servisine bağlanılamadı. Lütfen yeniden deneyin.'), { statusCode: 502 });
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = response.status === 429 ? 'Yapay zekâ kullanım sınırına ulaşıldı. Bir süre sonra yeniden deneyin.' : 'Yapay zekâ servisine şu anda ulaşılamıyor. Yönetici API ayarlarını kontrol edebilir.';
    throw Object.assign(new Error(message), { statusCode: response.status === 429 ? 429 : 502 });
  }
  const text = (result.candidates?.[0]?.content?.parts || []).filter(part => !part.thought).map(part => part.text || '').join('\n').trim();
  if (!text) throw Object.assign(new Error('Yapay zekâ yanıt oluşturamadı. Yeniden deneyin.'), { statusCode: 502 });
  return { text, sources: [] };
}

function parseJsonResponse(text) {
  const clean = String(text || '').replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try { return JSON.parse(clean.slice(start, end + 1)); } catch { return null; }
}

function safeSourceUrl(value) {
  try {
    const url = new URL(String(value || ''));
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    const host = url.hostname.toLocaleLowerCase('en-US');
    const official = host.endsWith('.gov.tr') || [
      'gov.tr', 'tkdk.gov.tr', 'tarsim.gov.tr', 'ziraatbank.com.tr', 'yatirimadestek.gov.tr',
    ].some((domain) => host === domain || host.endsWith(`.${domain}`));
    return official ? url.toString() : '';
  } catch { return ''; }
}

function profileSummary(profile = {}) {
  return JSON.stringify({
    location: profile.cityDistrict || '',
    activities: profile.activities || [],
    crops: profile.agricultureCrops || profile.crops || '',
    landSize: profile.agricultureLandSize || profile.landSize || '',
    largeLivestock: [profile.largeLivestockDetails || '', profile.largeLivestockCount || ''].join(' '),
    smallLivestock: [profile.smallLivestockDetails || '', profile.smallLivestockCount || ''].join(' '),
    otherWork: [profile.otherWork || '', profile.otherProducts || '', profile.otherScale || ''].join(' '),
  });
}

async function getAiNews() {
  return { items: await getLocalNews(), sources: [], searchQueries: [] };
}

async function getLocalNews() {
  const newsDir = path.join(DATA_DIR, 'news');
  let names;
  try {
    names = (await fs.readdir(newsDir, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, 'tr'));
  } catch {
    return [];
  }

  const items = [];
  for (const name of names) {
    try {
      const contents = await fs.readFile(path.join(newsDir, name), 'utf8');
      const parsed = JSON.parse(contents);
      const records = Array.isArray(parsed) ? parsed : Array.isArray(parsed.items) ? parsed.items : [parsed];
      for (const record of records) {
        if (!record || typeof record !== 'object') continue;
        const title = String(record.title || '').trim().slice(0, 180);
        const summary = String(record.summary || '').trim().slice(0, 800);
        if (!title || !summary) continue;
        let url = '';
        try {
          const parsedUrl = new URL(String(record.url || ''));
          if (['http:', 'https:'].includes(parsedUrl.protocol)) url = parsedUrl.toString();
        } catch {}
        items.push({ title, summary, date: String(record.date || '').slice(0, 50), url });
        if (items.length >= 20) return items;
      }
    } catch {
      // Ignore malformed files so one incomplete story does not hide other news.
    }
  }
  return items;
}

async function getAiAssistantKnowledge() {
  const knowledgePath = path.join(DATA_DIR, 'ai-assistant.json');
  try {
    const contents = await fs.readFile(knowledgePath, 'utf8');
    const parsed = JSON.parse(contents.replace(/^\uFEFF/, ''));
    const faq = Array.isArray(parsed.faq) ? parsed.faq : [];
    const misconceptions = Array.isArray(parsed.misconceptions) ? parsed.misconceptions : [];
    return {
      faq: faq.map((item) => ({
        question: String(item?.question || '').trim().slice(0, 300),
        answer: String(item?.answer || '').trim().slice(0, 1600),
      })).filter((item) => item.question && item.answer).slice(0, 100),
      misconceptions: misconceptions.map((item) => ({
        claim: String(item?.claim || '').trim().slice(0, 300),
        truth: String(item?.truth || '').trim().slice(0, 1600),
      })).filter((item) => item.claim && item.truth).slice(0, 100),
    };
  } catch {
    return { faq: [], misconceptions: [] };
  }
}

async function getAiSupports(profile = {}) {
  const catalogPath = path.join(DATA_DIR, 'supports', 'catalog.json');
  let catalog;
  try {
    const contents = await fs.readFile(catalogPath, 'utf8');
    catalog = JSON.parse(contents.replace(/^\uFEFF/, ''));
  } catch {
    return { items: [], sources: [], searchQueries: [] };
  }
  const catalogItems = Array.isArray(catalog.items) ? catalog.items : [];
  const activities = new Set(Array.isArray(profile.activities) ? profile.activities : []);
  const age = Number(profile.age) || 0;
  const gender = String(profile.gender || 'unspecified');
  const crops = normalizeSupportText(profile.agricultureCrops || profile.crops || '');
  const largeAnimals = normalizeSupportText(`${profile.largeLivestockDetails || ''} ${profile.largeLivestockCount || ''}`);
  const smallAnimals = normalizeSupportText(`${profile.smallLivestockDetails || ''} ${profile.smallLivestockCount || ''}`);
  const work = normalizeSupportText(`${profile.otherWork || ''} ${profile.otherProducts || ''} ${profile.otherScale || ''}`);
  const livestockText = `${largeAnimals} ${smallAnimals}`;
  const hasAnyActivity = activities.size > 0;
  const hasCrop = (terms = []) => terms.some((term) => {
    const normalizedTerm = normalizeSupportText(term);
    if (normalizedTerm === 'misir' && crops.includes('silajlik misir')) return false;
    return crops.includes(normalizedTerm);
  });
  const youthOrWoman = (limit, inclusive = false) => gender === 'female' || (age > 0 && (inclusive ? age <= limit : age < limit));
  const knownCropTerms = catalogItems.flatMap((item) => item.cropTerms || []).filter(Boolean);
  const cropEntries = crops.split(/[,;\/\n]+|\s+ve\s+/).map((entry) => entry.trim()).filter(Boolean);
  const hasOtherCrop = cropEntries.some((entry) => !knownCropTerms.some((term) => entry.includes(normalizeSupportText(term))));
  const cattle = activities.has('livestock') && /sigir|inek|ineg|dana|buyukbas|buyuk bas|tosun|duve/.test(largeAnimals);
  const buffalo = activities.has('livestock') && /manda|malak/.test(largeAnimals);
  const sheepGoat = activities.has('livestock') && /koyun|keci|kucukbas|kuzu|oglak/.test(smallAnimals);
  const beekeeping = /aricilik|ari | kovan|kovan |bal uret|balcilik/.test(`${work} `);
  const eligibleFor = (item) => {
    if (item.activities?.length && !item.activities.some((activity) => activities.has(activity))) return false;
    if (item.condition === 'youngOrWomen41') return hasAnyActivity && youthOrWoman(41);
    if (item.condition === 'youngOrWomen40') return hasAnyActivity && youthOrWoman(40);
    if (item.condition === 'youngCredit') return hasAnyActivity && age >= 18 && age <= 41;
    if (item.condition === 'womenCredit' || item.condition === 'womenCooperative') return hasAnyActivity && gender === 'female';
    if (item.condition === 'tarsimYouthWomen') return youthOrWoman(40, true);
    if (item.condition === 'livestockYouthWomen') return activities.has('livestock') && youthOrWoman(41);
    if (item.condition === 'crop') return activities.has('agriculture') && hasCrop(item.cropTerms);
    if (item.condition === 'otherCrop') return activities.has('agriculture') && hasOtherCrop;
    if (item.condition === 'certifiedSeed') return activities.has('agriculture') && hasCrop(item.cropTerms);
    if (item.condition === 'waterRestriction') return activities.has('agriculture') && hasCrop(item.cropTerms);
    if (item.condition === 'agriculture') return activities.has('agriculture');
    if (item.condition === 'farmInsurance') return activities.has('agriculture') || activities.has('livestock');
    if (item.condition === 'cattle') return cattle;
    if (item.condition === 'buffalo') return buffalo;
    if (item.condition === 'largeLivestock') return cattle || buffalo;
    if (item.condition === 'sheepGoat') return sheepGoat;
    if (item.condition === 'angoraGoat') return activities.has('livestock') && /ankara kecisi|tiftik/.test(smallAnimals);
    if (item.condition === 'shepherd') return activities.has('livestock') && (Number(profile.largeLivestockCount) > 0 || Number(profile.smallLivestockCount) > 0);
    if (item.condition === 'beekeeping') return beekeeping;
    if (item.condition === 'beekeepingYouthWomen') return beekeeping && youthOrWoman(41);
    if (item.condition === 'silkworm') return /ipek bocek|ipekbocek|yas koza/.test(work);
    if (item.condition === 'livestockConservation') return activities.has('livestock');
    if (item.condition === 'aquaculture') return /su urun|alabalik|levrek|cipura|midye|balik yetistir/.test(work);
    if (item.condition === 'ruralInvestment' || item.condition === 'anyFarmer') return hasAnyActivity;
    return false;
  };
  const items = catalogItems.filter(eligibleFor).map((item) => ({
    title: String(item.title || '').slice(0, 180),
    summary: String(item.summary || '').slice(0, 500),
    amount: String(item.amount || 'Belgede belirtilmemiş').slice(0, 150),
    deadline: 'Belgede belirtilmemiş',
    eligibility: String(item.eligibility || '').slice(0, 500),
    sourceUrl: '',
    badge: ['youngOrWomen41', 'youngOrWomen40', 'tarsimYouthWomen', 'livestockYouthWomen', 'beekeepingYouthWomen'].includes(item.condition)
      ? 'Genç / Kadın'
      : item.condition === 'youngCredit' ? 'Genç Çiftçi'
        : ['womenCredit', 'womenCooperative'].includes(item.condition) ? 'Kadın Çiftçi' : '',
  })).filter((item) => item.title && item.summary);
  return { items, sources: [], searchQueries: [] };
}

function normalizeSupportText(value) {
  return String(value || '').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').trim();
}

async function recommendationsFromWord(profile = {}) {
  const zip = await fs.readFile(path.join(__dirname, 'öneriler.docx'));
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i -= 1) if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Öneri belgesi okunamadı.');
  const count = zip.readUInt16LE(eocd + 10);
  let cursor = zip.readUInt32LE(eocd + 16);
  let xml = '';
  for (let i = 0; i < count; i += 1) {
    if (zip.readUInt32LE(cursor) !== 0x02014b50) break;
    const method = zip.readUInt16LE(cursor + 10);
    const size = zip.readUInt32LE(cursor + 20);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    if (name === 'word/document.xml') {
      const local = zip.readUInt32LE(cursor + 42);
      const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const compressed = zip.subarray(dataStart, dataStart + size);
      xml = (method === 8 ? inflateRawSync(compressed) : compressed).toString('utf8');
      break;
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const paragraphs = [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map((p) => [...p[1].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map((t) => decode(t[1])).join('').trim()).filter(Boolean);
  const segments = { 1: 'field', 2: 'orchard', 3: 'vegetable', 4: 'cattle', 5: 'sheep', 6: 'beekeeping', 7: 'poultry', 8: 'aquaculture' };
  const groups = {};
  let current = '';
  for (const paragraph of paragraphs) {
    const heading = paragraph.match(/^(\d+)\s*\./);
    if (heading && segments[heading[1]]) { current = segments[heading[1]]; groups[current] ||= []; continue; }
    const entry = paragraph.match(/^([^:：]+)[:：]\s*(.+)$/);
    if (current && entry) groups[current].push({ title: entry[1].trim(), summary: entry[2].trim() });
  }

  const activities = new Set(Array.isArray(profile.activities) ? profile.activities : []);
  const crops = normalizeSupportText(profile.agricultureCrops || profile.crops || '');
  const work = normalizeSupportText([profile.otherWork, profile.otherProducts, profile.otherScale].filter(Boolean).join(' '));
  const large = normalizeSupportText(profile.largeLivestockDetails || '');
  const small = normalizeSupportText(profile.smallLivestockDetails || '');
  const topics = [];
  if (activities.has('agriculture')) {
    if (/elma|kayisi|findik|zeytin|uzum|bag|meyve|armut|kiraz|seftali/.test(crops)) topics.push('orchard');
    if (/sera|sebze|mantar|domates|biber|salatalik|patlican|marul/.test(crops)) topics.push('vegetable');
    if (!topics.length || /bugday|arpa|misir|aycicegi|baklagil|patates|hububat|nohut|mercimez|fig/.test(crops)) topics.push('field');
  }
  if (activities.has('livestock')) {
    if (large) topics.push('cattle');
    if (small) topics.push('sheep');
    if (!large && !small) topics.push('cattle', 'sheep');
  }
  if (/ari|kovan|aricilik/.test(work)) topics.push('beekeeping');
  if (/kanatli|tavuk|kaz|hindi|yumurta|pili[cç]/.test(work)) topics.push('poultry');
  if (/su urun|balik|alabalik|levrek|cipura|midye/.test(work)) topics.push('aquaculture');
  if (activities.has('other') && !topics.length && !work) return { items: [] };

  const queues = [...new Set(topics)].map((segment) => (groups[segment] || []).map((item) => ({ ...item, segment })));
  const selected = [];
  while (selected.length < 5 && queues.some((queue) => queue.length)) {
    for (const queue of queues) {
      if (selected.length >= 5) break;
      const item = queue.shift();
      if (item && !selected.some((old) => old.title === item.title)) selected.push(item);
    }
  }
  const activityLabels = { field: 'Tarla bitkileri', orchard: 'Meyvecilik ve bağcılık', vegetable: 'Sebzecilik ve örtü altı', cattle: 'Büyükbaş hayvancılık', sheep: 'Küçükbaş hayvancılık', beekeeping: 'Arıcılık', poultry: 'Kanatlı hayvancılık', aquaculture: 'Su ürünleri' };
  return selected.slice(0, 5).map((item) => ({ ...item, kind: 'recommendation', amount: '', deadline: '', eligibility: '', sourceUrl: '', badge: activityLabels[item.segment] || 'Önerilen bilgi' }));
}
async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
  const method = req.method || 'GET';
  const pathname = url.pathname;

  if (method === 'GET' && pathname === '/api/site-settings') {
    return send(res, 200, { settings: store.settings });
  }

  if (method === 'POST' && pathname === '/api/register') {
    const input = await readBody(req);
    const profile = input.profile || {};
    const fullName = `${String(profile.firstName || '').trim()} ${String(profile.lastName || '').trim()}`.trim();
    const email = String(profile.email || '').trim().toLowerCase();
    const phone = normalizePhone(profile.phone || '');
    const age = Number(profile.age);
    const gender = String(profile.gender || '');
    const password = String(input.password || '');
    const allowedActivities = new Set(['agriculture', 'livestock', 'other']);
    const activities = Array.isArray(profile.activities) ? [...new Set(profile.activities.filter((activity) => allowedActivities.has(activity)))] : [];
    if (!fullName || !validAge(age) || !['female', 'male', 'unspecified'].includes(gender) || !profile.cityDistrict || password.length < 8 || activities.length === 0) {
      return send(res, 400, { error: 'Ad, soyad, yaş, cinsiyet tercihi, il/ilçe ve en az 8 karakterlik şifre gerekli.' });
    }
    if (activities.includes('agriculture') && (!String(profile.agricultureCrops || '').trim() || !String(profile.agricultureLandSize || '').trim())) {
      return send(res, 400, { error: 'Tarım alanında ekilen ürünleri ve tarla büyüklüğünü yazın.' });
    }
    if (activities.includes('livestock') && !((String(profile.largeLivestockDetails || '').trim() && String(profile.largeLivestockCount || '').trim()) || (String(profile.smallLivestockDetails || '').trim() && String(profile.smallLivestockCount || '').trim()))) {
      return send(res, 400, { error: 'Hayvancılık alanında büyükbaş veya küçükbaş bilgisinden en az birini doldurun.' });
    }
    if (activities.includes('other') && (!String(profile.otherWork || '').trim() || !String(profile.otherProducts || '').trim() || !String(profile.otherScale || '').trim())) {
      return send(res, 400, { error: 'Diğer işler alanındaki tüm bilgileri doldurun.' });
    }
    if (!email && !phone) return send(res, 400, { error: 'E-posta veya telefon numarasından en az biri gerekli.' });
    if (!validEmail(email)) return send(res, 400, { error: 'Geçerli bir e-posta adresi girin.' });
    if (phone && phone.replace(/\D/g, '').length < 10) return send(res, 400, { error: 'Telefon numarası en az 10 rakam içermeli.' });
    if (findDuplicateContact(email, phone)) return send(res, 409, { error: 'Bu e-posta veya telefon numarası zaten kayıtlı.' });

    const id = crypto.randomUUID();
    const passwordSalt = crypto.randomBytes(16).toString('hex');
    const passwordHash = await hashPassword(password, passwordSalt);
    const user = {
      id, email, phone, passwordSalt, passwordHash,
      profile: { ...profile, activities, fullName, email, phone, age, gender },
      applications: INITIAL_APPLICATIONS.map((application) => ({ ...application })),
      walletBalance: 4250,
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    await persistStore();
    const token = createSession('user', id);
    return send(res, 201, { token, user: safeUser(user) });
  }

  if (method === 'POST' && pathname === '/api/login') {
    const input = await readBody(req);
    const identifier = String(input.identifier || '').trim().toLowerCase();
    const phoneIdentifier = normalizePhone(identifier);
    const user = store.users.find((item) => (item.email && item.email === identifier) || (item.phone && item.phone === phoneIdentifier));
    if (!user) return send(res, 401, { error: 'E-posta/telefon veya şifre hatalı.' });
    const attemptedHash = await hashPassword(String(input.password || ''), user.passwordSalt);
    const expected = Buffer.from(user.passwordHash, 'hex');
    const actual = Buffer.from(attemptedHash, 'hex');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return send(res, 401, { error: 'E-posta/telefon veya şifre hatalı.' });
    const token = createSession('user', user.id);
    return send(res, 200, { token, user: safeUser(user) });
  }

  if (method === 'POST' && pathname === '/api/admin/login') {
    const input = await readBody(req);
    if (!ADMIN_USERNAME || !ADMIN_PASSWORD) return send(res, 503, { error: 'Yönetici hesabı Netlify ortam değişkenlerinde yapılandırılmalı.' });
    if (String(input.username || '').trim() !== ADMIN_USERNAME || String(input.password || '') !== ADMIN_PASSWORD) {
      return send(res, 401, { error: 'Yönetici kullanıcı adı veya şifresi hatalı.' });
    }
    return send(res, 200, { token: createSession('admin') });
  }

  if (pathname.startsWith('/api/admin/')) {
    const session = getSession(req, 'admin');
    if (!session) return send(res, 401, { error: 'Yönetici oturumunun süresi doldu. Yeniden giriş yapın.' });

    if (method === 'GET' && pathname === '/api/admin/users') {
      return send(res, 200, { users: store.users.map(safeUser) });
    }
    if (method === 'GET' && pathname === '/api/admin/site-settings') {
      return send(res, 200, { settings: store.settings });
    }
    if (method === 'PUT' && pathname === '/api/admin/site-settings') {
      const input = await readBody(req);
      const siteName = String(input.siteName || '').trim();
      const primaryColor = String(input.primaryColor || '').trim();
      const supportEmail = String(input.supportEmail || '').trim();
      const supportPhone = String(input.supportPhone || '').trim();
      if (!siteName) return send(res, 400, { error: 'Site adı boş bırakılamaz.' });
      if (!/^#[0-9a-fA-F]{6}$/.test(primaryColor)) return send(res, 400, { error: 'Tema rengi #RRGGBB biçiminde olmalı.' });
      if (!validEmail(supportEmail)) return send(res, 400, { error: 'Destek e-posta adresi geçerli değil.' });
      if (supportPhone && supportPhone.replace(/\D/g, '').length < 10) return send(res, 400, { error: 'Destek telefonu en az 10 rakam içermeli.' });
      const logoData = String(input.logoData || '');
      if (logoData && (!/^data:image\/(png|jpeg|webp);base64,/i.test(logoData) || logoData.length > 1_950_000)) {
        return send(res, 400, { error: 'Logo PNG, JPEG veya WebP olmalı ve 1,4 MB sınırını aşmamalı.' });
      }
      store.settings = {
        siteName,
        tagline: String(input.tagline || '').trim(),
        logoText: String(input.logoText || 'T').trim().slice(0, 4),
        logoData,
        primaryColor,
        announcement: String(input.announcement || '').trim(),
        supportEmail,
        supportPhone,
      };
      await persistStore();
      return send(res, 200, { settings: store.settings });
    }

    const userMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (method === 'PATCH' && userMatch) {
      const user = userById(userMatch[1]);
      if (!user) return send(res, 404, { error: 'Kullanıcı bulunamadı.' });
      await updateUserProfile(user, await readBody(req));
      await persistStore();
      return send(res, 200, { user: safeUser(user) });
    }
    const applicationMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/applications\/([^/]+)$/);
    if (method === 'PATCH' && applicationMatch) {
      const user = userById(applicationMatch[1]);
      const application = user?.applications.find((item) => item.id === applicationMatch[2]);
      if (!application) return send(res, 404, { error: 'Başvuru bulunamadı.' });
      const { status } = await readBody(req);
      if (!APPLICATION_STAGES.has(status)) return send(res, 400, { error: 'Geçersiz başvuru aşaması.' });
      application.status = status;
      await persistStore();
      return send(res, 200, { user: safeUser(user) });
    }
    return send(res, 404, { error: 'Yönetim API uç noktası bulunamadı.' });
  }

  const userSession = getSession(req, 'user');
  if ((pathname.startsWith('/api/ai/') || pathname === '/api/weather') && !userSession) {
    return send(res, 401, { error: 'Bu bilgi için kullanıcı girişi gerekli.' });
  }
  if (method === 'GET' && pathname === '/api/ai/knowledge') {
    return send(res, 200, { knowledge: await getAiAssistantKnowledge() });
  }
  if (method === 'GET' && pathname === '/api/weather') {
    const user = userById(userSession.userId);
    const [city = '', district = ''] = String(user?.profile?.cityDistrict || '').split('/').map((part) => part.trim());
    if (!city) return send(res, 400, { error: 'Hava durumu için profilinizde il ve ilçe bilgisi bulunamadı.' });
    return send(res, 200, { weather: await getWeather(city, district) });
  }
  if (method === 'POST' && pathname === '/api/ai/news') {
    const user = userById(userSession.userId);
    return send(res, 200, await getAiNews(user?.profile || {}));
  }
  if (method === 'POST' && pathname === '/api/ai/supports') {
    const user = userById(userSession.userId);
    return send(res, 200, await getAiSupports(user?.profile || {}));
  }
  if (method === 'POST' && pathname === '/api/ai/recommendations') {
    const user = userById(userSession.userId);
    return send(res, 200, { items: await recommendationsFromWord(user?.profile || {}) });
  }
  if (method === 'POST' && pathname === '/api/ai/chat') {
    const user = userById(userSession.userId);
    const question = String((await readBody(req)).question || '').trim();
    if (!question) return send(res, 400, { error: 'Sorunuzu yazın veya söyleyin.' });
    if (question.length > 2000) return send(res, 413, { error: 'Soru en fazla 2.000 karakter olabilir.' });
    const profile = profileSummary(user?.profile || {});
    const answer = await askGemini(`Sen Türkiye'de çiftçilere yardımcı olan bir tarım danışmanısın. Web'de arama yapma; yalnızca mevcut bilgilerinle kullanıcının sorusuna açık, kısa ve anlaşılır Türkçe ile cevap ver. Destek, başvuru veya mevzuat konularında emin olmadığın güncel ayrıntıları kesin bilgi gibi sunma; kullanıcıyı ilgili resmî kurumdan doğrulamaya yönlendir. Kullanıcının kayıtlı çalışma ve konum bilgileri: ${profile}. Kullanıcının sorusu: ${question}`);
    return send(res, 200, { answer: answer.text, sources: answer.sources });
  }
  if (pathname.startsWith('/api/me') && !userSession) return send(res, 401, { error: 'Oturum süresi doldu. Yeniden giriş yapın.' });
  if (method === 'GET' && pathname === '/api/me') {
    const user = userById(userSession.userId);
    return user ? send(res, 200, { user: safeUser(user) }) : send(res, 404, { error: 'Kullanıcı bulunamadı.' });
  }
  if (method === 'PATCH' && pathname === '/api/me/profile') {
    const user = userById(userSession.userId);
    if (!user) return send(res, 404, { error: 'Kullanıcı bulunamadı.' });
    await updateUserProfile(user, await readBody(req));
    await persistStore();
    return send(res, 200, { user: safeUser(user) });
  }
  const advanceMatch = pathname.match(/^\/api\/me\/applications\/([^/]+)\/advance$/);
  if (method === 'POST' && advanceMatch) {
    const user = userById(userSession.userId);
    const application = user?.applications.find((item) => item.id === advanceMatch[1]);
    if (!application) return send(res, 404, { error: 'Başvuru bulunamadı.' });
    if (application.status === 'Başvuruya Açık') application.status = 'İnceleniyor';
    else if (application.status === 'İnceleniyor') application.status = 'Onaylandı';
    else if (application.status === 'Onaylandı') {
      application.status = 'Cüzdana Aktarıldı';
      user.walletBalance += Number(application.amount || 0);
    } else return send(res, 409, { error: 'Bu başvuru için ilerletilecek aşama yok.' });
    await persistStore();
    return send(res, 200, { user: safeUser(user) });
  }
  if (method === 'POST' && pathname === '/api/me/transfer') {
    const user = userById(userSession.userId);
    if (!user || user.walletBalance <= 0) return send(res, 400, { error: 'Aktarılacak bakiye bulunmuyor.' });
    user.walletBalance = 0;
    await persistStore();
    return send(res, 200, { user: safeUser(user) });
  }

  return send(res, 404, { error: 'API adresi bulunamadı.' });
}

let netlifyQueue = Promise.resolve();
function handleNetlifyRequest(req, res) {
  const task = netlifyQueue.then(async () => {
    serverlessMode = true;
    await loadNetlifyStore();
    return route(req, res);
  });
  netlifyQueue = task.catch(() => {});
  return task;
}
async function start() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    store = JSON.parse(await fs.readFile(DATA_FILE, 'utf8'));
    store.users = Array.isArray(store.users) ? store.users : [];
    store.settings = { ...DEFAULT_SETTINGS, ...(store.settings || {}) };
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    store = { users: [], settings: DEFAULT_SETTINGS };
    await persistStore();
  }

  const placeholderIds = new Set(['mazot-gubre-2026', 'sertifikali-tohum']);
  let migratedPlaceholders = false;
  for (const user of store.users) {
    if (!Array.isArray(user.applications)) user.applications = [];
    const filtered = user.applications.filter((application) => !placeholderIds.has(String(application.id)));
    if (filtered.length !== user.applications.length) {
      user.applications = filtered;
      migratedPlaceholders = true;
    }
  }
  if (migratedPlaceholders) await persistStore();

  const server = http.createServer((req, res) => {
    const origin = req.headers.origin;
    if (origin && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }
    route(req, res).catch((error) => {
      if (res.headersSent) return res.end();
      console.error('API error:', error.message);
      send(res, error.statusCode || 500, { error: error.statusCode ? error.message : 'Yerel veri sunucusunda bir hata oluştu.' });
    });
  });
  server.listen(PORT, HOST, () => console.log(`e-Tarım yerel veri sunucusu http://${HOST}:${PORT} adresinde çalışıyor. Veriler: ${DATA_FILE}. Gemini: ${GEMINI_API_KEY ? 'anahtar yüklendi' : 'anahtar eksik'}.`));
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Yerel veri sunucusu başlatılamadı:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { handleNetlifyRequest };




