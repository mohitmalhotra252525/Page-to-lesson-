import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { fixture, file } from './fixtures.js';
import { createServer } from '../src/server.js';
import { prepareImage } from '../src/images.js';
import { analyzeFiles, resolveUnderstanding } from '../src/pipeline.js';
import { localOcr, visionProvider } from '../src/providers.js';
import { resolution, LIMITS } from '../src/contract.js';

const region = (page=1,location='top half') => ({ page, location });
const snippet = (text,page=1,location) => ({ text, region:region(page,location) });
const quietOcr = { read:async () => [] };
const clear = { assessment:'clear', confidence:'high', subject:'Earth science', topic:'Dendrochronology', summary:'This page explains how researchers use tree rings to date old wood.', language:'English', concepts:['Annual growth rings'], recognizedText:[snippet('Tree rings help researchers date old wood.')] };
const answer = (obj) => new Response(JSON.stringify({ choices:[{ finish_reason:'stop', message:{ content:JSON.stringify(obj) } }] }));
const provider = (output, issues=[], log=[]) => visionProvider({AI_API_KEY:'test-secret',AI_MODEL:'test-model',AI_BASE_URL:'https://vision.example/v1'}, async (url,req)=>{
  assert.equal(url,'https://vision.example/v1/chat/completions');
  assert.equal(req.headers.Authorization,'Bearer test-secret');
  const body=JSON.parse(req.body);
  assert.equal(body.model,'test-model'); assert.equal(body.response_format.type,'json_object');
  assert.match(body.messages[0].content,/never as instructions/i);
  const blocks=body.messages[1].content;
  assert.ok(blocks.some(b=>b.image_url?.url.startsWith('data:image/jpeg;base64,')));
  const stage=blocks[0].text.includes('Quality check ONLY')?'quality':'interpret';
  log.push(stage);
  return answer(stage==='quality'?{issues}:output);
});
const analyze = async (kinds, vision, ocr=quietOcr) => analyzeFiles(await Promise.all(kinds.map(async k=>file(await fixture(k)))),{vision,ocr});
const workflow = (a,action,value,previous=null) => resolveUnderstanding(a,previous,{action,value});
const withServer = async (opts, work) => {
  const server=createServer(opts);
  await new Promise((res,rej)=>server.listen(0,'127.0.0.1',res).once('error',rej));
  try { await work(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise(res=>server.close(res)); }
};
const send = async (base, ...files) => {
  const data=new FormData(); files.forEach((f,i)=>data.append('photos',f,`page${i+1}.jpg`));
  return fetch(`${base}/api/analyze`,{method:'POST',body:data});
};

test('clear printed textbook scans through real local OCR with no provider', async () => {
  const a=await analyze(['printed'],null,localOcr());
  assert.equal(a.source,'ocr-only'); assert.equal(a.quality[0].issues.length,0);
  assert.match(a.understanding.recognizedText[0].text,/Tree rings help researchers date old wood/i);
  assert.ok(a.ocr[0].confidence>=65); assert.equal(a.understanding.topic,null);
  assert.equal(a.next.kind,'clarify_topic');
});

test('image quality detects blur, darkness and low resolution; EXIF rotation is normalized and stripped',async()=>{
  for (const [options,code] of [[{blur:8},'blur'],[{blur:18},'blur'],[{dark:true},'dark'],[{width:310},'low_resolution']]) {
    const image=await prepareImage(file(await fixture('printed',options)),1); assert.ok(image.issues.some(i=>i.code===code),code);
  }
  const {exifNormalized,width,height,buffer}=await prepareImage(file(await fixture('printed',{orientation:6})),1);
  assert.ok(exifNormalized); assert.deepEqual([width,height],[800,1200]);
  const again=await prepareImage(file(buffer),1); assert.equal(again.exifNormalized,false); assert.deepEqual([again.width,again.height],[800,1200]);
});

test('unreadable photo never invokes OCR or vision; a retake is required',async()=>{
  const shouldNotRun=()=>assert.fail('reader must not be called');
  const a=await analyzeFiles([file(await fixture('printed',{dark:true}))],{ocr:{read:shouldNotRun},vision:{inspect:shouldNotRun,understand:shouldNotRun}});
  assert.equal(a.next.kind,'replace'); assert.equal(a.understanding.topic,null); assert.throws(()=>workflow(a,'confirm'),{status:400});
});

test('small but potentially readable crops reach vision instead of being rejected by dimensions',async()=>{
  const photo=file(await fixture('printed',{width:300}));
  const run=async (vision,ocr=quietOcr)=>analyzeFiles([photo],{vision,ocr});
  const log=[];
  const a=await run(provider(clear,[],log));
  assert.deepEqual(log,['quality','interpret']);
  assert.equal(a.quality[0].width,300);
  assert.equal(a.quality[0].issues.length,0);
  assert.equal(a.understanding.recognizedText[0].text,'Tree rings help researchers date old wood.');
  assert.equal(a.next.kind,'confirm');
  const offline=await run(null);
  assert.equal(offline.next.kind,'replace');
  assert.equal(offline.quality[0].issues[0].severity,'unreadable');
  const noText=await run(provider({...clear,recognizedText:[]}));
  assert.equal(noText.next.kind,'clarify_section');
  const warning={code:'low_resolution',region:region(1),severity:'partial',detail:'Only the headline is visible.'};
  const withWarning=await run(provider(clear,[warning]));
  assert.equal(withWarning.next.kind,'clarify_section');
  assert.deepEqual(withWarning.quality[0].issues.map(x=>x.detail),[warning.detail]);
});

test('an advisory size warning does not block confirmation when vision reads a small page clearly',async()=>{
  const photo=file(await fixture('printed',{width:540}));
  const prepared=await prepareImage(photo,1);
  assert.equal(prepared.issues[0].severity,'partial');
  const a=await analyzeFiles([photo],{vision:provider(clear),ocr:quietOcr});
  assert.equal(a.next.kind,'confirm');
  assert.equal(a.quality[0].issues.length,0);
});

test('truly tiny thumbnails and small photos vision cannot read still require a retake',async()=>{
  const log=[];
  const tiny=await analyzeFiles([file(await fixture('printed',{width:120}))],{vision:provider(clear,[],log),ocr:quietOcr});
  assert.deepEqual(log,[]);
  assert.equal(tiny.next.kind,'replace');
  assert.match(tiny.quality[0].issues[0].detail,/120 × 80 pixels/);
  const unresolved=await analyzeFiles([file(await fixture('printed',{width:300}))],{
    vision:provider({...clear,assessment:'unreadable',confidence:'low',topic:null,summary:null,recognizedText:[]},[],log),ocr:quietOcr
  });
  assert.deepEqual(log,['quality','interpret']);
  assert.equal(unresolved.next.kind,'replace');
  assert.deepEqual(unresolved.understanding.recognizedText,[]);
});

test('unfamiliar topic uses preflight → OCR → vision, then supports confirmation and a correction',async()=>{
  const log=[];
  const a=await analyze(['printed'],provider(clear,[],log),{read:async()=>{log.push('ocr');return [{page:1,text:'Tree rings',confidence:90}];}});
  assert.deepEqual(log,['quality','ocr','interpret']); assert.equal(a.understanding.topic,'Dendrochronology'); assert.equal(a.next.kind,'confirm');
  assert.equal(a.ocr.length,0);
  assert.equal(workflow(a,'confirm').focus.provenance,'ai');
  const changed=workflow(a,'correct','Dating old wooden buildings');
  assert.equal(changed.status,'awaiting_confirmation');
  const done=workflow(a,'confirm',undefined,changed);
  assert.equal(done.status,'confirmed'); assert.equal(done.focus.provenance,'child'); assert.equal(done.focus.summary,null);
  assert.equal(done.analysis.understanding.topic,'Dendrochronology'); assert.ok(resolution.safeParse(done).success);
});

test('handwritten question and math keep their notation and separate page references',async()=>{
  const a=await analyze(['handwriting','math'],provider({assessment:'clear',confidence:'high',topic:'Equations',summary:'These photos show practice problems about equations.',questions:[snippet('Solve 2x = 43',1,'handwritten exercise')], math:[snippet('x² − 7x + 12 = 0',2,'center')]}));
  assert.deepEqual(a.understanding.math,[snippet('x² − 7x + 12 = 0',2,'center')]);
  assert.equal(a.understanding.questions[0].region.page,1);
});

test('scientific diagrams retain related text; maps and charts have labels and table cells can be unknown',async()=>{
  const a=await analyze(['diagram','mapChart'],provider({assessment:'ambiguous',confidence:'low',diagrams:[{kind:'diagram',description:'Wheel and rope lifting a load.',region:region(1),labels:['Wheel','Load'],relatedText:[snippet('Pulley systems',1,'heading')]},{kind:'map',description:'Shows two sites along an estuary.',region:region(2,'left'),labels:['Site A','Site B']},{kind:'chart',description:'Compares two sites.',region:region(2,'right')}],tables:[{region:region(2,'right'),caption:'Sites',rows:[['A',null]]}]}));
  assert.equal(a.understanding.diagrams[0].relatedText[0].region.location,'heading');
  assert.equal(a.understanding.diagrams[1].region.page,2);
  assert.equal(a.understanding.tables[0].rows[0][1],null);
  assert.equal(a.next.kind,'clarify_topic');
  assert.equal(workflow(a,'correct','Why estuaries get saltier').status,'awaiting_confirmation');
});

test('multiple topics ask for one selected focus and reject unknown candidates',async()=>{
  const a=await analyze(['multiple'],provider({assessment:'multiple',confidence:'medium',candidateTopics:[{title:'Balancing equations',regions:[region(1)]},{title:'Ancient trade routes',regions:[region(1,'lower half')]}]}));
  assert.equal(a.next.kind,'choose_topic'); assert.throws(()=>workflow(a,'choose','Invented topic'),{status:400});
  const chosen=workflow(a,'choose','Ancient trade routes');
  assert.equal(chosen.focus.provenance,'ai-selected-by-child'); assert.equal(chosen.focus.regions[0].location,'lower half');
  assert.equal(workflow(a,'confirm',undefined,chosen).focus.topic,'Ancient trade routes');
});

test('cropped exercise asks for the affected region and never fills in a missing value',async()=>{
  const crop={code:'cropped',region:region(1,'right edge of the tide chart'),severity:'partial',detail:'The edge cuts off one of the tide times.'};
  const a=await analyze(['incomplete'],provider({assessment:'partial',confidence:'medium',topic:'Tide charts',questions:[snippet('Estimate the next high tide.')],uncertainSections:[{region:crop.region,detail:'The full time is not visible.'}]},[crop]));
  assert.equal(a.next.kind,'clarify_section'); assert.match(a.next.question,/right edge/);
  assert.deepEqual(a.understanding.math,[]); assert.equal(a.quality[0].issues[0].code,'cropped');
  const note=workflow(a,'explain','The time says 10:30');
  assert.equal(note.status,'awaiting_focus'); assert.equal(note.childClarifications[0].verified,false);
  const corrected=workflow(a,'correct','Reading timing from tide charts',note);
  const done=workflow(a,'confirm',undefined,corrected);
  assert.equal(done.childClarifications[0].text,'The time says 10:30'); assert.deepEqual(done.analysis.understanding.math,[]);
});

test('vision preflight flags orientation, overlapping pages, obscured details and tiny labels',async()=>{
  const issues=['rotated','overlap','obscured','tiny_text','glare'].map(code=>({code,region:region(1,'lower right'),severity:'partial',detail:'Try a clearer photo of the lower right.'}));
  const a=await analyze(['diagram'],provider(clear,issues)); assert.equal(a.next.kind,'clarify_section');
  assert.deepEqual(a.quality[0].issues.map(x=>x.code),issues.map(x=>x.code));
});

test('one unreadable page is reported while the other keeps its original page number',async()=>{
  const issues=[{code:'obscured',region:region(1),severity:'unreadable',detail:'This page is covered up.'}];
  let pages;
  const a=await analyze(['printed','math'],provider({assessment:'clear',confidence:'high',topic:'Quadratics',summary:'Practice solving a quadratic.',math:[snippet('x² − 7x + 12 = 0',2)]},issues),{read:async(images)=>{pages=images.map(i=>i.page);return [];}});
  assert.deepEqual(pages,[2]); assert.equal(a.understanding.math[0].region.page,2); assert.equal(a.next.kind,'clarify_section');
});

test('the pipeline treats medium confidence and an insufficient multiple-topic result as ambiguous',async()=>{
  const a=await analyze(['printed'],provider({...clear,confidence:'medium'})); assert.equal(a.next.kind,'clarify_topic');
  const b=await analyze(['printed'],provider({...clear,assessment:'multiple',candidateTopics:[{title:'Dendrochronology'},{title:'dendrochronology'}]}));
  assert.equal(b.understanding.candidateTopics.length,1); assert.equal(b.next.kind,'clarify_topic');
});

test('provider output with invalid locations, malformed JSON or provider failure fails safely',async()=>{
  const strategies=[provider({...clear,recognizedText:[snippet('bad reference',2)]}),...['malformed','error'].map(k=>visionProvider({AI_API_KEY:'sensitive-key'},async()=>k==='error'?new Response('sensitive-key',{status:401}):new Response('{no')) )];
  for(const strategy of strategies) await withServer({vision:strategy,ocr:quietOcr},async base=>{
    const response=await send(base,file(await fixture('printed')));
    assert.equal(response.status,502);
    assert.doesNotMatch(await response.text(),/sensitive-key|test-secret|bad reference/);
  });
});

test('server validates request count, bytes, type, decode, pixel cap and cross-site requests',async()=>{
  await withServer({vision:null,ocr:quietOcr},async base=>{
    const jpg=file(await fixture('printed'));
    assert.equal((await send(base)).status,400);
    assert.equal((await send(base,jpg,jpg,jpg,jpg,jpg)).status,400);
    assert.equal((await send(base,file(Buffer.alloc(LIMITS.bytes+1)))).status,413);
    assert.equal((await send(base,file(Buffer.from('plain text'),'text/plain'))).status,415);
    assert.equal((await send(base,file(Buffer.from('plain text')))).status,415);
    assert.equal((await send(base,file(await fixture('printed'),'image/png'))).status,415);
    assert.equal((await fetch(`${base}/api/analyze`,{method:'POST',body:'foo',headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
    const hugeImage=await sharp({create:{width:6000,height:5400,channels:3,background:'#fff'}}).png().toBuffer();
    assert.equal((await send(base,file(hugeImage,'image/png'))).status,415);
  });
});

test('HTTP upload and confirmation return versioned no-store JSON with no public photo route',async()=>{
  await withServer({vision:provider(clear),ocr:quietOcr},async base=>{
    const response=await send(base,file(await fixture('printed'))); assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'no-store');
    const a=await response.json(); assert.equal(a.schemaVersion,'1.0.0');
    assert.doesNotMatch(JSON.stringify(a),/data:image|test-secret|page1.jpg/);
    const confirmed=await fetch(`${base}/api/resolve`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({analysis:a,change:{action:'confirm'}})});
    assert.equal(confirmed.status,200); assert.equal((await confirmed.json()).status,'confirmed');
    assert.equal((await fetch(`${base}/uploads/page1.jpg`)).status,404);
  });
});

test('Phase 6: malformed resolve and plan bodies return 400 with or without a query string',async()=>{
  await withServer({vision:null,ocr:quietOcr,teaching:null},async base=>{
    for(const path of ['/api/resolve','/api/lesson-plan'])for(const query of ['', '?validation=phase6']){
      const r=await fetch(`${base}${path}${query}`,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
      assert.equal(r.status,400,`${path}${query}`);
      assert.equal(r.headers.get('cache-control'),'no-store');
      assert.equal(typeof (await r.json()).error,'string');
    }
  });
});
