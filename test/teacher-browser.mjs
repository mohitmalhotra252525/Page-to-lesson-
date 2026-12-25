import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { demoPlan } from './player-demo.js';
import { learningReport } from '../src/teacher/contracts.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const host=process.env.PAGEPAL_TEST_URL||'http://127.0.0.1:3000/';
const url=new URL('/play?demo=1',host).toString();
const browser=await chromium.launch({args:['--no-sandbox']});
const btn=(page,label)=>page.getByRole('button',{name:label,exact:true});
const next=page=>btn(page,'Next step →').click();
const hint=page=>btn(page,'◇ Hint').click();
const keys=page=>page.evaluate(()=>Object.keys(localStorage).filter(s=>s.startsWith('pagepal.progress.v1:')));
const feedback=(page,text)=>page.locator('.pp-feedback').getByText(text,{exact:false}).waitFor();
const waitPlayer=page=>page.getByRole('heading',{name:'The Shape Studio'}).waitFor();
const open=async(page,route=url)=>{await page.goto(route);await waitPlayer(page);};
async function scenario(label,options,run,init){
  const context=await browser.newContext({acceptDownloads:true,...options});
  try{
    if(init)await context.addInitScript(init);
    const page=await context.newPage();page.setDefaultTimeout(10000);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await run(page,context);assert.deepEqual(errors,[]);console.log(`PASS ${label}`);
  }finally{await context.close();}
}
try{
  await scenario('mobile adaptive flow: repeated response, four hint levels, narrower choices, review and assisted recovery',{viewport:{width:390,height:844},hasTouch:true},async page=>{
    await open(page);assert.equal((await keys(page)).length,0);
    await btn(page,'Purple triangle').click();await btn(page,'Triangle dock').click();await next(page);
    for(let i=0;i<2;i++){await btn(page,'Blue circle').click();await btn(page,'Gold').click();}
    await page.getByText('The same choice came up more than once.',{exact:false}).waitFor();
    await hint(page);await page.getByText('Look here',{exact:true}).waitFor();assert.ok(await page.locator('.pp-object.is-coached').count()>0);
    await hint(page);await page.getByText('Look for a connection',{exact:true}).waitFor();
    await hint(page);await page.getByText('Watch one step',{exact:true}).waitFor();await btn(page,'Show the example').click();await btn(page,'Next clue').click();
    assert.match(await page.locator('.pt-example-step').textContent(),/2 \/ 2/);
    await hint(page);await page.getByText('Try another view',{exact:true}).waitFor();
    assert.ok(await page.locator('.pt-compare-item').count()>0);
    assert.equal(await btn(page,'Gold rectangle').count(),0);await btn(page,'Show all choices').click();await btn(page,'Gold rectangle').waitFor();
    await btn(page,'Work on a smaller part').click();assert.equal(await btn(page,'Gold rectangle').count(),0);
    await btn(page,'Blue circle').click();await btn(page,'Blue').click();await btn(page,'Gold rectangle').click();await btn(page,'Gold').click();
    await feedback(page,'Both pairs match');await btn(page,'Review a related step').click();await page.getByRole('heading',{name:'Move the purple triangle into its dock.'}).waitFor();
    assert.equal(await btn(page,'Next step →').isEnabled(),true);
    assert.equal((await keys(page)).length,0);
  });
  await scenario('session: save by choice, pause mid-match, continue without network, resume, and export report',{viewport:{width:1150,height:850}},async (page,context)=>{
    await open(page);await btn(page,'◇ Save progress on this device').click();
    assert.equal((await keys(page)).length,1);
    await btn(page,'Purple triangle').click();await btn(page,'Triangle dock').click();await next(page);
    await btn(page,'Blue circle').click();await btn(page,'Blue').click();await feedback(page,'Pair matched');
    await page.reload();await waitPlayer(page);await page.getByText('Your saved progress is ready.').waitFor();
    assert.equal(await page.locator('.pp-match-link').count(),1);await btn(page,'✓ Blue circle').waitFor();
    await context.setOffline(true);
    await btn(page,'Gold rectangle').click();await btn(page,'Gold').click();await feedback(page,'Both pairs match');
    await btn(page,'Try the next step with fewer prompts').click();await page.getByText('Extra prompt is hidden. A hint is always available.').waitFor();
    for(const label of ['Small','Medium','Large'])await btn(page,label).click();await btn(page,'Check my answer').click();await next(page);
    for(let i=0;i<2;i++){await btn(page,'↷ Rotate right').click();await btn(page,'＋ Make larger').click();}await btn(page,'Check my answer').click();await next(page);
    await btn(page,'Bring together').click();await btn(page,'Check my answer').click();await next(page);
    await btn(page,'Right setting').click();await btn(page,'Finish exploring').click();await next(page);
    await btn(page,'Circle').click();await btn(page,'Finish lesson →').click();await page.getByRole('heading',{name:'Your learning report'}).waitFor();
    const pending=page.waitForEvent('download');await btn(page,'Save learning report').click();const download=await pending;
    assert.equal(download.suggestedFilename(),'pagepal-learning-report.json');
    const report=JSON.parse(await readFile(await download.path(),'utf8'));assert.ok(learningReport.safeParse(report).success);
    assert.equal(report.activitiesCompleted.length,7);assert.equal(report.hintsUsed,0);assert.equal(report.concepts[0].status,'demonstrated');
    assert.equal(report.activitiesCompleted.find(a=>a.activityId==='switch').evidence,'participation');
    await context.setOffline(false);await page.reload();await page.getByRole('heading',{name:'Your learning report'}).waitFor();
    await btn(page,'✓ Forget saved progress').click();assert.equal((await keys(page)).length,0);
    await page.reload();await waitPlayer(page);await page.getByRole('heading',{name:'Move the purple triangle into its dock.'}).waitFor();
  });
  await scenario('plan terminology: optional glossary uses validated words scoped to the activity',{viewport:{width:768,height:900}},async page=>{
    await page.goto(new URL('/play',host).toString());
    const plan=structuredClone(demoPlan);plan.lesson.vocabulary=[{term:'Dock',meaning:'A place where a piece can go.',concept:'control'}];
    await page.locator('#plan-file').setInputFiles({name:'terms.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(plan))});
    await waitPlayer(page);await page.getByText('Words on this step',{exact:true}).click();
    await page.getByText('A place where a piece can go.',{exact:true}).waitFor();
    await btn(page,'Purple triangle').click();await btn(page,'Triangle dock').click();await feedback(page,'found the triangle');
  });
  await scenario('storage denied: page clearly reports the limit while independent play still works',{viewport:{width:390,height:844}},async page=>{
    await open(page);await btn(page,'◇ Save progress on this device').click();
    await page.getByText('This device couldn’t save progress.',{exact:false}).waitFor();
    await btn(page,'Purple triangle').click();await btn(page,'Triangle dock').click();await feedback(page,'found the triangle');
    await next(page);await page.getByRole('heading',{name:'Match each piece to its colour name.'}).waitFor();
  },()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Local storage denied');}}));
}finally{await browser.close();}
