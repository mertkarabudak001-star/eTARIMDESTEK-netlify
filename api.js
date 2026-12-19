const isLocalWeb = () => typeof window !== 'undefined' &&
  ['localhost', '127.0.0.1'].includes(window.location.hostname);

export async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const endpoint = typeof window === 'undefined'
    ? 'http://127.0.0.1:8083' + path
    : isLocalWeb()
      ? 'http://' + window.location.hostname + ':8083' + path
      : window.location.origin + '/.netlify/functions/api?route=' + encodeURIComponent(path);
  let response;
  try {
    response = await fetch(endpoint, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Uygulama sunucusuna bağlanılamadı. Bağlantınızı kontrol edip yeniden deneyin.');
  }
  let result = {};
  try { result = await response.json(); } catch {}
  if (!response.ok) throw new Error(result.error || 'İşlem tamamlanamadı. Lütfen daha sonra yeniden deneyin.');
  return result;
}