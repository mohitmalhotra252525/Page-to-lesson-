import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ZodError } from 'zod';
import { LIMITS } from './contract.js';
import { SafeError } from './images.js';
import { localOcr, visionProvider } from './providers.js';
import { analyzeFiles, resolveUnderstanding } from './pipeline.js';
import { teachingProvider } from './teaching/provider.js';
import { planLesson } from './teaching/engine.js';
import { validatePlayable, PlayerContractError } from './player/contract.js';
import { createFamilyService, FamilyError } from './parent/service.js';
import { familyRouter } from './parent/router.js';

const assets = new Map([
  ['/', ['index.html','text/html; charset=utf-8']], ['/styles.css',['styles.css','text/css; charset=utf-8']],
  ['/app.js',['app.js','application/javascript; charset=utf-8']], ['/teaching.js',['teaching.js','application/javascript; charset=utf-8']], ['/fonts/jakarta.woff2',['fonts/jakarta.woff2','font/woff2']],
  ['/art/upload.webp',['art/upload.webp','image/webp']], ['/art/pagepal.svg',['art/pagepal.svg','image/svg+xml']],
]);
assets.set('/export.js',['export.js','application/javascript; charset=utf-8']);
for(const script of ['observe','model','progress','coach','ui'])assets.set(`/teacher/${script}.js`,[`teacher/${script}.js`,'application/javascript; charset=utf-8']);
assets.set('/parents',['parent/index.html','text/html; charset=utf-8']);
assets.set('/join',['parent/join.html','text/html; charset=utf-8']);
assets.set('/parent/join.js',['parent/join.js','application/javascript; charset=utf-8']);
assets.set('/parents/preview-login',['parent/index.html','text/html; charset=utf-8']);
assets.set('/parent/styles.css',['parent/styles.css','text/css; charset=utf-8']);
for(const script of ['app','api','managed','preview-child'])assets.set(`/parent/${script}.js`,[`parent/${script}.js`,'application/javascript; charset=utf-8']);
assets.set('/play',['player/index.html','text/html; charset=utf-8']);
assets.set('/player/styles.css',['player/styles.css','text/css; charset=utf-8']);
assets.set('/player/demo.json',['player/demo.json','application/json; charset=utf-8']);
for(const script of ['app','core','scene','player','launch','strings'])assets.set(`/player/${script}.js`,[`player/${script}.js`,'application/javascript; charset=utf-8']);
const publicRoot = new URL('../public/', import.meta.url);
const uploadLimit = LIMITS.pages * LIMITS.bytes + 64 * 1024;
const jsonLimit = 1024 * 1024;

