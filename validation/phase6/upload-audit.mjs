// Phase 6 holdout validation. Default: actual local OCR. Opt-in live mode uses the existing vision and teaching APIs, never provider doubles.
import {once} from 'node:events';
import {readFile,writeFile} from 'node:fs/promises';
import {createServer} from '../../src/server.js';
import {localOcr,visionProvider} from '../../src/providers.js';
import {teachingProvider} from '../../src/teaching/provider.js';
const folder=new URL('./uploads/',import.meta.url);
const cases=[
 ['01-textbook','OpenStax physics textbook excerpt','Single slit diffraction',['single slit forms','diffraction gratings','central maximum','evenly spaced lines']],
 ['02-handwritten','Ramanujan’s historical handwritten master theorem page','Handwritten mathematical notation',[]],
 ['03-calculation','Printed transport-fare equations','Comparing linear transport costs',['45 + 8d','15 + 11d','30 = 3d','125 rupees']],
 ['04-labelled-science','OpenStax labeled slit and ray schematic','Single slit ray paths',['bright','dark']],
 ['05-geography-map','USGS world map of tectonic plates and active volcanoes','Reading a tectonic plate map',['pacific','plate']],
 ['06-weather-table','Weather station table: time, temperature and pressure','Weather station readings',['temperature','1016 hpa','1012 hpa','1008 hpa']],
 ['07-science-graph','OpenStax single-slit intensity graph plus title','Single-slit intensity graph',['intensity across a single slit']],
 ['08-unlabelled-balance','Unlabelled balance scale illustration','Comparing a balance scale',[]],
 ['09-two-topics','Magnetic compass image and unrelated syllable text','Magnetic compass',['magnetic field','vowels form syllables','compass']],
 ['10-hindi','Hindi geography passage about tides','ज्वार और भाटा',['ज्वार और भाटा','समुद्र','चंद्रमा']],
 ['11-cropped-calculation','Cropped transport equation with missing edges','Transport costs',['30 = 3d']],
 ['12-rotated-no-exif','Pixels rotated 90°; no EXIF','Single slit diffraction',['single slit forms','central maximum']],
 ['13-rotated-exif','Pixels rotated 90°; valid EXIF orientation tag','Single slit diffraction',['single slit forms','central maximum']],
 ['14-blurred','Severely blurred physics textbook image','Single slit diffraction',[]],
 ['15-dark','Darkened physics textbook image','Single slit diffraction',[]],
 ['16-low-resolution','Weather table shrunk to 252×180','Weather station readings',[]],
 ['17-batch','Unrelated readable and unreadable pages in a two-page batch','Weather station readings',['temperature','1016 hpa'],['06-weather-table','15-dark']],
];
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const letterOrDigit=/[\p{L}\p{M}\p{N}]/u;
function matchesAnchor(text,anchor){
 const hay=normalize(text),key=normalize(anchor);let i=hay.indexOf(key);
 while(i!==-1){
  if(!letterOrDigit.test(hay[i-1]??'')&&!letterOrDigit.test(hay[i+key.length]??''))return true;
  i=hay.indexOf(key,i+1);
 }return false;
}
const live=process.argv.includes('--live'),smoke=process.argv.includes('--smoke');
const transport=[];
let authOrLimitFailure=false;
const observeTransport=service=>async(url,options)=>{
 const start=performance.now();
 try{const response=await fetch(url,options);const status=response.status;
  transport.push({service,status,ms:Math.round(performance.now()-start)});
  if([401,403,429].includes(status))authOrLimitFailure=true;
  return response;
 }catch(error){transport.push({service,unreachable:true,ms:Math.round(performance.now()-start)});throw error;}
};
const vision=live?visionProvider(process.env,observeTransport('vision')):null;
const teaching=live?teachingProvider(process.env,observeTransport('teaching')):null;
if(live&&(!vision||!teaching)){console.error('BLOCKED: no live requests sent. Privately configure server credentials for both vision and teaching.');process.exit(2);}
const selected=smoke?cases.filter(x=>['01-textbook','03-calculation','10-hindi'].includes(x[0])):cases;
const ocr=localOcr(),server=createServer({ocr,vision,teaching});
server.listen(0,'127.0.0.1');await once(server,'listening');const api=`http://127.0.0.1:${server.address().port}/api`;
const request=(path,data)=>fetch(`${api}/${path}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
const records=[],memory=[];
try{
 for(const [id,description,focus,anchors,files=[id]] of selected){
  const form=new FormData();for(const file of files){const blob=new Blob([await readFile(new URL(`${file}.jpg`,folder))],{type:'image/jpeg'});form.append('photos',blob,`${file}.jpg`);}
  const t=performance.now();const out=await fetch(`${api}/analyze`,{method:'POST',body:form});const a=await out.json(),ms=Math.round(performance.now()-t);
  if(!out.ok){records.push({id,description,files,http:out.status,ms,error:a.error});if(authOrLimitFailure)break;continue;}
  const u=a.understanding;
  const text=u.recognizedText.map(x=>x.text).join('\n');
  const anchorResults=Object.fromEntries(anchors.map(w=>[w,matchesAnchor(text,w)]));
  let correction=null,planning=null;
  if(a.next.kind!=='replace'){
   let d=null;
   if(a.next.kind==='clarify_section'){
    const x=await request('resolve',{analysis:a,draft:d,change:{action:'explain',value:'I can identify the topic; the unclear part is not verified.'}});
    if(x.ok)d=await x.json();else correction={error:x.status};
   }
   const x=await request('resolve',{analysis:a,draft:d,change:{action:'correct',value:focus}});
   if(x.ok){const changed=await x.json();const y=await request('resolve',{analysis:a,draft:changed,change:{action:'confirm'}});const yj=await y.json();correction={status:y.status,focus:yj.focus?.topic,provenance:yj.focus?.provenance,verifiedClarifications:yj.childClarifications?.filter(c=>c.verified).length};
    if(y.ok&&(live||['01-textbook','03-calculation','10-hindi'].includes(id))){const p=await request('lesson-plan',{confirmed:yj,runtime:'pagepal.scene.v2'});const pj=await p.json();planning={http:p.status,status:pj.status,reason:pj.notice?.reason,message:pj.message,notice:pj.notice};if(live&&pj.status==='ready'){const validated=await request('player/validate',pj.plan);planning.playableHttp=validated.status;planning.plan=pj.plan;}}
   }else correction={error:x.status};
  }else{
   const x=await request('resolve',{analysis:a,draft:null,change:{action:'correct',value:focus}});correction={retakeRequired:x.status===400,http:x.status};
  }
  memory.push(process.memoryUsage().rss);
  records.push({id,description,files,http:out.status,ms,source:a.source,topic:u.topic,subject:u.subject,language:u.language,assessment:u.assessment,next:a.next,quality:a.quality,...(live?{understanding:u}:{}),recognizedText:text,ocrConfidence:a.ocr.map(p=>({page:p.page,confidence:p.confidence})),diagramCount:u.diagrams.length,tableCount:u.tables.length,mathCount:u.math.length,candidateCount:u.candidateTopics.length,anchorResults,correction,...(planning?{planning}:{})});
  if(authOrLimitFailure)break;
 }
 const timings=records.filter(r=>r.http===200).map(r=>r.ms).sort((a,b)=>a-b);const q=(f)=>timings[Math.ceil(f*timings.length)-1];
 const result={runtime:process.version,mode:live?'live configured vision/teaching plus local OCR; manual grounding review pending':'actual local English OCR; live vision and planner disabled',...(live?{visionProvider:process.env.PAGEPAL_AI_PROVIDER||'openai-compatible',teachingProvider:process.env.PAGEPAL_TEACHING_PROVIDER||process.env.PAGEPAL_AI_PROVIDER||'openai-compatible',model:process.env.PAGEPAL_AI_PROVIDER==='anthropic'?(process.env.ANTHROPIC_MODEL||'claude-haiku-5-5'):null,transport,stoppedForAuthOrRateLimit:authOrLimitFailure}:{}),coldFirstCaseMs:records[0]?.ms,peakSampledServerProcessRssMiB:memory.length?Math.round(Math.max(...memory)/1048576):null,ms:{n:timings.length,min:timings[0],median:q(.5),p95:q(.95),max:timings.at(-1)},cases:records};
 await writeFile(new URL(live?(smoke?'./evidence/holdout-live-smoke.json':'./evidence/holdout-live-results.json'):(smoke?'./evidence/holdout-local-smoke.json':'./evidence/holdout-results.json'),import.meta.url),JSON.stringify(result,null,2)+'\n');
 for(const r of records)console.log(r.id,r.http,r.ms,r.next?.kind,r.quality?.map(p=>p.issues.map(x=>x.code).join('+')).join('/'),live?undefined:r.recognizedText?.replace(/\n/g,' ').slice(0,95),r.anchorResults,r.correction?.status??r.correction?.http);
 console.log(result.ms,'RSS MiB',result.peakSampledServerProcessRssMiB);
 if(live){const ready=records.filter(x=>x.planning?.status==='ready'&&x.planning?.playableHttp===200).length;console.log(`Live ready and schema-validated plans: ${ready}. Grounding and instructional quality still require human review.`);if(authOrLimitFailure||!transport.some(x=>x.service==='vision'&&x.status===200)||!ready)process.exitCode=1;}
}finally{await new Promise(done=>server.close(done));await ocr.close?.();}
