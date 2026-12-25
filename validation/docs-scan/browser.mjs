import assert from 'node:assert/strict';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const dir=process.argv[2],count=Number(process.argv[3]||1);
if(!dir||![1,2].includes(count))throw new Error('Use browser.mjs <prepared folder> <1 or 2>');
const base=process.env.PAGEPAL_TEST_URL||'http://127.0.0.1:3000';
assert.equal((await (await fetch(new URL('/api/capabilities',base))).json()).vision,false);
const browser=await chromium.launch({args:['--no-sandbox']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true});
 await page.goto(base,{timeout:18000});await page.getByRole('button',{name:'Choose photos',exact:true}).waitFor({timeout:10000});
 await page.locator('#files').setInputFiles(join(dir,'usgs-two-page-excerpt.pdf'));
 await page.getByRole('alert').getByText('Choose a JPG, PNG or WebP photo.',{exact:false}).waitFor();
 await page.locator('#files').setInputFiles(Array.from({length:count},(_,i)=>join(dir,`usgs-page-${i+1}.jpg`)));
 await page.getByText(`${count} / 4`,{exact:true}).waitFor();
 const pending=page.waitForResponse(r=>r.url().endsWith('/api/analyze')&&r.request().method()==='POST',{timeout:45000});
 const start=performance.now();await page.getByRole('button',{name:'Read my photos',exact:true}).click();
 const res=await pending,body=await res.json();
 const run={pagesSelected:count,browser:'Chromium touch viewport 390×844',pdfRejectedByPicker:true,ocrHttp:res.status(),ms:Math.round(performance.now()-start),error:body.error,ocrPages:body.understanding?.recognizedText.map(x=>x.region.page)};
 if(res.ok()){
  const input=page.getByLabel('What would you like to understand about this page?');await input.waitFor();await input.fill('Groundwater and surface water');
  await page.getByRole('button',{name:'Review my topic',exact:true}).click();await page.getByRole('button',{name:'Yes, that’s right',exact:true}).click();
  await page.getByRole('heading',{name:'Understanding confirmed',exact:true}).waitFor();run.focalCorrectionConfirmed=true;
 }
 await writeFile(new URL(`./browser-${count}-page.json`,import.meta.url),JSON.stringify(run,null,2)+'\n');console.log(JSON.stringify(run,null,2));
 if(!res.ok())process.exitCode=1;
}finally{await browser.close();}
