import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fixture } from './fixtures.js';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const target = process.env.PAGEPAL_TEST_URL || 'http://127.0.0.1:3000/';
const browser=await chromium.launch({args:['--no-sandbox']});
const screen=async(viewport,work)=>{
  const context=await browser.newContext({viewport,acceptDownloads:true});
  try { const page=await context.newPage(); const errors=[]; page.on('pageerror',error=>errors.push(error.message));
    page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
    await page.goto(target,{waitUntil:'networkidle'});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),viewport.width);
    await work(page); assert.deepEqual(errors,[]);
  } finally { await context.close(); }
};
const upload=async(page,button,kind,options)=>{
  const chooser=page.waitForEvent('filechooser'); await page.getByRole('button',{name:button,exact:true}).click();
  await (await chooser).setFiles({name:`${kind}.jpg`,mimeType:'image/jpeg',buffer:await fixture(kind,options)});
};
try {
  await screen({width:1440,height:900},async page=>{
    await page.getByRole('button',{name:'How it works'}).click();
    await page.getByRole('dialog').getByText('This workspace currently uses local English text reading.',{exact:false}).waitFor();
    await page.getByRole('button',{name:'Got it'}).click();
    await page.locator('#files').setInputFiles({name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('notes')});
    await page.getByRole('alert').getByText(/choose a jpg/i).waitFor();
    await upload(page,'Choose photos','printed');
    await page.getByAltText('Preview of photo 1').waitFor();
    await upload(page,'Add more','diagram');
    await upload(page,'Replace photo 2','math');
    await page.getByRole('button',{name:'Remove photo 2'}).click();
    assert.equal(await page.locator('#count').innerText(),'1 / 4');
    await page.getByRole('button',{name:'Read my photos'}).click();
    await page.getByRole('status').getByText('Reading your photos…').waitFor();
    await page.getByLabel('What would you like to understand about this page?').fill('Tree rings');
    await page.getByText('See what Page to Lesson found').click();
    await page.getByText(/Tree rings help researchers date old wood/).waitFor();
    await page.getByRole('button',{name:'Review my topic'}).click();
    await page.getByRole('button',{name:'Not quite'}).click();
    await page.getByLabel('What should the topic be instead?').fill('Dating historic wooden buildings');
    await page.getByRole('button',{name:'Review my correction'}).click();
    await page.getByRole('button',{name:'Yes, that’s right'}).click();
    await page.getByRole('heading',{name:'Understanding confirmed'}).waitFor();
    const download=page.waitForEvent('download');
    await page.getByRole('button',{name:'Save summary'}).click();
    const data=JSON.parse(await readFile(await (await download).path(),'utf8'));
    assert.equal(data.focus.topic,'Dating historic wooden buildings'); assert.equal(data.status,'confirmed');
    assert.equal(data.focus.provenance,'child');
    await page.getByRole('button',{name:'Start over'}).click();
    await page.getByText('0 / 4',{exact:true}).waitFor();
  });
  console.log('PASS desktop: help, invalid type, add/replace/remove, live OCR, correction, confirmation, JSON download, start over');
  await screen({width:390,height:844},async page=>{
    assert.equal(await page.locator('#capture').getAttribute('capture'),'environment');
    await upload(page,'Take a photo','printed',{dark:true});
    await page.getByRole('button',{name:'Read my photos'}).click();
    await page.getByText(/this photo is too dark/i).waitFor();
    await page.getByRole('button',{name:'Change photos'}).click();
    await upload(page,'Replace photo 1','printed');
    await page.getByRole('button',{name:'Read my photos'}).click();
    await page.getByLabel('What would you like to understand about this page?').waitFor();
  });
  console.log('PASS mobile viewport: native capture picker wiring, photo-quality retake and replacement');
  await screen({width:320,height:650},async (page)=>{await page.getByRole('button',{name:'Choose photos'}).waitFor();});
  console.log('PASS narrow viewport: no horizontal overflow');
} finally { await browser.close(); }
