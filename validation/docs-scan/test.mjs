// Real local OCR against the configured PagePal HTTP app using only public educational pages.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const dir=process.argv[2];if(!dir)throw new Error('Supply the folder with two rasterized USGS pages and the PDF excerpt.');
const base=process.env.PAGEPAL_TEST_URL||'http://127.0.0.1:3000';
const api=path=>new URL(path,base);
const config=await (await fetch(api('/api/capabilities'))).json();
assert.equal(config.vision,false,'Use a local OCR-only PagePal instance; this test must not send source material to a cloud provider.');
assert.equal(config.teaching,false);
const title='Groundwater and surface water';
const pdf=await readFile(join(dir,'usgs-two-page-excerpt.pdf'));
const images=await Promise.all([1,2].map(i=>readFile(join(dir,`usgs-page-${i}.jpg`))));
const markers={1:['Ground Water and Surface Water','A Single Resource','contaminated aquifers','hydraulically connected'],2:['The Hydrologic Cycle and Interactions','precipitation','evaporation and transpiration','cubic miles']};
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
const upload=async materials=>{
 const body=new FormData();for(const {bytes,type,name} of materials)body.append('photos',new Blob([bytes],{type}),name);
 const start=performance.now(),r=await fetch(api('/api/analyze'),{method:'POST',body});return {http:r.status,body:await r.json(),ms:Math.round(performance.now()-start)};
};
assert.ok(pdf.byteLength>0&&pdf.byteLength<8*1024*1024);
const direct=await upload([{bytes:pdf,type:'application/pdf',name:'usgs-document.pdf'}]);assert.equal(direct.http,415);
const requestImages=images.map((bytes,i)=>({bytes,type:'image/jpeg',name:`photo-${i+1}`}));
const batch=await upload(requestImages);assert.equal(batch.http,200);assert.equal(batch.body.source,'ocr-only');
const u=batch.body.understanding;
assert.deepEqual(u.recognizedText.map(item=>item.region.page),[1,2]);
assert.equal(batch.body.next.kind,'clarify_topic');
const score=u.recognizedText.map(({region,text})=>({page:region.page,ocrConfidence:batch.body.ocr.find(p=>p.page===region.page).confidence,
 anchors:Object.fromEntries(markers[region.page].map(phrase=>[phrase,normalize(text).includes(normalize(phrase))])),text}));
const resolve=(analysis,draft,change)=>fetch(api('/api/resolve'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({analysis,draft,change})});
const response=await resolve(batch.body,null,{action:'correct',value:title});assert.equal(response.status,200);
const draft=await response.json();const finish=await resolve(batch.body,draft,{action:'confirm'});assert.equal(finish.status,200);
const confirmed=await finish.json();assert.equal(confirmed.focus.topic,title);assert.equal(confirmed.focus.provenance,'child');
const report={source:'USGS Circular 1139, printed pages 1 and 2, rendered as JPEG at 216 DPI',mode:batch.body.source,
 directPdf:{http:direct.http,bytes:pdf.byteLength,error:direct.body.error},batch:{http:batch.http,ms:batch.ms,imageBytes:images.map(x=>x.byteLength)},
 next:batch.body.next.kind,confirmedManually:true,topicFromOcr:u.topic,diagrams:u.diagrams.length,tables:u.tables.length,pages:score};
await writeFile(new URL('./results.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({...report,pages:score.map(({text,...page})=>({...page,ocrCharacters:text.length}))},null,2));
