// Only these enumerated public/synthetic fixtures are used. No user-upload paths or production target.
import {once} from 'node:events';
import {writeFile} from 'node:fs/promises';
import {createServer} from '../../src/server.js';
import {corpus,notesSmoke} from './corpus.mjs';
const notesOnly=process.argv.includes('--notes-smoke');
const cases=notesOnly?notesSmoke:corpus;
const mode=process.argv.includes('--live')?'live':'offline';
if(mode==='live'&&!process.env.ANTHROPIC_API_KEY){console.error('BLOCKED: separate private staging Anthropic key missing; no live requests were sent.');process.exit(2);}
const stageEnv={...process.env,PAGEPAL_PHASE7:'1',PAGEPAL_AI_PROVIDER:'anthropic',PAGEPAL_STAGE_SECRET:'ephemeral synthetic run scope only, not used in deployment',PAGEPAL_STAGE_TLS:'0',PAGEPAL_STAGE_ACCESS:'',PAGEPAL_STAGE_PAUSED:'0',PAGEPAL_STAGE_SESSION_REQUESTS:'50',PAGEPAL_STAGE_MINUTE_REQUESTS:'50'};
const s=createServer({stageEnv,vision:mode==='offline'?null:undefined,teaching:null});s.listen(0,'127.0.0.1');await once(s,'listening');
const url=`http://127.0.0.1:${s.address().port}`;
const cookie=(await fetch(url+'/api/capabilities')).headers.get('set-cookie').split(';')[0];
const output=[];
try{
 for(const [id,expected,intent,fixture,description] of cases){
  const form=new FormData();form.set('learningIntent',intent);const images=[await fixture()].flat();
  images.forEach((bytes,i)=>form.append('photos',new Blob([bytes],{type:'image/jpeg'}),`public-case-${i+1}.jpg`));
  const started=performance.now();const res=await fetch(url+'/api/analyze',{method:'POST',headers:{cookie},body:form});const a=await res.json();
  output.push({id,description,expected,actual:a.educationalIntent?.decision??null,next:a.next?.kind??null,http:res.status,ms:Math.round(performance.now()-started)});
  if(mode==='live'&&res.status>=500)break;
 }
}finally{await new Promise(resolve=>s.close(resolve));}
const file=new URL(`./${mode==='live'?(notesOnly?'notes-live-results.local':'live-results.local'):(notesOnly?'notes-offline-results':'offline-results')}.json`,import.meta.url);
await writeFile(file,JSON.stringify({mode,method:mode==='offline'?'Actual local OCR/preflight fallback; expected is educator pre-label, not measured model accuracy.':'Real Anthropic, no planner or production. Manual educator review still required.',output},null,2)+'\n');
console.table(output.map(({id,expected,actual,next,http})=>({id,expected,actual,next,http})));
if(mode==='live'&&(output.length!==cases.length||output.some(x=>x.http!==200||x.actual!==x.expected)))process.exitCode=1;
