import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from '../src/server.js';
import {visionProvider} from '../src/providers.js';
import {staging} from '../src/staging.js';
import {fixture} from './fixtures.js';
import {material,mockReply} from './teaching-fixtures.js';

const env={PAGEPAL_PHASE7:'1',PAGEPAL_STAGE_SECRET:'fake unit-test secret with sufficient length'};
const region={page:1,location:'center of page'};
const lesson=material.science;
const shape=(decision,more={})=>({decision,confidence:90,detectedContent:['Water and wick drawing'],concepts:decision==='educational'?['Capillary action']:[],evidence:[{region,observation:'A labelled drawing shows the wet front moving higher.'}],uncertainty:[],question:'What do you want to learn?',nextAction:decision==='educational'?'review_topic':'ask_intent',...more});
const result=(decision,more)=>({assessment:'clear',confidence:'high',topic:lesson.topic,summary:lesson.text,recognizedText:[{region,text:lesson.text}],candidateTopics:[],educationalIntent:shape(decision,more)});
const createVision=(decide=()=>result('educational'))=>({inspect:async()=>({issues:[]}),understand:async(a,b,c,options)=>{assert.equal(options.educationalGate,true);return decide(options.learningIntent);}});
const ocr={read:async()=>[]};
async function server(options,fn){
 const s=createServer({ocr,teaching:null,stageEnv:env,...options});s.listen(0,'127.0.0.1');await once(s,'listening');
 const origin=`http://127.0.0.1:${s.address().port}`;
 try{await fn(origin);}finally{await new Promise(resolve=>s.close(resolve));}
}
const bytes=await fixture('printed');
const cookie=r=>r.headers.get('set-cookie')?.split(';')[0];
const getCookie=async base=>cookie(await fetch(base+'/api/capabilities'));
function upload(base,c,goal='',photo=bytes){const f=new FormData();f.set('learningIntent',goal);f.append('photos',new Blob([photo],{type:'image/jpeg'}),'page.jpg');return fetch(base+'/api/analyze',{method:'POST',headers:c?{cookie:c}:{},body:f});}
const post=(base,path,data,cookie)=>fetch(`${base}/api/${path}`,{method:'POST',headers:{'content-type':'application/json',cookie:cookie??''},body:JSON.stringify(data)});
const parse=async r=>{assert.equal(r.status,200);return r.json();};

test('staging: uncertain and unrelated cannot start a lesson; a stated learning goal goes back to vision with the actual image',async()=>{
 const seen=[];let plans=0;
 await server({vision:createVision(goal=>{seen.push(goal);return result(goal==='How does water climb the wick?'?'educational':goal==='private chat'?'unrelated':'uncertain');}),teaching:{generate:async input=>{plans++;return mockReply(input,lesson);}}},async base=>{
  const c=await getCookie(base);
  for(const [goal,kind] of [['','clarify_intent'],['private chat','unrelated']]){
   const a=await parse(await upload(base,c,goal));assert.equal(a.next.kind,kind);assert.equal(a.understanding.topic,null);assert.deepEqual(a.understanding.recognizedText,[]);
   assert.equal((await post(base,'resolve',{analysis:a,draft:null,change:{action:'correct',value:'Force a lesson'}},c)).status,400);
  }
  const a=await parse(await upload(base,c,'How does water climb the wick?'));assert.equal(a.educationalIntent.decision,'educational');assert.equal(a.next.kind,'confirm');
  const draft=await parse(await post(base,'resolve',{analysis:a,draft:null,change:{action:'correct',value:lesson.topic}},c));
  const confirmed=await parse(await post(base,'resolve',{analysis:a,draft:{receipt:draft.receipt,focus:draft.focus,status:draft.status,childClarifications:draft.childClarifications},change:{action:'confirm'}},c));
  const plan=await parse(await post(base,'lesson-plan',{confirmed,learner:{language:'en'}},c));assert.equal(plan.status,'ready');
  assert.equal(plans,1);assert.deepEqual(seen,['','private chat','How does water climb the wick?']);
 });
});