async function body(req, limit) {
  if (req.headers['content-length'] && Number(req.headers['content-length']) > limit) {
    req.resume(); throw new SafeError(413,'These files are too large. Use up to four photos, each 8 MB or less.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn:false })) {
    size += chunk.length;
    if (size > limit) { req.resume(); throw new SafeError(413,'This request is too large. Try fewer or smaller photos.'); }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

export function createServer({ ocr = localOcr(), vision = visionProvider(), teaching = teachingProvider(), maxActive = 2, family = null, familyEnv = process.env } = {}) {
  let active = 0, planning = 0;
  const household=familyRouter(family,familyEnv);
  return http.createServer({ requestTimeout:32000, headersTimeout:12000 }, async (req,res) => {
    function send(status, payload, type = 'application/json; charset=utf-8') {
      res.writeHead(status, { 'Content-Type':type, 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
        'Cache-Control':type.startsWith('application/json')||req.url.startsWith('/join')||req.url.startsWith('/parents')||req.url.startsWith('/parent/')?'no-store':'no-cache',
        'Content-Security-Policy':"default-src 'self'; img-src 'self' blob: data:; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'self'" });
      res.end(type.startsWith('application/json')? JSON.stringify(payload):payload);
    }
    const started=performance.now();
    let path;
    try {
      const url = new URL(req.url, 'http://app.local');
      path = url.pathname;
      if (req.method === 'GET' && assets.has(path)) {
        const [file,type] = assets.get(path); const bytes=await readFile(new URL(file,publicRoot));
        return send(200,type.startsWith('application/json')?JSON.parse(bytes.toString('utf8')):bytes,type);
      }
      if (req.method === 'GET' && path === '/api/capabilities') return send(200,{ vision:!!vision, teaching:!!teaching, limits:LIMITS });
      if(household.matches(path))return await household.run(req,res,url,body,send);
      if (req.method === 'POST' && path.startsWith('/api/')) {
        if (req.headers['sec-fetch-site'] === 'cross-site') {
          req.resume(); throw new SafeError(403,'Please send photos directly from Page to Lesson.');
        }
        if(['/api/analyze','/api/resolve','/api/player/validate','/api/lesson-plan'].includes(path))household.guardLegacy(req);
        if (path === '/api/analyze') {
          if (active >= maxActive) { req.resume(); throw new SafeError(429,'The photo reader is busy. Please try again in a moment.'); }
          active++;
          try {
            const type = req.headers['content-type'] || '';
            if (!/^multipart\/form-data\s*;/i.test(type)) { req.resume(); throw new SafeError(415,'Please upload photos from the photo picker.'); }
            const raw = await body(req, uploadLimit);
            let data;
            try { data = await new Response(raw, { headers:{ 'Content-Type': type } }).formData(); }
            catch { throw new SafeError(400,'That upload didn’t come through correctly. Please choose the photos again.'); }
            const files = data.getAll('photos');
            if (!files.length || files.length > LIMITS.pages || files.some(f => typeof f === 'string') || [...data.keys()].some(k=>k!=='photos')) {
              throw new SafeError(400,'Choose between one and four photos to continue.');
            }
            return send(200, await analyzeFiles(files, { ocr, vision }));
          } finally { active--; }
        }
        if (path === '/api/player/validate') {
          if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) { req.resume(); throw new SafeError(415,'Choose a Page to Lesson JSON lesson plan.'); }
          const raw=await body(req,512*1024);
          let input;
          try {input=JSON.parse(raw.toString('utf8'));} catch {throw new SafeError(400,'This file isn’t readable lesson JSON.');}
          try {return send(200,validatePlayable(input));}
          catch(e){if(e instanceof PlayerContractError)return send(422,{error:e.message,code:e.code});throw e;}
        }
        if (path === '/api/lesson-plan') {
          if (planning >= maxActive) { req.resume(); throw new SafeError(429,'The teaching planner is busy. Please try again in a moment.'); }
          if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) { req.resume(); throw new SafeError(415,'Please send the confirmed topic from Page to Lesson.'); }
          planning++;
          try {
            const raw = await body(req,jsonLimit);
            let input;
            try { input = JSON.parse(raw.toString('utf8')); } catch { throw new SafeError(400,'The page summary didn’t come through. Please try again.'); }
            return send(200,await planLesson(input,teaching));
          } finally { planning--; }
        }
        if (path === '/api/resolve') {
          if (!(req.headers['content-type'] || '').startsWith('application/json')) { req.resume(); throw new SafeError(415,'Please send your answer from Page to Lesson.'); }
          const raw = await body(req,jsonLimit);
          let data;
          try { data = JSON.parse(raw.toString('utf8')); } catch { throw new SafeError(400,'That answer didn’t come through. Please try again.'); }
          if (!data || typeof data !== 'object') throw new SafeError(400,'Please try sending your answer again.');
          return send(200,resolveUnderstanding(data.analysis,data.draft,data.change));
        }
      }
      req.resume(); return send(404,{ error:'That page isn’t here.' });
    } catch (error) {
      if(process.env.VERCEL_ENV==='preview'&&path==='/api/lesson-plan'&&error instanceof SafeError&&error.code==='grounding_or_scene_validation'){
        console.warn(JSON.stringify({component:'lesson_planning',reason:'grounding_or_scene_validation',ms:Math.round(performance.now()-started)}));
        return send(502,{error:error.message+' (Preview: grounding_or_scene_validation)'});
      }
      if (res.destroyed || res.headersSent) return;
      if (error instanceof FamilyError) { req.resume(); return send(error.status,{error:error.message,code:error.code}); }
      if (error instanceof SafeError) return send(error.status,{ error:error.message });
      if (error instanceof ZodError && path === '/api/lesson-plan') return send(400,{ error:'Please confirm a valid page summary first.' });
      if (error instanceof ZodError && path === '/api/resolve') return send(400,{ error:'That answer couldn’t be read. Please try again.' });
      return send(500,{ error:'Something went wrong while reading the photos. Please try again.' });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const family=createFamilyService();
  if(family)setInterval(()=>family.sweep(true),300000).unref();
  createServer({family}).listen(port,'0.0.0.0',()=>console.log(`Page to Lesson listening on port ${port}`));
}
