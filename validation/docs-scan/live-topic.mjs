// Opt-in, real Claude vision via Page to Lesson. Use only the prepared public USGS sample pages.
import { once } from 'node:events';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from '../../src/server.js';
import { localOcr, visionProvider } from '../../src/providers.js';
const env={...process.env,PAGEPAL_AI_PROVIDER:'anthropic'};
const calls=[];
const vision=visionProvider(env,async (url,options)=>{
  const started=performance.now();
  try {
    const res=await fetch(url,options);
    calls.push({status:res.status,ms:Math.round(performance.now()-started)});
    return res;
  } catch(error) { calls.push({unreachable:true,ms:Math.round(performance.now()-started)});throw error; }
});
if(!vision){console.error('BLOCKED: ANTHROPIC_API_KEY is not configured. No live requests sent.');process.exit(2);}
const dir=process.argv[2];
if(!dir)throw new Error('Supply the directory containing the prepared public USGS JPEGs (see REPORT.md). Do not use private/child documents.');
const images=await Promise.all([1,2].map(i=>readFile(join(dir,`usgs-page-${i}.jpg`))));
const normalize=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const exact=(text,phrase)=>` ${normalize(text)} `.includes(` ${normalize(phrase)} `);
const markers=[['Ground Water and Surface Water','A Single Resource','contaminated aquifers','hydraulically connected'],['The Hydrologic Cycle and Interactions','precipitation','evaporation and transpiration','cubic miles']];
const tests=[{id:'cover-text',pages:[0]},{id:'hydrologic-cycle',pages:[1]},{id:'two-page-document',pages:[0,1]}];
const server=createServer({ocr:localOcr(),vision,teaching:null});
server.listen(0,'127.0.0.1');await once(server,'listening');
const cases=[];
try {
  for(const test of tests){
    const form=new FormData();
    for(const i of test.pages)form.append('photos',new Blob([images[i]],{type:'image/jpeg'}),`photo-${form.getAll('photos').length+1}.jpg`);
    const start=performance.now();
    const r=await fetch(`http://127.0.0.1:${server.address().port}/api/analyze`,{method:'POST',body:form});
    const a=await r.json(),u=a.understanding;
    const record={case:test.id,http:r.status,ms:Math.round(performance.now()-start),source:a.source,next:a.next?.kind,error:a.error};
    if(u){
      const title=normalize(u.topic??'');
      const water=/ground\s?water/u.test(title)&&title.includes('surface water');
      const cycle=/\b(hydrologic|hydrological|water) cycle\b/u.test(title);
      const automaticTopic=Boolean(u.topic&&a.next?.kind==='confirm');
      record.topic={text:u.topic,summary:u.summary,candidates:u.candidateTopics.map(x=>x.title),automaticTopic,keywordMatch:automaticTopic&&(test.id==='hydrologic-cycle'?cycle:test.id==='cover-text'?water:water||cycle)};
      record.transcription=test.pages.map((original,j)=>{
        const text=u.recognizedText.filter(item=>item.region.page===j+1).map(item=>item.text).join('\n');
        return {printedPage:original+1,text,anchors:Object.fromEntries(markers[original].map(anchor=>[anchor,exact(text,anchor)]))};
      });
    }
    cases.push(record);
    if(calls.some(({status})=>[401,403,429].includes(status)))break;
  }
} finally {await new Promise(resolve=>server.close(resolve));}
const manualReview='Keyword match is only a spot check, not a grounding verdict. Compare the exact topic, summary and transcript to the actual page(s). No manual topic correction was sent.';
await writeFile(new URL('./live-topic-results.json',import.meta.url),JSON.stringify({model:env.ANTHROPIC_MODEL||'claude-haiku-5-5',calls,cases,manualReview},null,2)+'\n');
for(const c of cases)console.log(`${c.case}: HTTP ${c.http} | ${c.source??'-'} | ${c.next??'-'} | ${c.topic?.text??'no topic'} | ${c.ms} ms`);
if(cases.length!==tests.length||cases.some(c=>c.http!==200||c.source!=='vision+ocr'||!c.topic?.keywordMatch))process.exitCode=1;
