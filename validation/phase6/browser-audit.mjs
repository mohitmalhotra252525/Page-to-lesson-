// Full integrated simulated journey: real held-out OCR + test planner + real player/report/dashboard.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from '../../src/server.js';
import {createFamilyService} from '../../src/parent/service.js';
import {teachingProvider} from '../../src/teaching/provider.js';
import {localOcr} from '../../src/providers.js';
import {learningReport} from '../../src/teacher/contracts.js';
import {mockReply} from '../../test/teaching-fixtures.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const ocr=localOcr(),family=createFamilyService({path:':memory:',env:{PAGEPAL_FAMILY_MODE:'sandbox'}});
const held={topic:'Comparing linear transport costs',text:'Two transport services charge different booking fees.',strategy:'comparison',kind:'choose',labels:['45 + 8d','15 + 11d']};
let calls=0;
const teaching=teachingProvider({TEACHING_AI_API_KEY:'fixture-not-a-provider-credential',TEACHING_AI_BASE_URL:'https://fixture.example/v1'},async(_url,request)=>{
 const payload=JSON.parse(JSON.parse(request.body).messages[1].content);
 assert.equal(payload.focus.topic,held.topic);calls++;
 if(calls===1)throw new Error('test-only provider connection failure');
 const answer=mockReply(payload,held);
 return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]}));
});
const server=createServer({ocr,vision:null,teaching,family});server.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({args:['--no-sandbox']});
const evidence=new URL('./evidence/',import.meta.url);
const screenshot=(page,file)=>page.screenshot({path:fileURLToPath(new URL(file,evidence)),fullPage:false});
const slug=x=>Math.round(x);
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const heading=(p,name)=>p.getByRole('heading',{name,exact:true});
const load=[];let failed=false;
try{
 for(let i=0;i<5;i++){
  const c=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});const p=await c.newPage();const t=performance.now();
  await p.goto(base,{waitUntil:'domcontentloaded'});await btn(p,'Choose photos').waitFor();
  const timing=await p.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return {domContentLoadedMs:Math.round(n.domContentLoadedEventEnd-startTime()),resources:performance.getEntriesByType('resource').length};function startTime(){return n.startTime;}});
  load.push({...timing,choosePhotosReadyWallMs:slug(performance.now()-t)});await c.close();
 }
 const c=await browser.newContext({viewport:{width:1050,height:860},acceptDownloads:true});
 const p=await c.newPage();p.setDefaultTimeout(10000);
 const jsErrors=[];p.on('pageerror',e=>jsErrors.push(e.message));
 const email='phase6-parent@example.test',pass='sandbox-fictional-phase6-password';
 await p.goto(`${base}/parents`);await btn(p,'Create parent account').click();await p.getByLabel('Your name').fill('Test parent');await p.getByLabel('Email address').fill(email);await p.getByLabel('Password (at least 12 characters)').fill(pass);
 await p.getByLabel('I am an adult',{exact:false}).check();await p.getByLabel('I agree to use fictional profiles',{exact:false}).check();await btn(p,'Create account').click();await heading(p,'Keep your recovery code').waitFor();await btn(p,'I’ve saved it').click();
 await btn(p,'+ Add child profile').first().click();const modal=p.getByRole('dialog');await modal.getByLabel('Child’s nickname').fill('Practice profile');await modal.getByLabel('I am this child’s parent',{exact:false}).check();await btn(p,'Add child').click();await p.getByLabel('Viewing child').waitFor();
 await btn(p,'Start child learning').click();await btn(p,'Start managed learning').click();await p.waitForURL('**/?family=1');await p.getByText('Learning as Practice profile.',{exact:false}).waitFor();
 await p.route('**/api/analyze',route=>{if(!failed){failed=true;return route.abort('internetdisconnected');}return route.continue();});
 await p.locator('#files').setInputFiles(fileURLToPath(new URL('uploads/03-calculation.jpg',import.meta.url)));
 await btn(p,'Read my photos').click();await p.getByRole('alert').getByText('The connection was interrupted.',{exact:false}).waitFor();assert.equal(await p.getByAltText('Preview of photo 1').count(),1);
 const t=performance.now();await btn(p,'Read my photos').click();const question=p.getByLabel('What would you like to understand about this page?');await question.waitFor();const ocrRetryMs=slug(performance.now()-t);
 await p.getByText('See what Page to Lesson found',{exact:true}).click();await p.getByText('Two transport services charge different booking fees.',{exact:false}).waitFor();await question.scrollIntoViewIfNeeded();await screenshot(p,'01-actual-ocr-clarification.png');
 await question.fill(held.topic);await btn(p,'Review my topic').click();await btn(p,'Yes, that’s right').click();
 await btn(p,'Create lesson plan').click();await p.getByText('The teaching planner couldn’t make a reliable plan this time.',{exact:false}).waitFor();assert.equal(await btn(p,'Play lesson').count(),0);
 const startMock=performance.now();await btn(p,'Create lesson plan').click();await btn(p,'Play lesson').waitFor();const interceptedPlannerUiMs=slug(performance.now()-startMock);
 await btn(p,'Play lesson').click();const player=p.getByRole('dialog',{name:'Lesson player'});await heading(player,held.topic).waitFor();
 await btn(player,'I’ve looked').click();await btn(player,'Next step →').click();
 await player.locator('button[data-key="object-object_1"]').click();await player.locator('button[data-key="object-object_1"]').click();
 for(let i=0;i<4;i++)await btn(player,'◇ Hint').click();await player.getByText('Try another view',{exact:true}).waitFor();await screenshot(p,'02-mocked-plan-real-adaptive-player.png');
 await btn(player,'45 + 8d').click();await btn(player,'Next step →').click();await btn(player,'45 + 8d').click();await btn(player,'Finish lesson →').click();
 await player.getByText('Report saved for your parent.',{exact:true}).waitFor();
 const childDownload=p.waitForEvent('download');await btn(player,'Save learning report').click();
 const childReport=JSON.parse(await readFile(await (await childDownload).path(),'utf8'));assert.ok(learningReport.safeParse(childReport).success);
 assert.equal(childReport.activitiesCompleted.find(a=>a.phase==='practice').evidence,'supported');assert.equal(childReport.activitiesCompleted.find(a=>a.phase==='assess').evidence,'independent');assert.equal(childReport.concepts[0].status,'needs_practice');
 await p.goto(`${base}/parents`);await heading(p,'Sign in to your account').waitFor();await p.getByLabel('Email address').fill(email);await p.getByLabel('Password',{exact:true}).fill(pass);await btn(p,'Sign in').click();
 await btn(p,'Learning history').click();await btn(p,'View report').click();await heading(p,'Concept evidence').waitFor();await screenshot(p,'03-parent-observed-report.png');
 const parentDownload=p.waitForEvent('download');await btn(p,'Download report JSON').click();const parentReport=JSON.parse(await readFile(await (await parentDownload).path(),'utf8'));
 assert.deepEqual(parentReport,childReport);assert.deepEqual(jsErrors,[]);
 const stats={chromium:browser.version(),navigation:load,ocrRetryMs,interceptedPlannerUiMs,plannerCalls:calls,vision:'not configured',planner:'mock; first call failed intentionally and second returned test-only plan',report:{version:childReport.schemaVersion,activities:childReport.activitiesCompleted.map(({phase,evidence,hintsUsed,highestHintLevel})=>({phase,evidence,hintsUsed,highestHintLevel})),conceptStatus:childReport.concepts[0].status,childParentExportEqual:true},notes:'localhost Chromium, automated actions, fictional profile; no real-child data, no AI provider latency, no Android runtime.'};
 await writeFile(new URL('browser-audit.json',evidence),JSON.stringify(stats,null,2)+'\n');console.log(JSON.stringify(stats,null,2));await c.close();
}finally{await browser.close();server.closeAllConnections();await new Promise(done=>server.close(done));family.close();await ocr.close?.();}
