import http from 'node:http';
import { createServer } from './src/server.js';
import { previewBlockReason } from './src/staging.js';

// Vercel imports this entrypoint. Start the HTTP server at module load, not
// behind the direct-CLI guard. The standalone server is unchanged.
const blocked = previewBlockReason(process.env);
const server = blocked ? http.createServer((req,res)=>{
  req.resume();
  res.writeHead(503,{'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify({error:blocked}));
}) : createServer();
server.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
