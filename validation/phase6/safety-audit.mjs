// Functional defensive validation against an isolated localhost app. Never uses real user records or providers.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile,writeFile} from 'node:fs/promises';
import sharp from 'sharp';
import {createServer} from '../../src/server.js';
import {createFamilyService} from '../../src/parent/service.js';
import {visionProvider} from '../../src/providers.js';
import {teachingProvider} from '../../src/teaching/provider.js';
import {prepareImage} from '../../src/images.js';
import {demoPlan} from '../../test/player-demo.js';
const family=createFamilyService({path:':memory:',env:{PAGEPAL_FAMILY_MODE:'sandbox'}});
const checks=[];
const server=createServer({family,ocr:{read:async()=>[]},vision:null,teaching:null});server.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
const req=(path,value)=>fetch(base+path,value===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-PagePal-Intent':'1'},body:JSON.stringify(value)});
const ok=(caseName,result)=>{checks.push({case:caseName,...result});console.log(caseName,JSON.stringify(result));};
try{
 const home=await req('/');assert.equal(home.status,200);assert.match(home.headers.get('content-security-policy'),/default-src 'self'/);assert.match(home.headers.get('content-security-policy'),/object-src 'none'/);assert.equal(home.headers.get('referrer-policy'),'no-referrer');
 ok('same-origin resource policy and referrer protection',{status:'PASS'});
 for(const path of ['/api/parent/children','/api/parent/audit','/api/parent/billing'])assert.equal((await req(path)).status,401);
 assert.equal((await req('/api/child/check',{playerKey:'session_'+ 'a'.repeat(32)})).status,401);
 assert.equal((await fetch(base+'/api/analyze',{method:'POST',headers:{'x-pagepal-managed':'1'},body:'validation'})).status,401);
 ok('unauthenticated family access and managed upload without credential',{status:'PASS'});
 for(const path of ['/uploads/photo-1.jpg','/src/server.js','/.env','/validation/phase6/uploads/01-textbook.jpg'])assert.equal((await req(path)).status,404);
 ok('no route serving uploads, server sources, config or validation artifacts',{status:'PASS'});
 const source=await readFile(new URL('./uploads/13-rotated-exif.jpg',import.meta.url));assert.ok((await sharp(source).metadata()).exif);
 const result=await prepareImage(new File([source],'phase6-test-photo.jpg',{type:'image/jpeg'}),1);assert.equal(result.exifNormalized,true);assert.equal((await sharp(result.buffer).metadata()).exif,undefined);
 ok('EXIF marked orientation applied and metadata stripped from normalized provider image',{status:'PASS'});
 for(const change of [p=>{p.lesson.steps[0].interaction.kind='unsupported_action';},p=>{p.lesson.steps[0].scene.objects[0].url='https://example.invalid/resource';},p=>{p.lesson.steps[0].instruction='<em>not allowed as markup</em>';},p=>{p.lesson.steps[0].instruction='https://example.invalid/resource';}]){
  const plan=structuredClone(demoPlan);change(plan);const response=await req('/api/player/validate',plan);assert.equal(response.status,422);assert.equal(response.headers.get('cache-control'),'no-store');assert.doesNotMatch(JSON.stringify(await response.json()),/example\.invalid|<em>/);
 }
 ok('unknown action, external resource, markup and URL plan fields rejected without echo',{status:'PASS'});
 for(const path of ['/api/resolve?case=phase6-readiness','/api/lesson-plan?case=phase6-readiness'])assert.equal((await req(path,{})).status,400);
 ok('malformed bodies with query strings return safe 400',{status:'PASS'});
 // Stub transport never calls network; the production adapter supplies the real deadline and maps its failure.
 const waitForAbort=(_url,options)=>new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(options.signal.reason),{once:true}));
 const vision=visionProvider({AI_API_KEY:'test-fixture-only',AI_BASE_URL:'https://fixture.example/v1'},waitForAbort);
 const teaching=teachingProvider({TEACHING_AI_API_KEY:'test-fixture-only',TEACHING_AI_BASE_URL:'https://fixture.example/v1'},waitForAbort);
 const jobs=[['vision adapter deadline',30000,()=>vision.inspect([{page:1,buffer:result.buffer}])],['teaching adapter deadline',45000,()=>teaching.generate({evidence:[]})]];
 await Promise.all(jobs.map(async([name,target,run])=>{const t=performance.now();await assert.rejects(run(),e=>e.status===502&&!/test-fixture-only|fixture\.example/.test(e.message));const ms=Math.round(performance.now()-t);assert.ok(ms>=target-200&&ms<target+12000);ok(name,{status:'PASS',ms,configuredMs:target,mode:'actual adapter AbortSignal with simulated hung transport'});}));
 await writeFile(new URL('./evidence/safety-audit.json',import.meta.url),JSON.stringify(checks,null,2)+'\n');
}finally{server.closeAllConnections();await new Promise(done=>server.close(done));family.close();}
