import { Readable } from 'node:stream';
import server from '../lib/server.bundle.cjs';

export default async function handler(request) {
  try {
    const url = new URL(request.url);
    const route = url.searchParams.get('route') || '/';
    if (!route.startsWith('/api/')) {
      return Response.json({ error: 'API adresi bulunamadı.' }, { status: 404 });
    }
    const req = Readable.fromWeb(request.body || new ReadableStream({ start(controller) { controller.close(); } }));
    req.method = request.method;
    req.url = route;
    req.headers = Object.fromEntries(request.headers.entries());
    let status = 200;
    let headers = {};
    let body = '';
    const res = {
      headersSent: false,
      writeHead(code, values = {}) { status = code; headers = values; this.headersSent = true; },
      end(value = '') { body = String(value); },
    };
    await server.handleNetlifyRequest(req, res);
    return new Response(body, { status, headers });
  } catch (error) {
    console.error('Netlify API:', error?.message || 'Unknown error');
    return Response.json({ error: error?.statusCode ? error.message : 'Sunucu isteği şu anda tamamlayamadı.' }, {
      status: error?.statusCode || 500, headers: { 'Cache-Control': 'no-store' },
    });
  }
}
