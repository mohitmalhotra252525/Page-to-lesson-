import assert from 'node:assert/strict';
import {createServer} from '../src/server.js';
import {demoPlan} from './player-demo.js';
import {fixture} from './fixtures.js';
import {material,makeConfirmed,mockReply} from './teaching-fixtures.js';
import {planLesson} from '../src/teaching/engine.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const planner={generate:async input=>mockReply(input,{topic:'Dating wood with tree rings',text:'Tree rings help researchers date old wood.',strategy:'comparison',kind:'choose',labels:['Wide rings','Narrow rings']})};
const server=createServer({vision:null,teaching:planner});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({args:['--no-sandbox']});
const create=async (options)=>{const context=await browser.newContext(options);const page=await context.newPage();page.setDefaultTimeout(9000);const errors=[];page.on('pageerror',err=>errors.push(err.message));return {context,page,errors};};
const stage=(page,id)=>page.locator(`[data-object="${id}"] .pp-hit`);
const center=async (target)=>{await target.scrollIntoViewIfNeeded();const r=await target.boundingBox();return{x:r.x+r.width/2,y:r.y+r.height/2};};
const noOverflow=(page)=>page.evaluate(()=>document.documentElement.scrollWidth===window.innerWidth);
const action=(page,label)=>page.getByRole('button',{name:label,exact:true});
const next=page=>action(page,'Next step →').click();
const runLabel=(page,text)=>page.locator('.pp-feedback').getByText(text,{exact:false}).waitFor();
const settle=async (page,locator,expected)=>{let last;for(let i=0;i<20;i++){last=await page.locator(locator).getAttribute('transform');if(last?.includes(expected))return;await page.waitForTimeout(45);}assert.match(last??'',new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));};
const clickPrimary=page=>action(page,'Check my answer').click();
async function smoke(name,options,fn){const {context,page,errors}=await create(options);try{await fn(page,context);assert.deepEqual(errors,[]);console.log(`PASS ${name}`);}finally{await context.close();}}
try{
  await smoke('desktop: playback, mouse drag, matching, keyboard reorder, transform, group, experiment and final assessment',{viewport:{width:1440,height:900}},async page=>{
    await page.goto(`${base}/play?demo=1`);await page.getByRole('heading',{name:'The Shape Studio'}).waitFor();
    assert.ok(await noOverflow(page));assert.equal(await page.locator('.pp-svg').count(),1);
    assert.equal(await action(page,'Next step →').isDisabled(),true);
    await action(page,'▶ Play demo').click();await action(page,'Ⅱ Pause').click();
    await action(page,'▶ Resume').click();await action(page,'Skip motion').click();await action(page,'↻ Replay').waitFor();
    const from=await center(stage(page,'triangle'));
    await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(from.x,from.y+100,{steps:8});await page.mouse.up();
    await runLabel(page,'Try dropping it inside');
    const target=await center(stage(page,'dock'));
    await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(target.x,target.y,{steps:12});await page.mouse.up();await runLabel(page,'You found');
    await next(page);await action(page,'Blue circle').click();await action(page,'Gold').click();await runLabel(page,'does not match');
    await action(page,'Blue circle').click();await action(page,'Blue').click();await runLabel(page,'Pair matched');
    await action(page,'Gold rectangle').click();await action(page,'Gold').click();await runLabel(page,'Both pairs match');assert.equal(await page.locator('.pp-match-link').count(),2);
    await next(page);for(const text of ['Large','Small','Medium']){await action(page,text).focus();await page.keyboard.press('Enter');}
    await clickPrimary(page);await runLabel(page,'Check the order again');
    await action(page,'Move later: Large').focus();await page.keyboard.press('Enter');await page.keyboard.press('Enter');
    await clickPrimary(page);await runLabel(page,'size order');
    await next(page);assert.equal(await page.locator('[data-layer="front"] [data-object="arrow"]').count(),1);
    await action(page,'▶ Play demo').click();await action(page,'Skip motion').click();await settle(page,'[data-object="arrow"] .pp-shape','rotate(30) scale(1.2)');
    await clickPrimary(page);await runLabel(page,'Check how far');
    for(let i=0;i<2;i++){await action(page,'↷ Rotate right').click();await action(page,'＋ Make larger').click();}
    await settle(page,'[data-object="arrow"] .pp-shape','rotate(30) scale(1.2)');await clickPrimary(page);await runLabel(page,'new pose');
    await next(page);const before=await page.locator('[data-object="part_a"]').getAttribute('transform');
    await action(page,'Bring together').click();assert.notEqual(await page.locator('[data-object="part_a"]').getAttribute('transform'),before);
    await action(page,'Separate').click();assert.equal(await page.locator('[data-object="part_a"]').getAttribute('transform'),before);
    await action(page,'Bring together').click();await clickPrimary(page);await runLabel(page,'are together');
    await next(page);assert.equal(await action(page,'Finish exploring').isDisabled(),true);
    const left=await page.locator('[data-object="pointer"]').getAttribute('transform');
    await action(page,'Right setting').click();await page.getByText('The pointer is above Right.',{exact:true}).waitFor();
    assert.notEqual(await page.locator('[data-object="pointer"]').getAttribute('transform'),left);
    await action(page,'Left setting').click();assert.equal(await page.locator('[data-object="pointer"]').getAttribute('transform'),left);
    await action(page,'Finish exploring').click();await next(page);
    await action(page,'Label').click();await runLabel(page,'Try following');await action(page,'Circle').click();await runLabel(page,'followed the dashed line');
    await action(page,'Finish lesson →').click();await page.getByRole('heading',{name:'You explored every step!'}).waitFor();
    assert.equal(await page.locator('.pp-svg').count(),0);await action(page,'Play again').click();assert.equal(await page.locator('.pp-svg').count(),1);
  });
  await smoke('mobile touch: canceled drag, successful placement, portrait/landscape and reduced motion',{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,reducedMotion:'reduce'},async(page,context)=>{
    await page.goto(`${base}/play?demo=1`);await page.getByRole('heading',{name:'The Shape Studio'}).waitFor();assert.ok(await noOverflow(page));
    const client=await context.newCDPSession(page);
    await action(page,'▶ Play demo').click();await action(page,'↻ Replay').waitFor();assert.equal(await action(page,'Ⅱ Pause').count(),0);
    const from=await center(stage(page,'triangle')),to=await center(stage(page,'dock'));
    const touch=(type,p)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,id:7}]:[]});
    await touch('touchStart',from);await touch('touchMove',{x:from.x+40,y:from.y});await touch('touchCancel');
    assert.equal(await page.locator('.pp-feedback').textContent(),'');
    await touch('touchStart',from);
    for(let i=1;i<=9;i++)await touch('touchMove',{x:from.x+(to.x-from.x)*i/9,y:from.y+(to.y-from.y)*i/9});
    await touch('touchEnd');await runLabel(page,'You found');
    await page.setViewportSize({width:844,height:390});assert.ok(await noOverflow(page));await next(page);
    await page.setViewportSize({width:320,height:650});assert.ok(await noOverflow(page));
    await page.waitForFunction(()=>{const svg=document.querySelector('.pp-svg');return svg?.viewBox.baseVal.width===Math.round(svg.getBoundingClientRect().width);});
    // The actual drag above used touch events. Verify the keyboard-equivalent buttons after rotation.
    await action(page,'Blue circle').focus();await page.keyboard.press('Enter');
    await action(page,'Blue').focus();await page.keyboard.press('Enter');await runLabel(page,'Pair matched');
  });
  await smoke('file import: safe rejection, v1 Hindi lesson and tablet layout',{viewport:{width:768,height:1024},hasTouch:true},async page=>{
    await page.goto(`${base}/play`);
    const bad=structuredClone(demoPlan);bad.lesson.steps[0].interaction.kind='executeExternal';
    await page.locator('#plan-file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});
    await page.getByText(/asks for a scene or action this player does not support/i).waitFor();assert.equal(await page.locator('.pp-svg').count(),0);
    const item=material.hindi;
    const reply=await planLesson({confirmed:makeConfirmed(item)},{generate:async input=>mockReply(input,item)});
    reply.plan.lesson.steps[0].scene.objects.push(
      {id:'slope_line',shape:'line',label:'रेखा',anchor:{x:.25,y:.72},size:'small',tone:'teal',points:[{x:.10,y:.72},{x:.38,y:.72}]},
      {id:'axis',shape:'number_line',label:'अक्ष',anchor:{x:.72,y:.72},size:'small',tone:'blue'});
    await page.locator('#plan-file').setInputFiles({name:'hindi.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(reply.plan))});
    await page.getByRole('heading',{name:item.topic}).waitFor();await page.getByRole('button',{name:'मैंने देख लिया'}).waitFor();assert.ok(await noOverflow(page));
    assert.equal(await page.locator('[data-object="slope_line"] polyline').count(),1);assert.equal(await page.locator('[data-object="axis"] path').count(),1);
  });
  await smoke('Phase 1 to Phase 2 to player: real OCR, mocked planner, modal cleanup and intact plan preview',{viewport:{width:1024,height:768}},async page=>{
    await page.goto(base);await page.locator('#files').setInputFiles({name:'printed.jpg',mimeType:'image/jpeg',buffer:await fixture('printed')});
    await action(page,'Read my photos').click();await page.getByLabel('What would you like to understand about this page?').fill('Dating wood with tree rings');
    await action(page,'Review my topic').click();await action(page,'Yes, that’s right').click();await action(page,'Create lesson plan').click();
    await action(page,'Play lesson').click();const dialog=page.getByRole('dialog',{name:'Lesson player'});
    await dialog.getByRole('heading',{name:'Dating wood with tree rings',exact:true}).waitFor();
    await dialog.getByRole('button',{name:'I’ve looked'}).click();await dialog.getByRole('button',{name:'Next step →'}).click();
    await dialog.getByRole('button',{name:'Wide rings',exact:true}).click();await dialog.getByRole('button',{name:'Close player'}).click();
    await page.locator('.pp-dialog').waitFor({state:'detached'});await action(page,'Save lesson plan').waitFor();assert.equal(await page.locator('.pp-svg').count(),0);
  });
  await smoke('low-end proxy: 4× CPU throttle, bounded scene nodes after repeated resets',{viewport:{width:390,height:844},isMobile:true,hasTouch:true},async(page,context)=>{
    const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});await cdp.send('Performance.enable');
    await page.goto(`${base}/play?demo=1`);await page.getByRole('heading',{name:'The Shape Studio'}).waitFor();
    const start=await page.evaluate(()=>document.querySelectorAll('*').length);
    const perf=await page.evaluate(async()=>{
      const start=performance.now();const samples=[];let prev=start;
      document.querySelector('[data-key="animate"]').click();
      await new Promise(resolve=>{function frame(now){samples.push(now-prev);prev=now;if(now-start>=1150)resolve();else requestAnimationFrame(frame);}requestAnimationFrame(frame);});
      const normal=samples.slice(1).sort((a,b)=>a-b);
      return {frames:normal.length,p95Ms:Number(normal[Math.floor(normal.length*.95)]?.toFixed(1)??0)};
    });
    const bounds=await page.evaluate(()=>{
      const t=performance.now();
      for(let i=0;i<35;i++)Array.from(document.querySelectorAll('.pp-footer button')).find(x=>x.textContent.includes('Reset step')).click();
      return {resetMs:Number((performance.now()-t).toFixed(1)),nodes:document.querySelectorAll('*').length,svg:document.querySelectorAll('.pp-svg').length};
    });
    assert.equal(bounds.svg,1);assert.equal(bounds.nodes,start);assert.ok(perf.frames>=16);
    console.log(`  4× CPU results: ${perf.frames} frames in ~1.15 s; p95 interval ${perf.p95Ms} ms; 35 synchronous resets ${bounds.resetMs} ms; ${bounds.nodes} DOM nodes before/after.`);
  });
} finally {await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
