import http from 'node:http';
import { createServer } from './src/server.js';

// Vercel imports this entrypoint. Start the HTTP server at module load, not
// behind the direct-CLI guard in src/server.js. Do not use a local family
// database in the serverless deployment; the standalone server is unchanged.
// This main-based test branch must never serve a Vercel Production deployment.
const previewOnly=Boolean(process.env.VERCEL||process.env.VERCEL_ENV)&&process.env.VERCEL_ENV!=='preview';
const server=previewOnly?http.createServer((req,res)=>{
  req.resume();
  res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify({error:'This build is restricted to Preview.'}));
}):createServer();
server.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
