import React, { useState, useRef, useEffect } from 'react';
import {
  StyleSheet, Text, View, TouchableOpacity, ScrollView,
  TextInput, ActivityIndicator, Alert, SafeAreaView, Image, Linking
} from 'react-native';
import * as Speech from 'expo-speech';
import { TURKEY_PROVINCES } from './turkiyeProvinces';
import AuthScreen from './AuthScreen';
import AdminPanel from './AdminPanel';
import { apiRequest } from './api';

const DEFAULT_BRANDING = {
  siteName: 'e-Tarım Destek',
  tagline: 'Tarım desteklerinizi tek yerden takip edin.',
  logoText: 'T',
  logoData: '',
  primaryColor: '#1B5E20',
  announcement: 'Hatırlatma: Mazot ve Gübre Desteği başvurusu için son 5 gün kaldı. Tek tuşla başvurunuzu tamamlayabilirsiniz.',
  supportEmail: '',
  supportPhone: '',
};

export default function App() {
  const [branding, setBranding] = useState(DEFAULT_BRANDING);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdminRoute, setIsAdminRoute] = useState(() => typeof window !== 'undefined' && window.location.pathname === '/admin');
  const [authMode, setAuthMode] = useState('login');
  const [authToken, setAuthToken] = useState('');
  const [authError, setAuthError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginForm, setLoginForm] = useState({ identifier: '', password: '' });
  const [registerForm, setRegisterForm] = useState({ firstName: '', lastName: '', age: '', gender: '', contact: '', password: '', provinceId: '', district: '', activities: [], agricultureCrops: '', agricultureLandSize: '', largeLivestockDetails: '', largeLivestockCount: '', smallLivestockDetails: '', smallLivestockCount: '', otherWork: '', otherProducts: '', otherScale: '' });
  const [provinceSearch, setProvinceSearch] = useState('');
  const [districtSearch, setDistrictSearch] = useState('');
  const [openLocationList, setOpenLocationList] = useState('');
  const [districts, setDistricts] = useState([]);
  const [districtLoading, setDistrictLoading] = useState(false);
  const [districtError, setDistrictError] = useState('');
  const [districtRetry, setDistrictRetry] = useState(0);
  const [activeTab, setActiveTab] = useState('home');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeSpeechId, setActiveSpeechId] = useState('');
  const [turkishVoiceId, setTurkishVoiceId] = useState('');
  const speechTokenRef = useRef(0);
  const [isListening, setIsListening] = useState(false);
  const inputRef = useRef(null);
  const voiceRecognitionRef = useRef(null);
  const [weatherInfo, setWeatherInfo] = useState(null);
  const [newsItems, setNewsItems] = useState([]);
  const [showAllNews, setShowAllNews] = useState(false);
  const [supportSuggestions, setSupportSuggestions] = useState([]);
  const [recommendedItems, setRecommendedItems] = useState([]);
  const [newsSources, setNewsSources] = useState([]);
  const [supportSources, setSupportSources] = useState([]);
  const [contentLoading, setContentLoading] = useState(false);
  const [contentErrors, setContentErrors] = useState({});
  const [assistantSources, setAssistantSources] = useState([]);
  const [assistantKnowledge, setAssistantKnowledge] = useState({ faq: [], misconceptions: [] });
  const [assistantKnowledgeTab, setAssistantKnowledgeTab] = useState('faq');
  const [assistantKnowledgeLoading, setAssistantKnowledgeLoading] = useState(false);
  const [showAllAssistantKnowledge, setShowAllAssistantKnowledge] = useState(false);
  const selectedProvince = TURKEY_PROVINCES.find((province) => province.id === Number(registerForm.provinceId));

  useEffect(() => {
    let cancelled = false;
    apiRequest('/api/site-settings')
      .then(({ settings }) => { if (!cancelled && settings) setBranding({ ...DEFAULT_BRANDING, ...settings }); })
      .catch((error) => console.warn(error.message));
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Speech.getAvailableVoicesAsync()
      .then((voices) => {
        if (cancelled) return;
        const turkishVoices = voices.filter((voice) => /^tr(?:-|$)/i.test(voice.language || ''));
        const naturalVoice = turkishVoices.sort((a, b) => {
          const score = (voice) => (voice.quality === 'Enhanced' ? 4 : 0)
            + (/natural|neural|online|premium/i.test(voice.name || '') ? 3 : 0);
          return score(b) - score(a);
        })[0];
        if (naturalVoice) setTurkishVoiceId(naturalVoice.identifier);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const navigateToAdmin = () => {
    if (typeof window !== 'undefined') window.history.pushState({}, '', '/admin');
    setIsAdminRoute(true);
  };

  const leaveAdmin = () => {
    if (typeof window !== 'undefined') window.history.pushState({}, '', '/');
    setIsAdminRoute(false);
    setAuthMode('login');
    setAuthError('');
  };

  useEffect(() => {
    if (!selectedProvince) {
      setDistricts([]);
      setDistrictError('');
      return undefined;
    }

    let cancelled = false;
    setDistrictLoading(true);
    setDistrictError('');
    setDistricts([]);
    fetch(`https://api.turkiyeapi.dev/v2/provinces/${selectedProvince.id}/districts?limit=1000&fields=id,name,provinceId`)
      .then((response) => {
        if (!response.ok) throw new Error('İlçe listesi alınamadı.');
        return response.json();
      })
      .then((result) => {
        if (!cancelled) setDistricts(Array.isArray(result.data) ? result.data : []);
      })
      .catch(() => {
        if (!cancelled) setDistrictError('İlçe listesi şu an yüklenemedi. İnternet bağlantınızı kontrol edip yeniden deneyin.');
      })
      .finally(() => {
        if (!cancelled) setDistrictLoading(false);
      });

    return () => { cancelled = true; };
  }, [selectedProvince?.id, districtRetry]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncAdminPath = () => setIsAdminRoute(window.location.pathname === '/admin');
    window.addEventListener('popstate', syncAdminPath);
    return () => window.removeEventListener('popstate', syncAdminPath);
  }, []);

  const updateRegisterField = (field, value) => {
    setRegisterForm((current) => ({ ...current, [field]: value }));
    setAuthError('');
  };

  const finishLogin = (account, token) => {
    setProfile({ ...(account.profile || {}), gender: account.profile?.gender || 'unspecified' });
    setAuthToken(token);
    setAuthError('');
    setIsLoggedIn(true);
  };

  const handleRegister = async () => {
    const contact = registerForm.contact.trim();
    const isEmail = contact.includes('@');
    const email = isEmail ? contact.toLowerCase() : '';
    const phone = isEmail ? '' : contact.replace(/[^\d+]/g, '');
    const age = Number(registerForm.age);
    if (!registerForm.firstName.trim() || !registerForm.lastName.trim() || !registerForm.age || !registerForm.gender || !registerForm.provinceId || !registerForm.district || !registerForm.password) {
      setAuthError('Lütfen yıldızlı tüm alanları doldurun.');
      return;
    }
    if (!Number.isInteger(age) || age < 13 || age > 120) {
      setAuthError('Yaşınızı 13 ile 120 arasında tam sayı olarak girin.');
      return;
    }
    if (!email && !phone) {
      setAuthError('E-posta adresi veya telefon numarasından en az birini girin.');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError('Geçerli bir e-posta adresi girin.');
      return;
    }
    if (phone && phone.replace(/\D/g, '').length < 10) {
      setAuthError('Telefon numarası en az 10 rakam içermeli.');
      return;
    }
    if (registerForm.password.length < 8) {
      setAuthError('Şifre en az 8 karakter olmalı.');
      return;
    }
    const activities = registerForm.activities || [];
    if (!activities.length) {
      setAuthError('En az bir çalışma alanı seçip bilgilerini doldurun.');
      return;
    }
    if (activities.includes('agriculture') && (!registerForm.agricultureCrops.trim() || !registerForm.agricultureLandSize.trim())) {
      setAuthError('Tarım alanında ekilen ürünleri ve tarla büyüklüğünü yazın.');
      return;
    }
    if (activities.includes('livestock') && !((registerForm.largeLivestockDetails.trim() && registerForm.largeLivestockCount.trim()) || (registerForm.smallLivestockDetails.trim() && registerForm.smallLivestockCount.trim()))) {
      setAuthError('Hayvancılık alanında büyükbaş veya küçükbaş bilgisinden en az birini doldurun.');
      return;
    }
    if (activities.includes('other') && (!registerForm.otherWork.trim() || !registerForm.otherProducts.trim() || !registerForm.otherScale.trim())) {
      setAuthError('Diğer işler alanında yaptığınız işi, ürün/hizmet bilgisini ve alan/ölçek bilgisini doldurun.');
      return;
    }
    try {
      const result = await apiRequest('/api/register', {
        method: 'POST',
        body: {
          profile: {
            firstName: registerForm.firstName.trim(),
            lastName: registerForm.lastName.trim(),
            age,
            gender: registerForm.gender,
            email,
            phone,
            cityDistrict: `${selectedProvince.name} / ${registerForm.district}`,
            activities,
            agricultureCrops: registerForm.agricultureCrops.trim(),
            agricultureLandSize: registerForm.agricultureLandSize.trim(),
            largeLivestockDetails: registerForm.largeLivestockDetails.trim(),
            largeLivestockCount: registerForm.largeLivestockCount.trim(),
            smallLivestockDetails: registerForm.smallLivestockDetails.trim(),
            smallLivestockCount: registerForm.smallLivestockCount.trim(),
            otherWork: registerForm.otherWork.trim(),
            otherProducts: registerForm.otherProducts.trim(),
            otherScale: registerForm.otherScale.trim(),
            crops: registerForm.agricultureCrops.trim(),
            landSize: registerForm.agricultureLandSize.trim(),
          },
          password: registerForm.password,
        },
      });
      finishLogin(result.user, result.token);
    } catch (error) {
      setAuthError(error.message);
    }
  };

  const handleSignIn = async () => {
    const identifier = loginForm.identifier.trim().toLowerCase();
    if (!identifier || !loginForm.password) {
      setAuthError('E-posta/telefon numarası ve şifrenizi girin.');
      return;
    }
    try {
      const result = await apiRequest('/api/login', { method: 'POST', body: { identifier, password: loginForm.password } });
      finishLogin(result.user, result.token);
    } catch (error) {
      setAuthError(error.message);
    }
  };

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [activeProfileActivity, setActiveProfileActivity] = useState('');
  const [profile, setProfile] = useState({
    fullName: '',
    age: '',
    gender: 'unspecified',
    cityDistrict: '',
    activities: [],
  });


  const [question, setQuestion] = useState('');
  const [aiAnswer, setAiAnswer] = useState('');
  const [loading, setLoading] = useState(false);

  const activityNames = { agriculture: 'Tarım', livestock: 'Hayvancılık', other: 'Diğer çiftçilik işleri' };
  const profileActivities = Array.isArray(profile.activities) ? profile.activities : [];
  const spokenActivityDetails = [
    profileActivities.length ? `Çalışma alanları: ${profileActivities.map((activity) => activityNames[activity] || activity).join(', ')}.` : '',
    profile.agricultureCrops ? `Ekilen ürünler: ${profile.agricultureCrops}.` : '',
    profile.agricultureLandSize ? `Tarla büyüklüğü: ${profile.agricultureLandSize}.` : '',
    profile.largeLivestockDetails ? `Büyükbaş: ${profile.largeLivestockDetails}, ${profile.largeLivestockCount || ''} adet.` : '',
    profile.smallLivestockDetails ? `Küçükbaş: ${profile.smallLivestockDetails}, ${profile.smallLivestockCount || ''} adet.` : '',
    profile.otherWork ? `Diğer iş: ${profile.otherWork}. ${profile.otherProducts || ''}. Ölçek: ${profile.otherScale || ''}.` : '',
  ].filter(Boolean).join(' ');

  const personalizationKey = JSON.stringify({
    cityDistrict: profile.cityDistrict || '',
    age: profile.age || '',
    gender: profile.gender || '',
    activities: profile.activities || [],
    agricultureCrops: profile.agricultureCrops || profile.crops || '',
    agricultureLandSize: profile.agricultureLandSize || profile.landSize || '',
    largeLivestockDetails: profile.largeLivestockDetails || '',
    largeLivestockCount: profile.largeLivestockCount || '',
    smallLivestockDetails: profile.smallLivestockDetails || '',
    smallLivestockCount: profile.smallLivestockCount || '',
    otherWork: profile.otherWork || '',
    otherProducts: profile.otherProducts || '',
    otherScale: profile.otherScale || '',
  });

  useEffect(() => {
    if (!isLoggedIn || !authToken) return undefined;
    let cancelled = false;
    setContentLoading(true);
    setContentErrors({});
    setWeatherInfo(null);
    setNewsItems([]);
    setSupportSuggestions([]);
    setRecommendedItems([]);
    setNewsSources([]);
    setSupportSources([]);
    const requests = [
      apiRequest('/api/weather', { token: authToken }).then(({ weather }) => {
        if (!cancelled) setWeatherInfo(weather);
      }).catch((error) => {
        if (!cancelled) setContentErrors((current) => ({ ...current, weather: error.message }));
      }),
      apiRequest('/api/ai/news', { method: 'POST', token: authToken, body: {} }).then((result) => {
        if (!cancelled) {
          setNewsItems(result.items || []);
          setShowAllNews(false);
          setNewsSources(result.sources || []);
        }
      }).catch((error) => {
        if (!cancelled) setContentErrors((current) => ({ ...current, news: error.message }));
      }),
      apiRequest('/api/ai/supports', { method: 'POST', token: authToken, body: {} }).then((result) => {
        if (!cancelled) {
          setSupportSuggestions(result.items || []);
          setSupportSources(result.sources || []);
        }
      }).catch((error) => {
        if (!cancelled) setContentErrors((current) => ({ ...current, supports: error.message }));
      }),
      apiRequest('/api/ai/recommendations', { method: 'POST', token: authToken, body: {} }).then((result) => {
        if (!cancelled) setRecommendedItems(result.items || []);
      }).catch((error) => {
        if (!cancelled) setContentErrors((current) => ({ ...current, recommendations: error.message }));
      }),
    ];
    Promise.all(requests).finally(() => { if (!cancelled) setContentLoading(false); });
    return () => { cancelled = true; };
  }, [isLoggedIn, authToken, personalizationKey]);

  useEffect(() => {
    if (activeTab !== 'asistan' || !authToken) return undefined;
    let cancelled = false;
    setAssistantKnowledgeLoading(true);
    apiRequest('/api/ai/knowledge', { token: authToken })
      .then(({ knowledge }) => {
        if (!cancelled) setAssistantKnowledge(knowledge || { faq: [], misconceptions: [] });
      })
      .catch(() => {
        if (!cancelled) setAssistantKnowledge({ faq: [], misconceptions: [] });
      })
      .finally(() => { if (!cancelled) setAssistantKnowledgeLoading(false); });
    return () => { cancelled = true; };
  }, [activeTab, authToken]);

  const speakText = (text, forcePlay = false, speechId = '') => {
    const token = ++speechTokenRef.current;
    const shouldStop = isSpeaking && !forcePlay && (!speechId || activeSpeechId === speechId);
    Speech.stop();
    if (shouldStop) {
      setIsSpeaking(false);
      setActiveSpeechId('');
      return;
    }
    setIsSpeaking(true);
    setActiveSpeechId(speechId);
    const finishSpeech = () => {
      if (speechTokenRef.current === token) {
        setIsSpeaking(false);
        setActiveSpeechId('');
      }
    };
    Speech.speak(text, {
      language: 'tr-TR',
      ...(turkishVoiceId ? { voice: turkishVoiceId } : {}),
      rate: 0.92,
      pitch: 0.98,
      onDone: finishSpeech,
      onStopped: finishSpeech,
      onError: finishSpeech,
    });
  };

  const askAdvisor = async () => {
    if (!question.trim()) return;
    setLoading(true);
    setAiAnswer('');
    setAssistantSources([]);
    speechTokenRef.current += 1;
    Speech.stop();
    setIsSpeaking(false);
    setActiveSpeechId('');
    try {
      const response = await apiRequest('/api/ai/chat', { method: 'POST', token: authToken, body: { question } });
      setAiAnswer(response.answer || 'Yanıt alınamadı.');
      setAssistantSources(response.sources || []);
      speakText(response.answer || 'Yanıt alınamadı.', true, 'ai-answer');
    } catch (error) {
      setAiAnswer(error.message || 'Yapay zekâ servisine bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  };

  const triggerVoiceInput = () => {
    if (voiceRecognitionRef.current) {
      voiceRecognitionRef.current.stop();
      voiceRecognitionRef.current = null;
      setIsListening(false);
      return;
    }
    const Recognition = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    if (!Recognition) {
      inputRef.current?.focus();
      Alert.alert('Sesle soru sor', 'Bu tarayıcıda sesli yazma kullanılamıyor. Klavyedeki mikrofonu kullanabilir veya sorunuzu yazabilirsiniz.');
      return;
    }
    const recognition = new Recognition();
    recognition.lang = 'tr-TR';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => setQuestion((current) => `${current}${current ? ' ' : ''}${event.results?.[0]?.[0]?.transcript || ''}`);
    recognition.onerror = () => { setIsListening(false); Alert.alert('Ses tanınamadı', 'Mikrofon iznini kontrol edip tekrar deneyin.'); };
    recognition.onend = () => { voiceRecognitionRef.current = null; setIsListening(false); };
    voiceRecognitionRef.current = recognition;
    try { recognition.start(); setIsListening(true); }
    catch { voiceRecognitionRef.current = null; setIsListening(false); Alert.alert('Mikrofon açılamadı', 'Mikrofon iznini kontrol edip tekrar deneyin.'); }
  };

  if (isAdminRoute) {
    return (
      <AdminPanel
        branding={branding}
        onBrandingChange={setBranding}
        onExit={leaveAdmin}
      />
    );
  }

  if (!isLoggedIn) {
    return (
      <SafeAreaView style={styles.loginContainer}>
        <AuthScreen
          branding={branding}
          authMode={authMode} setAuthMode={setAuthMode} authError={authError} setAuthError={setAuthError}
          showPassword={showPassword} setShowPassword={setShowPassword} loginForm={loginForm} setLoginForm={setLoginForm}
          registerForm={registerForm} updateRegisterField={updateRegisterField} selectedProvince={selectedProvince}
          provinceSearch={provinceSearch} setProvinceSearch={setProvinceSearch} districtSearch={districtSearch}
          setDistrictSearch={setDistrictSearch} openLocationList={openLocationList} setOpenLocationList={setOpenLocationList}
          districts={districts} districtLoading={districtLoading} districtError={districtError}
          districtRetry={() => setDistrictRetry((value) => value + 1)} handleRegister={handleRegister} handleSignIn={handleSignIn}
          onAdminPress={navigateToAdmin}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, { backgroundColor: branding.primaryColor }]}>
        <TouchableOpacity style={styles.headerProfile} onPress={() => setActiveTab('profil')}>
          <Text style={styles.headerProfileName}>{profile.fullName}{profile.age ? `, ${profile.age}` : ''}</Text>
          <Text style={styles.headerSub}>{profile.cityDistrict}</Text>
          <Text style={styles.profileShortcut}>Profilim ›</Text>
        </TouchableOpacity>
        <View style={styles.headerBrand}>
          {branding.logoData ? <Image source={{ uri: branding.logoData }} style={styles.headerLogo} accessibilityLabel={`${branding.siteName} logosu`} /> : <Image source={require("./assets/brand-logo.png")} style={styles.headerLogo} accessibilityLabel={`${branding.siteName} logosu`} />}
          <Text style={styles.headerBrandName} numberOfLines={1}>{branding.siteName}</Text>
        </View>
        <TouchableOpacity style={styles.exitBtn} onPress={() => { speechTokenRef.current += 1; Speech.stop(); setIsSpeaking(false); setActiveSpeechId(''); setIsLoggedIn(false); setAuthToken(''); }}>
          <Text style={styles.exitBtnText}>Çıkış</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.tabRow}>
        {[
          ['home', 'Anasayfa'],
          ['destekler', 'Destekler'],
          ['onerilenler', 'Önerilenler'],
          ['asistan', 'AI Asistan'],
        ].map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.tabBtn, activeTab === key && styles.tabBtnActive]}
            onPress={() => setActiveTab(key)}
          >
            <Text style={[styles.tabText, activeTab === key && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {activeTab === 'home' && (
          <View>
            <Text style={[styles.sectionTitle, { color: branding.primaryColor }]}>Hava Durumu</Text>
            <View style={styles.weatherCard}>
              <Text style={styles.weatherLocation}>{weatherInfo?.location || profile.cityDistrict}</Text>
              {weatherInfo ? <>
                <View style={styles.weatherCurrentRow}>
                  <Text style={styles.weatherIcon}>{weatherIcon(weatherInfo.current?.weather_code)}</Text>
                  <View style={styles.flexOne}>
                    <Text style={styles.weatherTemperature}>{Math.round(weatherInfo.current?.temperature_2m ?? 0)}°C</Text>
                    <Text style={styles.weatherDescription}>{weatherLabel(weatherInfo.current?.weather_code)}</Text>
                  </View>
                </View>
                <Text style={styles.weatherDetails}>Hissedilen {Math.round(weatherInfo.current?.apparent_temperature ?? 0)}° · Nem %{weatherInfo.current?.relative_humidity_2m ?? '—'} · Rüzgâr {Math.round(weatherInfo.current?.wind_speed_10m ?? 0)} km/sa</Text>
                <View style={styles.forecastRow}>
                  {(weatherInfo.daily?.time || []).map((day, index) => (
                    <View key={day} style={styles.forecastDay}>
                      <Text style={styles.forecastDate}>{index === 0 ? 'Bugün' : new Date(`${day}T12:00:00`).toLocaleDateString('tr-TR', { weekday: 'short' })}</Text>
                      <Text style={styles.forecastTemp}>{Math.round(weatherInfo.daily.temperature_2m_max[index])}° / {Math.round(weatherInfo.daily.temperature_2m_min[index])}°</Text>
                      <Text style={styles.forecastRain}>Yağış %{weatherInfo.daily.precipitation_probability_max?.[index] ?? 0}</Text>
                    </View>
                  ))}
                </View>
                <Text style={styles.dataAttribution}>Kaynak: Open-Meteo</Text>
              </> : contentLoading ? <ActivityIndicator color={branding.primaryColor} /> : <Text style={styles.cardDesc}>{contentErrors.weather || 'Hava durumu şu anda alınamadı.'}</Text>}
            </View>

            <Text style={[styles.sectionTitle, { color: branding.primaryColor }]}>Haberler</Text>
            {newsItems.length ? newsItems.slice(0, showAllNews ? newsItems.length : 3).map((item, index) => (
              <View key={`${item.url}-${index}`} style={styles.card}>
                {!!item.date && <Text style={styles.newsDate}>{item.date}</Text>}
                <Text style={styles.cardTitle}>{item.title}</Text>
                <Text style={styles.cardDesc}>{item.summary}</Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  style={[styles.miniSpeakBtn, { alignSelf: 'flex-start' }]}
                  onPress={() => speakText(`${item.title}. ${item.summary}`, false, `news-${index}`)}
                ><Text style={styles.miniSpeakText}>{isSpeaking && activeSpeechId === `news-${index}` ? '⏹️ Durdur' : '🔊 Dinle'}</Text></TouchableOpacity>
                <ExternalLink url={item.url} label="Haberi kaynağında aç ↗" />
              </View>
            )) : <View style={styles.card}><Text style={styles.cardDesc}>{contentLoading ? 'Haberler yükleniyor…' : contentErrors.news || 'Şu anda gösterilecek güncel haber bulunamadı.'}</Text></View>}
            {newsItems.length > 3 && <TouchableOpacity
              accessibilityRole="button"
              style={styles.moreNewsButton}
              onPress={() => setShowAllNews((visible) => !visible)}
            ><Text style={[styles.linkText, { color: branding.primaryColor }]}>{showAllNews ? 'Daha az göster' : `Tümünü gör (${newsItems.length})`}</Text></TouchableOpacity>}
            {!!newsSources.length && <View style={styles.sourceRow}>{newsSources.slice(0, 4).map((source) => <ExternalLink key={source.url} url={source.url} label={source.title || 'Haber kaynağı'} />)}</View>}

            {!!supportSuggestions.length && <View style={[styles.notificationBox, { borderLeftColor: '#D97706', backgroundColor: '#FFF7E6' }]}>
              <View style={styles.flexOne}>
                <Text style={styles.notifBadge}>🔔 AKILLI HATIRLATMA</Text>
                <Text style={styles.notifText}>Profil bilgilerinizle eşleşen {supportSuggestions.length} destek listelendi. Tutar ve başvuru koşullarını resmî kurumdan doğrulayın.</Text>
              </View>
              <TouchableOpacity style={styles.speakBtn} onPress={() => speakText(`Profilinize göre ${supportSuggestions.length} güncel destek bulundu. ${supportSuggestions.map((item) => item.title).join('. ')}`, false, 'home-reminder')}>
                <Text style={styles.speakBtnText}>{isSpeaking && activeSpeechId === 'home-reminder' ? '⏹️ Dur' : '🔊 Dinle'}</Text>
              </TouchableOpacity>
            </View>}
          </View>
        )}

        {activeTab === 'destekler' && (
          <View>
            <Text style={[styles.sectionTitle, { color: branding.primaryColor }]}>Size Uygun Destekler</Text>
            <Text style={styles.pageHint}>{profile.cityDistrict} · {profile.age || 'Yaş belirtilmedi'} yaş · {profile.gender === 'female' ? 'Kadın' : profile.gender === 'male' ? 'Erkek' : 'Cinsiyet tercihi belirtilmedi'} · {profileActivities.map((activity) => activityNames[activity] || activity).join(', ') || 'Çalışma alanı'} bilgileriyle destekler.docx belgesindeki ölçütlere göre eşleştirildi. Tutar ve uygunluk koşullarını resmî kurumdan doğrulayın; başvuru bu ekrandan yapılmaz.</Text>
            {contentLoading && !supportSuggestions.length && <View style={styles.card}><ActivityIndicator color={branding.primaryColor} /><Text style={styles.cardDesc}>Profil bilgilerinize uyan destekler listeleniyor…</Text></View>}
            {supportSuggestions.map((item, index) => <SupportCard key={`${item.sourceUrl}-${index}`} item={item} speakText={speakText} speechId={`support-${index}`} activeSpeechId={activeSpeechId} isSpeaking={isSpeaking} />)}
            {!contentLoading && !supportSuggestions.length && <View style={styles.card}><Text style={styles.cardDesc}>{contentErrors.supports || 'Belgedeki ölçütlere göre profilinizle eşleşen destek bulunamadı.'}</Text></View>}
            {!!supportSources.length && <View style={styles.card}><Text style={styles.sourceHeading}>Araştırma kaynakları</Text>{supportSources.slice(0, 6).map((source) => <ExternalLink key={source.url} url={source.url} label={source.title || 'Resmî kaynak'} />)}</View>}
          </View>
        )}

        {activeTab === 'onerilenler' && (
          <View>
            <Text style={[styles.sectionTitle, { color: branding.primaryColor }]}>Size Özel Önerilenler</Text>
            <Text style={styles.pageHint}>Çalışma alanınıza ve üretim bilgilerinize göre güncel Word belgesinden seçilen en fazla 5 öneri.</Text>
            {contentLoading && !recommendedItems.length && <View style={styles.card}><ActivityIndicator color={branding.primaryColor} /><Text style={styles.cardDesc}>Size uygun öneriler hazırlanıyor…</Text></View>}
            {recommendedItems.map((item, index) => <SupportCard key={`${item.title}-${index}`} item={item} speakText={speakText} speechId={`recommended-${index}`} activeSpeechId={activeSpeechId} isSpeaking={isSpeaking} />)}
            {!contentLoading && !recommendedItems.length && <View style={styles.card}><Text style={styles.cardDesc}>{contentErrors.recommendations || 'Profilinizle eşleşen bir öneri bulunamadı.'}</Text></View>}
          </View>
        )}

        {activeTab === 'asistan' && (
          <View>
            <Text style={[styles.sectionTitle, { color: branding.primaryColor }]}>AI Asistan</Text>

            <TextInput
              ref={inputRef}
              style={styles.input}
              placeholder="Tarım, hayvancılık veya desteklerle ilgili sorunuzu yazın…"
              placeholderTextColor="#4B5563"
              value={question}
              onChangeText={setQuestion}
              multiline
            />

            <View style={styles.assistantActions}>
              <TouchableOpacity style={[styles.assistantActionButton, { backgroundColor: branding.primaryColor }]} onPress={triggerVoiceInput}>
                <Text style={styles.assistantActionText}>{isListening ? '⏹️ Dinlemeyi Durdur' : '🎙️ Sesli Soru Sor'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.assistantActionButton, { backgroundColor: '#D97706' }]} onPress={askAdvisor}>
                <Text style={styles.assistantActionText}>🤖 Gönder ve Dinle</Text>
              </TouchableOpacity>
            </View>

            {loading && (
              <View style={styles.loadingArea}>
                <ActivityIndicator size="large" color="#1B5E20" />
                <Text style={styles.loadingText}>Asistan yanıt hazırlıyor...</Text>
              </View>
            )}

            {aiAnswer !== '' && (
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <Text style={styles.cardTitle}>Asistan Yanıtı</Text>
                  <TouchableOpacity style={styles.miniSpeakBtn} onPress={() => speakText(aiAnswer, false, 'ai-answer')}>
                    <Text style={styles.miniSpeakText}>{isSpeaking && activeSpeechId === 'ai-answer' ? '⏹️ Durdur' : '🔊 Tekrar Dinle'}</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.aiResponseText}>{aiAnswer}</Text>
                {!!assistantSources.length && <View style={styles.assistantSourceList}><Text style={styles.sourceHeading}>Kaynaklar</Text>{assistantSources.slice(0, 8).map((source) => <ExternalLink key={source.url} url={source.url} label={source.title || 'Kaynağı aç'} />)}</View>}
              </View>
            )}

            <View style={styles.knowledgePanel}>
              <Text style={styles.knowledgeHeading}>Bilgi Bankası</Text>
              <View style={styles.knowledgeTabs}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: assistantKnowledgeTab === 'faq' }}
                  style={[styles.knowledgeTab, assistantKnowledgeTab === 'faq' && styles.knowledgeTabActive]}
                  onPress={() => { setAssistantKnowledgeTab('faq'); setShowAllAssistantKnowledge(false); }}
                ><Text style={[styles.knowledgeTabText, assistantKnowledgeTab === 'faq' && styles.knowledgeTabTextActive]}>Sık Sorulan Sorular</Text></TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: assistantKnowledgeTab === 'misconceptions' }}
                  style={[styles.knowledgeTab, assistantKnowledgeTab === 'misconceptions' && styles.knowledgeTabActive]}
                  onPress={() => { setAssistantKnowledgeTab('misconceptions'); setShowAllAssistantKnowledge(false); }}
                ><Text style={[styles.knowledgeTabText, assistantKnowledgeTab === 'misconceptions' && styles.knowledgeTabTextActive]}>Yanlış Bilinen Doğrular</Text></TouchableOpacity>
              </View>
              {assistantKnowledgeLoading ? <ActivityIndicator color={branding.primaryColor} /> : (
                <>
                  {assistantKnowledgeTab === 'faq'
                    ? (showAllAssistantKnowledge ? assistantKnowledge.faq : assistantKnowledge.faq.slice(0, 3)).map((item, index) => (
                      <View key={`faq-${index}`} style={styles.knowledgeCard}>
                        <Text style={styles.knowledgeQuestion}>{item.question}</Text>
                        <Text style={styles.knowledgeAnswer}>{item.answer}</Text>
                      </View>
                    ))
                    : (showAllAssistantKnowledge ? assistantKnowledge.misconceptions : assistantKnowledge.misconceptions.slice(0, 3)).map((item, index) => (
                      <View key={`myth-${index}`} style={styles.knowledgeCard}>
                        <Text style={styles.knowledgeQuestion}>Yanlış bilinen: {item.claim}</Text>
                        <Text style={styles.knowledgeAnswer}>Doğrusu: {item.truth}</Text>
                      </View>
                    ))}
                  {!assistantKnowledge[assistantKnowledgeTab].length && <Text style={styles.knowledgeEmpty}>Bu alanda henüz içerik yok. Bilgiler proje klasöründeki data/ai-assistant.json dosyasından yüklenir.</Text>}
                  {assistantKnowledge[assistantKnowledgeTab].length > 3 && <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => setShowAllAssistantKnowledge((visible) => !visible)}
                    style={styles.knowledgeMoreButton}
                  ><Text style={styles.knowledgeMoreText}>{showAllAssistantKnowledge ? 'Daha az göster' : `Tümünü gör (${assistantKnowledge[assistantKnowledgeTab].length})`}</Text></TouchableOpacity>}
                </>
              )}
            </View>
          </View>
        )}

        {activeTab === 'profil' && (
          <View>
            <View style={styles.profileHeaderCard}>
              <View style={styles.avatarCircle}>
                <Text style={styles.avatarText}>👨‍🌾</Text>
              </View>
              <Text style={styles.profileName}>{profile.fullName}</Text>
            </View>

            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>Çiftçi ve Çalışma Alanı Bilgileri</Text>
                <TouchableOpacity
                  style={styles.miniSpeakBtn}
                  onPress={() => speakText(`Çiftçi profili: ${profile.fullName}. Bölge: ${profile.cityDistrict}. ${spokenActivityDetails || `Kayıtlı arazi: ${profile.landSize}. Ekili ürünler: ${profile.crops}.`}`, false, 'profile-summary')}
                >
                  <Text style={styles.miniSpeakText}>{isSpeaking && activeSpeechId === 'profile-summary' ? '⏹️ Durdur' : '🔊 Sesli Oku'}</Text>
                </TouchableOpacity>
              </View>

              {!isEditingProfile ? (
                <View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>Yaş:</Text>
                    <Text style={styles.profileValue}>{profile.age || 'Belirtilmedi'}</Text>
                  </View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>İl / İlçe:</Text>
                    <Text style={styles.profileValue}>{profile.cityDistrict}</Text>
                  </View>
                  <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>Cinsiyet:</Text>
                    <Text style={styles.profileValue}>{profile.gender === 'female' ? 'Kadın' : profile.gender === 'male' ? 'Erkek' : profile.gender === 'unspecified' ? 'Belirtmek istemiyorum' : 'Belirtilmedi'}</Text>
                  </View>
                  {profileActivities.length > 0 && <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>Ana çalışma alanı:</Text>
                    <Text style={styles.profileValue}>{activityNames[profileActivities[0]] || profileActivities[0]}</Text>
                  </View>}
                  {profileActivities.length > 1 && <View style={styles.profileRow}>
                    <Text style={styles.profileLabel}>Ek çalışma alanları:</Text>
                    <Text style={styles.profileValue}>{profileActivities.slice(1).map((activity) => activityNames[activity] || activity).join(', ')}</Text>
                  </View>}
                  {(profileActivities.includes('agriculture') || (!profileActivities.length && (profile.landSize || profile.crops))) && <>
                    {!!(profile.agricultureLandSize || profile.landSize) && <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>Tarla büyüklüğü:</Text>
                      <Text style={styles.profileValue}>{profile.agricultureLandSize || profile.landSize}</Text>
                    </View>}
                    {!!(profile.agricultureCrops || profile.crops) && <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>Ekilen ürünler:</Text>
                      <Text style={styles.profileValue}>{profile.agricultureCrops || profile.crops}</Text>
                    </View>}
                  </>}
                  {profileActivities.includes('livestock') && <>
                    {!!profile.largeLivestockDetails && <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>Büyükbaş:</Text>
                      <Text style={styles.profileValue}>{profile.largeLivestockDetails} · {profile.largeLivestockCount} adet</Text>
                    </View>}
                    {!!profile.smallLivestockDetails && <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>Küçükbaş:</Text>
                      <Text style={styles.profileValue}>{profile.smallLivestockDetails} · {profile.smallLivestockCount} adet</Text>
                    </View>}
                  </>}
                  {profileActivities.includes('other') && <>
                    {!!profile.otherWork && <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>Diğer çiftçilik işi:</Text>
                      <Text style={styles.profileValue}>{profile.otherWork}</Text>
                    </View>}
                    {!!profile.otherProducts && <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>Ürün / faaliyet:</Text>
                      <Text style={styles.profileValue}>{profile.otherProducts}</Text>
                    </View>}
                    {!!profile.otherScale && <View style={styles.profileRow}>
                      <Text style={styles.profileLabel}>Alan / üretim ölçeği:</Text>
                      <Text style={styles.profileValue}>{profile.otherScale}</Text>
                    </View>}
                  </>}
                  <TouchableOpacity
                    style={styles.actionBtnMargin}
                    onPress={() => { setActiveProfileActivity(profileActivities[0] || ''); setIsEditingProfile(true); }}
                  >
                    <Text style={styles.actionBtnText}>✏️ Bilgileri Güncelle</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <View>
                  <Text style={styles.editLabel}>Ad Soyad:</Text>
                  <TextInput
                    style={styles.editInput}
                    value={profile.fullName}
                    onChangeText={(val) => setProfile({ ...profile, fullName: val })}
                  />

                  <Text style={styles.editLabel}>Yaş *</Text>
                  <TextInput
                    style={styles.editInput}
                    value={String(profile.age ?? '')}
                    keyboardType="number-pad"
                    maxLength={3}
                    onChangeText={(val) => setProfile({ ...profile, age: val.replace(/\D/g, '') })}
                    placeholder="Yaşınızı girin"
                    accessibilityLabel="Yaş"
                  />

                  <Text style={styles.editLabel}>İl / İlçe:</Text>
                  <TextInput
                    style={styles.editInput}
                    value={profile.cityDistrict}
                    onChangeText={(val) => setProfile({ ...profile, cityDistrict: val })}
                  />

                  <Text style={styles.editLabel}>Cinsiyet (destek eşleştirmesi için)</Text>
                  <View style={styles.profileActivityTabs}>
                    {[
                      ['female', 'Kadın'],
                      ['male', 'Erkek'],
                      ['unspecified', 'Belirtmek istemiyorum'],
                    ].map(([value, label]) => (
                      <TouchableOpacity
                        key={value}
                        style={[styles.profileActivityTab, (profile.gender || 'unspecified') === value && styles.profileActivityTabSelected]}
                        onPress={() => setProfile({ ...profile, gender: value })}
                      ><Text style={[styles.profileActivityTabText, (profile.gender || 'unspecified') === value && styles.profileActivityTabTextSelected]}>{label}</Text></TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.editLabel}>Çalışma Alanları *</Text>
                  <Text style={styles.profileEditHint}>Bir veya daha fazla alan seçin. İlk seçtiğiniz alan ana çalışma alanınız olur.</Text>
                  <View style={styles.profileActivityTabs}>
                    {[
                      ['agriculture', 'Tarım'],
                      ['livestock', 'Hayvancılık'],
                      ['other', 'Diğer çiftçilik işleri'],
                    ].map(([key, label]) => {
                      const selected = profileActivities.includes(key);
                      const primary = selected && profileActivities[0] === key;
                      return (
                        <TouchableOpacity
                          key={key}
                          style={[styles.profileActivityTab, selected && styles.profileActivityTabSelected]}
                          onPress={() => {
                            const nextActivities = selected ? profileActivities : [...profileActivities, key];
                            setProfile({ ...profile, activities: nextActivities });
                            setActiveProfileActivity(key);
                          }}
                        >
                          <Text style={[styles.profileActivityTabText, selected && styles.profileActivityTabTextSelected]}>{primary ? '★ Ana: ' : selected ? '✓ ' : '+ '}{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {!profileActivities.length ? <Text style={styles.profileEditHint}>Bilgilerini düzenlemek için en az bir çalışma alanı seçin.</Text> : (
                    <View style={styles.profileActivityPanel}>
                      {activeProfileActivity === 'agriculture' && <>
                        <Text style={styles.editLabel}>Ekilen Ürünler *</Text>
                        <TextInput style={styles.editInput} value={profile.agricultureCrops || profile.crops || ''} onChangeText={(val) => setProfile({ ...profile, agricultureCrops: val, crops: val })} placeholder="Örn. buğday, arpa" />
                        <Text style={styles.editLabel}>Tarla Büyüklüğü *</Text>
                        <TextInput style={styles.editInput} value={profile.agricultureLandSize || profile.landSize || ''} onChangeText={(val) => setProfile({ ...profile, agricultureLandSize: val, landSize: val })} placeholder="Örn. 45 dekar" />
                      </>}
                      {activeProfileActivity === 'livestock' && <>
                        <Text style={styles.editLabel}>Büyükbaş Türü</Text>
                        <TextInput style={styles.editInput} value={profile.largeLivestockDetails || ''} onChangeText={(val) => setProfile({ ...profile, largeLivestockDetails: val })} placeholder="Örn. süt ineği" />
                        <Text style={styles.editLabel}>Büyükbaş Adedi</Text>
                        <TextInput style={styles.editInput} value={profile.largeLivestockCount || ''} keyboardType="number-pad" onChangeText={(val) => setProfile({ ...profile, largeLivestockCount: val.replace(/\D/g, '') })} placeholder="Adet" />
                        <Text style={styles.editLabel}>Küçükbaş Türü</Text>
                        <TextInput style={styles.editInput} value={profile.smallLivestockDetails || ''} onChangeText={(val) => setProfile({ ...profile, smallLivestockDetails: val })} placeholder="Örn. koyun, keçi" />
                        <Text style={styles.editLabel}>Küçükbaş Adedi</Text>
                        <TextInput style={styles.editInput} value={profile.smallLivestockCount || ''} keyboardType="number-pad" onChangeText={(val) => setProfile({ ...profile, smallLivestockCount: val.replace(/\D/g, '') })} placeholder="Adet" />
                      </>}
                      {activeProfileActivity === 'other' && <>
                        <Text style={styles.editLabel}>Yaptığınız İş *</Text>
                        <TextInput style={styles.editInput} value={profile.otherWork || ''} onChangeText={(val) => setProfile({ ...profile, otherWork: val })} placeholder="Örn. arıcılık, seracılık" />
                        <Text style={styles.editLabel}>Ürün / Faaliyet *</Text>
                        <TextInput style={styles.editInput} value={profile.otherProducts || ''} onChangeText={(val) => setProfile({ ...profile, otherProducts: val })} />
                        <Text style={styles.editLabel}>Alan / Ölçek *</Text>
                        <TextInput style={styles.editInput} value={profile.otherScale || ''} onChangeText={(val) => setProfile({ ...profile, otherScale: val })} placeholder="Örn. 2 sera, 30 kovan" />
                      </>}
                      <TouchableOpacity style={styles.profileRemoveActivity} onPress={() => {
                        const fieldsByActivity = {
                          agriculture: { agricultureCrops: '', agricultureLandSize: '', crops: '', landSize: '' },
                          livestock: { largeLivestockDetails: '', largeLivestockCount: '', smallLivestockDetails: '', smallLivestockCount: '' },
                          other: { otherWork: '', otherProducts: '', otherScale: '' },
                        };
                        const nextActivities = profileActivities.filter((item) => item !== activeProfileActivity);
                        setProfile({ ...profile, ...fieldsByActivity[activeProfileActivity], activities: nextActivities });
                        setActiveProfileActivity(nextActivities[0] || '');
                      }}>
                        <Text style={styles.profileRemoveActivityText}>Bu çalışma alanını kaldır</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <TouchableOpacity
                    style={styles.actionBtnMargin}
                    onPress={async () => {
                      const age = Number(profile.age);
                      if (!Number.isInteger(age) || age < 13 || age > 120) {
                        Alert.alert('Geçersiz yaş', 'Yaşınızı 13 ile 120 arasında bir tam sayı olarak girin.');
                        return;
                      }
                      if (!profileActivities.length) {
                        Alert.alert('Eksik bilgi', 'En az bir çalışma alanı seçin.');
                        return;
                      }
                      if (profileActivities.includes('agriculture') && (!(profile.agricultureCrops || profile.crops || '').trim() || !(profile.agricultureLandSize || profile.landSize || '').trim())) {
                        Alert.alert('Eksik bilgi', 'Tarım sekmesinde ürün ve arazi büyüklüğü bilgilerini doldurun.');
                        return;
                      }
                      if (profileActivities.includes('livestock') && !((profile.largeLivestockDetails || '').trim() && (profile.largeLivestockCount || '').trim()) && !((profile.smallLivestockDetails || '').trim() && (profile.smallLivestockCount || '').trim())) {
                        Alert.alert('Eksik bilgi', 'Hayvancılık sekmesinde en az bir hayvan grubu için tür ve adet bilgisi girin.');
                        return;
                      }
                      if (profileActivities.includes('other') && (!(profile.otherWork || '').trim() || !(profile.otherProducts || '').trim() || !(profile.otherScale || '').trim())) {
                        Alert.alert('Eksik bilgi', 'Diğer işler sekmesindeki alanları doldurun.');
                        return;
                      }
                      try {
                        const result = await apiRequest('/api/me/profile', { method: 'PATCH', token: authToken, body: { ...profile, age } });
                        setProfile(result.user.profile);
                        setIsEditingProfile(false);
                        Alert.alert('Güncellendi', 'Profil bilgileriniz proje klasörüne kaydedildi.');
                      } catch (error) {
                        Alert.alert('Kaydedilemedi', error.message);
                      }
                    }}
                  >
                    <Text style={styles.actionBtnText}>💾 Değişiklikleri Kaydet</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          </View>
        )}
        {!!(branding.supportEmail || branding.supportPhone) && <Text style={styles.supportFooter}>Destek: {[branding.supportEmail, branding.supportPhone].filter(Boolean).join(' · ')}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flexOne: { flex: 1 },
  loginContainer: { flex: 1, backgroundColor: '#F8FAF8', justifyContent: 'center', alignItems: 'stretch' },
  logoCircle: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#EDF4EE', justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  logoEmoji: { fontSize: 48 },
  loginTitle: { fontSize: 30, fontWeight: 'bold', color: '#1B5E20' },
  loginSubtitle: { fontSize: 15, color: '#D97706', textAlign: 'center', marginTop: 6, marginBottom: 24 },
  infoCard: { backgroundColor: '#FFF7E6', padding: 18, borderRadius: 14, width: '100%', marginBottom: 24, borderWidth: 1, borderColor: '#E2E8F0' },
  infoCardText: { fontSize: 15, color: '#2E7D32', lineHeight: 24 },

  container: { flex: 1, backgroundColor: '#F8FAF8' },
  header: { backgroundColor: '#1B5E20', paddingHorizontal: 16, paddingTop: 38, paddingBottom: 14, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  headerProfile: { flex: 1, minWidth: 0, paddingVertical: 4 },
  headerProfileName: { color: '#ffffff', fontSize: 16, fontWeight: '800' },
  profileShortcut: { color: '#E2E8F0', fontSize: 11, fontWeight: '600', marginTop: 3 },
  headerBrand: { width: 82, alignItems: 'center', justifyContent: 'center' },
  headerLogo: { width: 42, height: 42, resizeMode: 'contain' },
  headerLogoText: { color: '#ffffff', fontSize: 27, fontWeight: '800' },
  headerBrandName: { color: '#ffffff', fontSize: 9, textAlign: 'center', marginTop: 2 },
  headerTextWrap: { flex: 1, minWidth: 0 },
  siteBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  siteLogo: { width: 34, height: 34, resizeMode: 'contain' },
  siteLogoText: { width: 34, textAlign: 'center', fontSize: 24, fontWeight: '800' },
  headerTitle: { fontSize: 22, fontWeight: 'bold', color: '#ffffff', flexShrink: 1 },
  headerSub: { fontSize: 12, color: '#E2E8F0', marginTop: 2, flexShrink: 1 },
  exitBtn: { backgroundColor: '#2E7D32', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8 },
  exitBtnText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },

  notificationBox: { backgroundColor: '#FFF7E6', margin: 12, padding: 12, borderRadius: 12, flexDirection: 'row', alignItems: 'center', borderLeftWidth: 5, borderLeftColor: '#D97706', elevation: 2 },
  notifBadge: { fontSize: 11, fontWeight: 'bold', color: '#D97706', marginBottom: 3 },
  notifText: { fontSize: 13, color: '#111827', lineHeight: 19, paddingRight: 8 },
  speakBtn: { backgroundColor: '#ffffff', paddingVertical: 9, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: '#F2B84B' },
  speakBtnText: { color: '#D97706', fontWeight: 'bold', fontSize: 12 },

  tabRow: { flexDirection: 'row', flexWrap: 'wrap', width: '100%', paddingHorizontal: 12, paddingVertical: 8, gap: 12, marginBottom: 8, backgroundColor: '#EAF2E9', borderRadius: 14 },
  tabBtn: { width: '47%', flexGrow: 1, minWidth: 112, backgroundColor: '#ffffff', paddingVertical: 11, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: '#E2E8F0' },
  tabBtnActive: { backgroundColor: '#2E7D32', borderColor: '#2E7D32' },
  tabText: { fontSize: 12, fontWeight: 'bold', color: '#2E7D32' },
  tabTextActive: { color: '#ffffff' },

  scrollContent: { padding: 14, paddingBottom: 40 },
  supportFooter: { color: '#4B5563', fontSize: 12, textAlign: 'center', padding: 12 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#1B5E20', marginBottom: 12 },
  pageHint: { color: '#4B5563', fontSize: 13, lineHeight: 19, marginTop: -5, marginBottom: 12 },
  card: { backgroundColor: '#ffffff', padding: 16, borderRadius: 14, marginBottom: 14, borderWidth: 1, borderColor: '#E2E8F0', elevation: 2 },
  weatherCard: { backgroundColor: '#ffffff', padding: 16, borderRadius: 14, marginBottom: 20, borderWidth: 1, borderColor: '#E2E8F0', elevation: 2 },
  weatherLocation: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  weatherCurrentRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 5 },
  weatherIcon: { fontSize: 42 },
  weatherTemperature: { color: '#1B5E20', fontSize: 32, fontWeight: '800' },
  weatherDescription: { color: '#4B5563', fontSize: 14 },
  weatherDetails: { color: '#4B5563', fontSize: 12, marginTop: 8 },
  forecastRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  forecastDay: { flex: 1, minWidth: 0, backgroundColor: '#F8FAF8', borderRadius: 9, padding: 9 },
  forecastDate: { color: '#4B5563', fontSize: 11, fontWeight: '600', textTransform: 'capitalize' },
  forecastTemp: { color: '#4B5563', fontSize: 13, fontWeight: '700', marginTop: 5 },
  forecastRain: { color: '#4B5563', fontSize: 10, marginTop: 4 },
  dataAttribution: { color: '#4B5563', fontSize: 10, marginTop: 10 },
  newsDate: { color: '#4B5563', fontSize: 11, marginBottom: 5 },
  linkText: { color: '#1B5E20', fontSize: 13, fontWeight: '700', marginTop: 6 },
  moreNewsButton: { alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10, backgroundColor: '#EDF4EE', borderRadius: 10 },
  sourceHeading: { color: '#4B5563', fontSize: 12, fontWeight: '700', marginBottom: 5 },
  sourceRow: { gap: 6, paddingHorizontal: 3, marginBottom: 14 },
  searchLinks: { backgroundColor: '#F8FAF8', borderRadius: 10, padding: 10, marginBottom: 14 },
  assistantSourceList: { borderTopWidth: 1, borderTopColor: '#E2E8F0', marginTop: 12, paddingTop: 8 },
  emptyApplications: { color: '#4B5563', fontSize: 14, lineHeight: 20, textAlign: 'center', paddingVertical: 8 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardTitle: { fontSize: 16, fontWeight: 'bold', color: '#2E7D32', flex: 1, minWidth: 0, flexShrink: 1 },
  amountText: { fontSize: 22, fontWeight: 'bold', color: '#2E7D32', marginBottom: 6 },
  cardDesc: { fontSize: 14, color: '#4B5563', lineHeight: 20, marginBottom: 10 },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12, backgroundColor: '#FFF7E6', padding: 8, borderRadius: 8 },
  statusLabel: { fontSize: 14, color: '#4B5563' },
  statusValue: { fontSize: 14, fontWeight: 'bold', color: '#1B5E20' },
  supportMeta: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingVertical: 7 },
  supportMetaLabel: { color: '#4B5563', fontSize: 12 },
  supportMetaValue: { color: '#2E7D32', fontSize: 12, fontWeight: '700', maxWidth: '62%', textAlign: 'right' },
  supportEligibility: { color: '#4B5563', fontSize: 12, lineHeight: 17, marginTop: 6 },
  supportBadge: { alignSelf: 'flex-start', backgroundColor: '#FFF7E6', borderRadius: 12, paddingHorizontal: 9, paddingVertical: 4, marginBottom: 8 },
  supportBadgeText: { color: '#D97706', fontSize: 11, fontWeight: '700' },
  deadlineLabel: { color: '#D97706', fontWeight: '700' },
  supportStatus: { color: '#2E7D32', fontSize: 12, fontWeight: '700', marginTop: 8 },

  miniSpeakBtn: { backgroundColor: '#EDF4EE', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8 },
  miniSpeakText: { fontSize: 12, fontWeight: 'bold', color: '#1B5E20' },

  knowledgePanel: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 14, padding: 12, marginBottom: 14 },
  knowledgeHeading: { color: '#111827', fontSize: 16, fontWeight: '800', marginBottom: 10 },
  knowledgeTabs: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  knowledgeTab: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#D5E3D7', backgroundColor: '#F4F8F4' },
  knowledgeTabActive: { backgroundColor: '#DCEBDD', borderColor: '#9BC59F' },
  knowledgeTabText: { color: '#4B5563', textAlign: 'center', fontSize: 12, lineHeight: 16, fontWeight: '700' },
  knowledgeTabTextActive: { color: '#1B5E20' },
  knowledgeCard: { backgroundColor: '#F8FAF8', borderRadius: 10, padding: 12, marginBottom: 8 },
  knowledgeQuestion: { color: '#1B5E20', fontSize: 14, lineHeight: 20, fontWeight: '700', marginBottom: 5 },
  knowledgeAnswer: { color: '#4B5563', fontSize: 13, lineHeight: 19 },
  knowledgeEmpty: { color: '#4B5563', fontSize: 12, lineHeight: 18, paddingVertical: 4 },
  knowledgeMoreButton: { alignSelf: 'flex-start', backgroundColor: '#EDF4EE', borderRadius: 9, paddingVertical: 9, paddingHorizontal: 12, marginTop: 2 },
  knowledgeMoreText: { color: '#1B5E20', fontSize: 13, fontWeight: '700' },

  primaryBtn: { backgroundColor: '#2E7D32', paddingVertical: 14, paddingHorizontal: 20, borderRadius: 12, alignItems: 'center', width: '100%', marginBottom: 14 },
  primaryBtnText: { color: '#ffffff', fontSize: 15, fontWeight: 'bold' },
  actionBtn: { backgroundColor: '#1B5E20', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  actionBtnMargin: { backgroundColor: '#1B5E20', paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 14 },
  actionBtnText: { color: '#ffffff', fontSize: 14, fontWeight: 'bold' },

  assistantActions: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  assistantActionButton: { flex: 1, minWidth: 0, minHeight: 52, paddingHorizontal: 8, paddingVertical: 10, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  assistantActionText: { color: '#ffffff', fontSize: 13, lineHeight: 18, fontWeight: '700', textAlign: 'center' },
  input: { backgroundColor: '#ffffff', borderWidth: 1, borderColor: '#F2B84B', borderRadius: 12, padding: 14, fontSize: 15, color: '#111827', minHeight: 75, textAlignVertical: 'top', marginBottom: 12 },
  loadingArea: { marginTop: 16, alignItems: 'center' },
  loadingText: { color: '#1B5E20', marginTop: 8, fontWeight: '600' },
  aiResponseText: { fontSize: 15, color: '#111827', lineHeight: 23 },

  profileHeaderCard: { backgroundColor: '#ffffff', padding: 20, borderRadius: 14, alignItems: 'center', marginBottom: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  avatarCircle: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#EDF4EE', justifyContent: 'center', alignItems: 'center', marginBottom: 10 },
  avatarText: { fontSize: 36 },
  profileName: { fontSize: 20, fontWeight: 'bold', color: '#1B5E20' },
  profileBadge: { fontSize: 13, color: '#2E7D32', marginTop: 4, fontWeight: '600' },
  profileRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#FFF7E6' },
  profileRowLast: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 },
  profileLabel: { fontSize: 14, color: '#4B5563', fontWeight: '600' },
  profileValue: { fontSize: 14, color: '#1B5E20', fontWeight: 'bold', maxWidth: '60%', textAlign: 'right' },
  profileEditHint: { color: '#4B5563', fontSize: 12, lineHeight: 17, marginTop: 4 },
  profileActivityTabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  profileActivityTab: { minHeight: 38, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAF8', borderRadius: 20 },
  profileActivityTabSelected: { backgroundColor: '#1B5E20', borderColor: '#1B5E20' },
  profileActivityTabText: { color: '#4B5563', fontSize: 13, fontWeight: '600' },
  profileActivityTabTextSelected: { color: '#ffffff' },
  profileActivityPanel: { marginTop: 8, padding: 12, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 12, backgroundColor: '#F8FAF8' },
  profileRemoveActivity: { alignSelf: 'flex-start', paddingVertical: 8, marginTop: 6 },
  profileRemoveActivityText: { color: '#9b3d36', fontSize: 12, fontWeight: '600' },
  editLabel: { fontSize: 13, color: '#2E7D32', fontWeight: 'bold', marginTop: 8, marginBottom: 4 },
  editInput: { backgroundColor: '#F8FAF8', borderWidth: 1, borderColor: '#F2B84B', borderRadius: 8, padding: 10, fontSize: 14, color: '#111827' }
});

function weatherLabel(code) {
  const labels = { 0: 'Açık', 1: 'Az bulutlu', 2: 'Parçalı bulutlu', 3: 'Kapalı', 45: 'Sisli', 48: 'Sisli', 51: 'Hafif çisenti', 53: 'Çisenti', 55: 'Yoğun çisenti', 61: 'Hafif yağmurlu', 63: 'Yağmurlu', 65: 'Kuvvetli yağmurlu', 71: 'Hafif karlı', 73: 'Karlı', 75: 'Yoğun kar', 80: 'Sağanak', 81: 'Sağanak', 82: 'Kuvvetli sağanak', 95: 'Gök gürültülü fırtına' };
  return labels[code] || 'Hava durumu';
}

function weatherIcon(code) {
  if ([0, 1].includes(code)) return '☀️';
  if ([2].includes(code)) return '🌤️';
  if ([3, 45, 48].includes(code)) return '☁️';
  if ([71, 73, 75].includes(code)) return '🌨️';
  if ([95].includes(code)) return '⛈️';
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return '🌧️';
  return '🌦️';
}

function ExternalLink({ url, label }) {
  if (!url) return null;
  return <TouchableOpacity onPress={() => Linking.openURL(url).catch(() => {})}><Text style={styles.linkText}>{label || 'Kaynağı aç ↗'}</Text></TouchableOpacity>;
}

function SupportCard({ item, speakText, speechId, activeSpeechId, isSpeaking }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{item.title}</Text>
        <TouchableOpacity style={styles.miniSpeakBtn} onPress={() => speakText(item.kind === 'recommendation' ? `${item.title}. ${item.summary}. ${item.eligibility}` : `${item.title}. ${item.summary}. Tutar: ${item.amount}. Son tarih: ${item.deadline}. Uygunluk: ${item.eligibility}`, false, speechId)}>
          <Text style={styles.miniSpeakText}>{isSpeaking && activeSpeechId === speechId ? '⏹️ Durdur' : '🔊 Dinle'}</Text>
        </TouchableOpacity>
      </View>
      {!!item.badge && <View style={styles.supportBadge}><Text style={styles.supportBadgeText}>{item.badge}</Text></View>}
      <Text style={styles.cardDesc}>{item.summary}</Text>
      {item.kind !== 'recommendation' && <>
        <View style={styles.supportMeta}><Text style={styles.supportMetaLabel}>Tutar</Text><Text style={styles.supportMetaValue}>{item.amount}</Text></View>
        <View style={styles.supportMeta}><Text style={[styles.supportMetaLabel, item.deadline && item.deadline !== 'Belgede belirtilmemiş' && styles.deadlineLabel]}>Son tarih</Text><Text style={styles.supportMetaValue}>{item.deadline}</Text></View>
      </>}      {!!item.eligibility && <Text style={styles.supportEligibility}>{item.eligibility}</Text>}
      <ExternalLink url={item.sourceUrl} label="Resmî kaynağı görüntüle ↗" />
    </View>
  );
}




