export default async function handler(request) {
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  const key = process.env.ETARIM_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
  if (!key) return Response.json({ configured: false }, { headers: { 'Cache-Control': 'no-store' } });
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite', {
      headers: { 'x-goog-api-key': key },
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => ({}));
    return Response.json({ configured: true, googleStatus: response.status, status: data.error?.status || 'OK' }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json({ configured: true, networkError: true }, { headers: { 'Cache-Control': 'no-store' } });
  }
}
