import { Readable } from 'node:stream';
import { createHmac } from 'node:crypto';
import server from '../lib/server.bundle.cjs';
export default async function handler(request) {
  if (request.method !== 'GET' || new URL(request.url).searchParams.get('test') !== '9006ab38d1004e3f9de1f6b73f3b2348') return new Response(null, {status:404});
  try {
    const payload = Buffer.from(JSON.stringify({role:'user',userId:'diagnostic-nonexistent',expiresAt:Date.now()+60000})).toString('base64url');
    const sig = createHmac('sha256',process.env.ETARIM_SESSION_SECRET).update(payload).digest('base64url');
    const req = Readable.from([Buffer.from(JSON.stringify({question:'Merhaba'}))]);
    req.method='POST'; req.url='/api/ai/chat'; req.headers={authorization:'Bearer '+payload+'.'+sig};
    let status=200, body='';
    const res={headersSent:false,writeHead(code){status=code;this.headersSent=true;},end(value=''){body=String(value);}};
    await server.handleNetlifyRequest(req,res);
    const data=JSON.parse(body || '{}');
    return Response.json({status,hasAnswer:!!data.answer,error:data.error||null},{headers:{'Cache-Control':'no-store'}});
  } catch (error) { return Response.json({error:'Diagnostic failed', errorType:error?.name || 'Error', statusCode:error?.statusCode || 500},{status:500}); }
}