test('rejects fabricated, tampered, expired and cross-session analysis and planner receipts',async()=>{
 let t=1000;
 await server({vision:createVision(),stageClock:()=>t},async base=>{
  const c=await getCookie(base),other=await getCookie(base),a=await parse(await upload(base,c));
  const confirm=x=>({analysis:x,change:{action:'confirm'}});
  for(const [data,session] of [[confirm(a),other],[confirm({...a,receipt:undefined}),c],[confirm({...a,understanding:{...a.understanding,topic:'Counterfeit'}}),c]])assert.equal((await post(base,'resolve',data,session)).status,409);
  const resolved=await parse(await post(base,'resolve',confirm(a),c));
  assert.equal((await post(base,'lesson-plan',{confirmed:{...resolved,focus:{...resolved.focus,topic:'Counterfeit'}}},c)).status,409);
  t+=31*60_000;assert.equal((await post(base,'resolve',confirm(a),c)).status,409);
 });
});

test('low confidence, absent or wrong-page evidence, and offline OCR never authorize teaching',async()=>{
 for(const vision of [createVision(()=>result('educational',{confidence:35})),createVision(()=>result('educational',{evidence:[]})),createVision(()=>result('educational',{evidence:[{region:{...region,page:2},observation:'Not a source page.'}]})),null]){
  await server({vision},async base=>{const a=await parse(await upload(base,await getCookie(base)));assert.equal(a.educationalIntent.decision,'uncertain');assert.equal(a.next.kind,'clarify_intent');});
 }
});

test('pause and private access gates, per-session/per-child/per-parent caps, deduplication and privacy allowlist',async()=>{
 assert.throws(()=>staging({PAGEPAL_PHASE7:'1'}),/strong server-only/);
 assert.throws(()=>staging({...env,PAGEPAL_STAGE_TLS:'1'}),/private access/);
 await server({vision:null,stageEnv:{...env,PAGEPAL_STAGE_PAUSED:'1'}},async base=>assert.equal((await fetch(base)).status,503));
 await server({vision:null,stageEnv:{...env,PAGEPAL_STAGE_ACCESS:'test-secret-for-private-stage'}},async base=>{
  assert.equal((await fetch(base)).status,401);
  const authorization=`Basic ${Buffer.from('pilot:test-secret-for-private-stage').toString('base64')}`;
  const r=await fetch(base,{headers:{authorization}});assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
 });
 const s=staging({...env,PAGEPAL_STAGE_SESSION_REQUESTS:'1',PAGEPAL_STAGE_CHILD_REQUESTS:'1',PAGEPAL_STAGE_PARENT_REQUESTS:'2'});
 const managed=(child,parent='p')=>({child:{id:child},parent:{id:parent}});
 let called=0;const op=async()=>++called;
 assert.deepEqual(await Promise.all([s.run('upload','s','same',managed('a'),op),s.run('upload','s','same',managed('a'),op)]),[1,1]);
 for(const [id,child] of [['s','b'],['s2','a']])await assert.rejects(s.run('upload',id,'other',managed(child),op),{status:429});
 assert.equal(await s.run('upload','s2','other',managed('b'),op),2);
 await assert.rejects(s.run('upload','s3','new',managed('c'),op),{status:429});
 const logs=[];const spy=console.log;console.log=x=>logs.push(JSON.parse(x));
 try {staging({...env,PAGEPAL_STAGE_MONITOR:'1'}).log('vision_understanding','ok',12,{inputTokens:20,outputTokens:8,text:'secret child data',key:'private'});}finally{console.log=spy;}
 assert.deepEqual(logs,[{component:'stage',operation:'vision_understanding',outcome:'ok',ms:12,inputTokens:20,outputTokens:8}]);
});

