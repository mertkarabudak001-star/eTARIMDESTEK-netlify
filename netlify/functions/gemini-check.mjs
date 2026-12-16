export default async function handler(request) {
  if (request.method !== 'GET' || new URL(request.url).searchParams.get('test') !== '9006ab38d1004e3f9de1f6b73f3b2348') return new Response(null, { status: 404 });
  const key = process.env.ETARIM_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ configured: false });
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(process.env.ETARIM_GEMINI_MODEL || 'gemini-3.5-flash-lite') + ':generateContent', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Merhaba yaz.' }] }] }), signal: AbortSignal.timeout(30000)
    });
    const data = await response.json().catch(() => ({}));
    return Response.json({ configured: true, googleStatus: response.status, status: data.error?.status || 'OK', hasAnswer: !!data.candidates?.[0]?.content?.parts?.length }, { headers: { 'Cache-Control': 'no-store' } });
  } catch { return Response.json({ configured: true, networkError: true }); }
}