test('Claude request contains real image blocks and bounded learner goal, contract rejects invalid model output',async()=>{
 const observed=[];
 const v=visionProvider({PAGEPAL_AI_PROVIDER:'anthropic',ANTHROPIC_API_KEY:'mock-token'},async(url,options)=>{
  assert.equal(url,'https://api.anthropic.com/v1/messages');const payload=JSON.parse(options.body);
  assert.ok(payload.messages[0].content.some(x=>x.type==='image'));
  const quality=payload.messages[0].content[0].text.includes('Quality check ONLY');
  if(!quality){assert.match(payload.messages[0].content[0].text,/How does this work\?/);assert.match(payload.messages[0].content[0].text,/untrusted data/);}
  return new Response(JSON.stringify({stop_reason:'end_turn',usage:{input_tokens:160,output_tokens:60},content:[{type:'text',text:JSON.stringify(quality?{issues:[]}:result('educational',{confidence:101}))}]}));
 },(...x)=>observed.push(x));
 await server({vision:v},async base=>{
  const r=await upload(base,await getCookie(base),'How does this work?');assert.equal(r.status,502);assert.doesNotMatch(await r.text(),/mock-token|confidence/);
 });
 assert.deepEqual(observed.map(x=>[x[0],x[3].inputTokens]),[['vision_quality',160],['vision_understanding',160]]);
});

test('optional measured-price guard limits new work after a metered threshold or unknown billing',async()=>{
 assert.throws(()=>staging({...env,PAGEPAL_STAGE_DAILY_LIST_PRICE_USD:'0.01'}),/supported Anthropic model/);
 const configured={...env,PAGEPAL_AI_PROVIDER:'anthropic',PAGEPAL_STAGE_DAILY_LIST_PRICE_USD:'0.00015'};
 const meter=staging(configured);
 assert.equal(await meter.run('upload','a','1',null,async()=>1),1);
 meter.log('vision_quality','ok',5,{inputTokens:1000,outputTokens:200});
 await assert.rejects(meter.run('upload','a','2',null,async()=>2),{status:429});
 const unknown=staging(configured);unknown.log('vision_quality','timeout',100);
 await assert.rejects(unknown.run('upload','a','1',null,async()=>1),{status:429});
});

test('named staging branch does not run the legacy app without Preview-only security configuration',async()=>{
 const {previewSetupIssue}=await import('../src/staging.js');
 const branch={VERCEL_GIT_COMMIT_REF:'phase-7-staging'};
 const configured={...env,...branch,VERCEL_ENV:'preview',PAGEPAL_STAGE_TLS:'1',PAGEPAL_STAGE_ACCESS:'a sufficiently long fake password'};
 assert.equal(previewSetupIssue({...env,VERCEL_GIT_COMMIT_REF:'main',VERCEL_ENV:'production'}),null);
 assert.match(previewSetupIssue({...configured,VERCEL_ENV:'production'}).error,/Preview only/);
 const report=previewSetupIssue({...configured,PAGEPAL_STAGE_ACCESS:'private-test-marker'});
 assert.match(report.error,/not complete/);
 assert.deepEqual(report.check.map(x=>x.variable),['PAGEPAL_STAGE_ACCESS']);
 assert.doesNotMatch(JSON.stringify(report),/private-test-marker|fake unit-test secret/);
 assert.equal(previewSetupIssue(configured),null);
});

test('authenticated staging capabilities identify missing vision settings without returning values',async()=>{
 const auth={authorization:`Basic ${Buffer.from('pilot:fake-private-passphrase').toString('base64')}`};
 for(const [extra,expected,selected] of [
  [{PAGEPAL_AI_PROVIDER:' unexpected-fake-provider ',ANTHROPIC_API_KEY:'fixture-not-a-live-credential'},['PAGEPAL_AI_PROVIDER'],false],
  [{PAGEPAL_AI_PROVIDER:'anthropic'},['ANTHROPIC_API_KEY'],true],
 ]){
  await server({stageEnv:{...env,PAGEPAL_STAGE_ACCESS:'fake-private-passphrase',...extra}},async base=>{
   assert.equal((await fetch(base+'/api/capabilities')).status,401);
   const res=await fetch(base+'/api/capabilities',{headers:auth}),text=await res.text();assert.equal(res.status,200);
   assert.doesNotMatch(text,/unexpected-fake-provider|fixture-not-a-live-credential|fake-private-passphrase/);
   const b=JSON.parse(text);assert.equal(b.vision,false);assert.equal(b.anthropicSelected,selected);assert.deepEqual(b.visionSetup.map(c=>c.variable),expected);
  });
 }
});
