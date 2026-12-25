import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createServer as httpsServer} from 'node:https';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from '../src/server.js';
import {createFamilyService} from '../src/parent/service.js';
import {learningReport} from '../src/teacher/contracts.js';
import {demoPlan} from './player-demo.js';
const {chromium,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const family=createFamilyService({path:':memory:',env:{PAGEPAL_FAMILY_MODE:'sandbox'}}),server=createServer({family,ocr:null,vision:null,teaching:null});
server.listen(0,'127.0.0.1');await once(server,'listening');
const url=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({args:['--no-sandbox','--no-proxy-server','--host-resolver-rules=MAP *.test 127.0.0.1']});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const head=(p,name)=>p.getByRole('heading',{name,exact:true});
const dialog=p=>p.getByRole('dialog');
const pass='fictional-browser-password';
async function fixture(label,options,run){
 const c=await browser.newContext({acceptDownloads:true,...options});
 try{const p=await c.newPage();p.setDefaultTimeout(8000);const errors=[];p.on('pageerror',e=>errors.push(e.message));await run(p,c);assert.deepEqual(errors,[]);console.log(`PASS ${label}`);}finally{await c.close();}
}
async function register(p,email){
 await p.goto(`${url}/parents`);await btn(p,'Create parent account').click();await p.getByLabel('Your name').fill('Test Parent');await p.getByLabel('Email address').fill(email);await p.getByLabel('Password (at least 12 characters)').fill(pass);
 await p.getByLabel('I am an adult',{exact:false}).check();await p.getByLabel('I agree to use fictional profiles',{exact:false}).check();
 await btn(p,'Create account').click();await head(p,'Keep your recovery code').waitFor();const code=await dialog(p).locator('code').textContent();await btn(p,'I’ve saved it').click();await head(p,'Hi, Test Parent.').waitFor();return code;
}
async function addChild(p,nickname){
 await btn(p,'+ Add child profile').first().click();await dialog(p).getByLabel('Child’s nickname').fill(nickname);await dialog(p).getByLabel('Age range (optional)').selectOption('8-10');
 await dialog(p).getByLabel('I am this child’s parent',{exact:false}).check();await btn(p,'Add child').click();await p.getByLabel('Viewing child').locator('option').filter({hasText:nickname}).waitFor({state:'attached'});
}
async function login(p,email,password=pass){
 await head(p,'Sign in to your account').waitFor();await p.getByLabel('Email address').fill(email);await p.getByLabel('Password',{exact:true}).fill(password);await btn(p,'Sign in').click();await head(p,'Hi, Test Parent.').waitFor();
}
const noOverflow=async p=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
try{
 await fixture('Embedded preview links to a first-party tab; existing account signs in and opens controls',{},async(p,c)=>{
  const email='preview-return@example.test';await register(p,email);await addChild(p,'Willow');
  await btn(p,'Sign out').click();await head(p,'Sign in to your account').waitFor();
  await p.route(`${url}/test-embed`,r=>r.fulfill({contentType:'text/html',body:`<!doctype html><iframe title="Preview" src="${url}/parents"></iframe>`}));
  await p.goto(`${url}/test-embed`);const frame=p.frameLocator('iframe');
  await frame.getByRole('heading',{name:'Open the parent area in your browser'}).waitFor();
  assert.equal(await frame.getByRole('button',{name:'Sign in',exact:true}).count(),0);
  const opened=c.waitForEvent('page');await frame.getByRole('link',{name:'Open Parents in a new tab'}).click();const standalone=await opened;
  await login(standalone,email);await btn(standalone,'Usage controls').click();await head(standalone,'Learning limits').waitFor();
 });
 await fixture('If browser cookies do not persist, a valid sign-in reports the problem instead of silently resetting',{},async(p,c)=>{
  const email='preview-cookie@example.test';await register(p,email);await btn(p,'Sign out').click();await head(p,'Sign in to your account').waitFor();
  await p.route('**/api/parent/me',r=>r.fulfill({json:{profile:null,mode:'sandbox'}}));
  await p.getByLabel('Email address').fill(email);await p.getByLabel('Password',{exact:true}).fill(pass);await btn(p,'Sign in').click();
  await p.getByRole('alert').getByText('did not keep the session cookie',{exact:false}).waitFor();
 });
 const tlsDir=await mkdtemp(join(tmpdir(),'pagepal-preview-tls-'));
 let tls;
 try{
  execFileSync('openssl',['req','-x509','-nodes','-newkey','rsa:2048','-keyout',join(tlsDir,'key.pem'),'-out',join(tlsDir,'cert.pem'),'-subj','/CN=pagepal-preview.test','-days','1'],{stdio:'ignore'});
  const app=createServer({family,ocr:null,vision:null,teaching:null,familyEnv:{PAGEPAL_EMBEDDED_COOKIES:'1',PAGEPAL_PREVIEW_MEMORY_SESSION:'1',PAGEPAL_PREVIEW_CHILD_SESSION:'1'}});
  const listener=app.listeners('request')[0];let preview='',blockedPreview='';
  tls=httpsServer({cert:await readFile(join(tlsDir,'cert.pem')),key:await readFile(join(tlsDir,'key.pem'))},(req,res)=>{
   if(!req.url.startsWith('/workspace-preview')){
    if(req.headers.host.startsWith('blocked-preview.test:')){const write=res.writeHead;res.writeHead=function(...args){this.removeHeader('Set-Cookie');return write.apply(this,args);};}
    return listener(req,res);
   }
   const kid=req.url.endsWith('?blocked=child');const location=kid||req.url.endsWith('?blocked=1')?blockedPreview:preview;
   res.setHeader('Content-Type','text/html');res.end(`<!doctype html><iframe title="Preview" src="${location}${kid?'/join':'/parents/preview-login'}" width="900" height="800"></iframe>`);
  });
  tls.listen(0,'127.0.0.1');await once(tls,'listening');const port=tls.address().port;preview=`https://pagepal-preview.test:${port}`;blockedPreview=`https://blocked-preview.test:${port}`;
  await fixture('Cross-site HTTPS sandbox: partitioned cookie enables signup, sign-in and Usage controls inside the frame',{ignoreHTTPSErrors:true},async(p,c)=>{
   await p.goto(`https://arena-preview.test:${port}/workspace-preview`);const frame=p.frameLocator('iframe');const email='inside-preview@example.test';await frame.getByText('Preview login updated',{exact:true}).waitFor();
   await btn(frame,'Create parent account').click();await frame.getByLabel('Your name').fill('Test Parent');await frame.getByLabel('Email address').fill(email);await frame.getByLabel('Password (at least 12 characters)').fill(pass);
   await frame.getByLabel('I am an adult',{exact:false}).check();await frame.getByLabel('I agree to use fictional profiles',{exact:false}).check();await btn(frame,'Create account').click();
   await head(frame,'Keep your recovery code').waitFor();await btn(frame,'I’ve saved it').click();await head(frame,'Hi, Test Parent.').waitFor();await addChild(frame,'Peach');
   await btn(frame,'Sign out').click();await login(frame,email);const jar=await c.cookies();const cookie=jar.find(x=>x.name==='pagepal_guardian');assert.equal(cookie.secure,true);assert.equal(cookie.sameSite,'None');assert.ok(cookie.partitionKey?.includes('arena-preview.test'));
   await btn(frame,'Usage controls').click();await frame.getByLabel('Lessons per day').fill('1');await btn(frame,'Save limits').click();await head(frame,'0 of 1 lessons used').waitFor();
   const top=await c.newPage();await top.goto(`${preview}/parents`);await head(top,'Sign in to your account').waitFor();await top.close();
  });
  await fixture('Blocked cookies in HTTPS preview: sign in, save Usage controls, then reload and sign in again', {ignoreHTTPSErrors:true},async(p,c)=>{
   const outer=`https://arena-preview.test:${port}/workspace-preview?blocked=1`;
   await p.goto(outer);const frame=p.frameLocator('iframe');const email='blocked-iframe@example.test';
   await btn(frame,'Create parent account').click();await frame.getByLabel('Your name').fill('Test Parent');await frame.getByLabel('Email address').fill(email);await frame.getByLabel('Password (at least 12 characters)').fill(pass);
   await frame.getByLabel('I am an adult',{exact:false}).check();await frame.getByLabel('I agree to use fictional profiles',{exact:false}).check();await btn(frame,'Create account').click();
   await head(frame,'Keep your recovery code').waitFor();await btn(frame,'I’ve saved it').click();await head(frame,'Hi, Test Parent.').waitFor();
   await frame.getByText('Temporary parent session · sign in again after a reload',{exact:true}).waitFor();assert.equal((await c.cookies()).length,0);
   const inner=p.frames().find(f=>f.url().startsWith(blockedPreview));assert.deepEqual(await inner.evaluate(()=>[...Object.keys(localStorage),...Object.keys(sessionStorage)]),[]);
   await addChild(frame,'Ash');await btn(frame,'Usage controls').click();await frame.getByLabel('Lessons per day').fill('1');await btn(frame,'Save limits').click();await head(frame,'0 of 1 lessons used').waitFor();
   await btn(frame,'Start child learning').click();await head(frame,'Child mode needs cookies').waitFor();await btn(frame,'Close dialog').click();
   await p.reload();await login(frame,email);await btn(frame,'Usage controls').click();await head(frame,'0 of 1 lessons used').waitFor();
   await btn(frame,'Sign out').click();await head(frame,'Sign in to your account').waitFor();
  });
  await fixture('Blocked child cookies: ID, parent pairing, managed navigation and lesson start work in one preview tab',{ignoreHTTPSErrors:true},async(p,c)=>{
   const parentBrowser=await browser.newContext({ignoreHTTPSErrors:true});
   try{
    await p.goto(`https://arena-preview.test:${port}/workspace-preview?blocked=child`);const kid=p.frameLocator('iframe');
    await btn(kid,'Create my Child ID').click();await kid.getByText('Pairing code:',{exact:false}).waitFor();
    const id=(await kid.locator('code').first().textContent()).slice('Child ID: '.length),code=(await kid.locator('code').last().textContent()).slice('Pairing code: '.length);
    const parent=await parentBrowser.newPage();
    // Register on this HTTPS backend, not the HTTP fixture origin used by the other tests.
    await parent.goto(`${preview}/parents`);await btn(parent,'Create parent account').click();await parent.getByLabel('Your name').fill('Test Parent');await parent.getByLabel('Email address').fill('child-tab-owner@example.test');await parent.getByLabel('Password (at least 12 characters)').fill(pass);
    await parent.getByLabel('I am an adult',{exact:false}).check();await parent.getByLabel('I agree to use fictional profiles',{exact:false}).check();await btn(parent,'Create account').click();await head(parent,'Keep your recovery code').waitFor();await btn(parent,'I’ve saved it').click();
    await btn(parent,'Connect a child').first().click();await dialog(parent).getByLabel('Child ID').fill(id);await dialog(parent).getByLabel('Pairing code').fill(code);await dialog(parent).getByLabel('Fictional nickname').fill('Cloud');await dialog(parent).getByLabel('I am the parent or guardian',{exact:false}).check();await btn(parent,'Link child').click();await parent.getByText(id,{exact:true}).waitFor();
    await btn(kid,'Check if my parent connected').click();await head(kid,'You’re linked!').waitFor();await btn(kid,'Continue to learning').click();await kid.getByText('Learning as Cloud.',{exact:false}).waitFor();assert.equal((await c.cookies()).length,0);
    await kid.getByRole('link',{name:'Lesson player'}).click();await kid.locator('#managed-info').getByText('Learning as Cloud.',{exact:false}).waitFor();await kid.locator('#plan-file').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(demoPlan))});await head(kid,'The Shape Studio').waitFor();
    await btn(parent,'Overview').click();await parent.getByText('The Shape Studio',{exact:true}).waitFor();
    await btn(parent,'Child profiles').click();await btn(parent,'Unlink device').click();await btn(parent,'Confirm unlink').click();
    await head(kid,'Let’s pause here').waitFor({timeout:15000});
   }finally{await parentBrowser.close();}
  });
 }finally{if(tls)await new Promise(done=>tls.close(done));await rm(tlsDir,{force:true,recursive:true});}
 await fixture('Two separate browsers: create Child ID, pair as parent, open managed mode, and unlink', {viewport:{width:393,height:780},hasTouch:true},async(p)=>{
  const childBrowser=await browser.newContext({viewport:{width:393,height:780},hasTouch:true});
  try{
   const child=await childBrowser.newPage();await child.goto(`${url}/`);await child.getByRole('link',{name:'Child ID · Connect this device'}).click();
   await btn(child,'Create my Child ID').click();await child.getByText('Child ID: PP-',{exact:false}).waitFor();
   const id=(await child.locator('code').first().textContent()).slice('Child ID: '.length);
   const code=(await child.locator('code').last().textContent()).slice('Pairing code: '.length);
   await register(p,'child-id-owner@example.test');await btn(p,'Connect a child').first().click();
   await dialog(p).getByLabel('Child ID').fill(id);await dialog(p).getByLabel('Pairing code').fill(code);await dialog(p).getByLabel('Fictional nickname').fill('Mango');await dialog(p).getByLabel('I am the parent or guardian',{exact:false}).check();await btn(p,'Link child').click();
   await p.getByText(id,{exact:true}).waitFor();await p.getByText('Child device linked',{exact:true}).waitFor();
   await btn(child,'Check if my parent connected').click();await head(child,'You’re linked!').waitFor();await btn(child,'Continue to learning').click();await child.getByText('Learning as Mango.',{exact:false}).waitFor();
   await btn(p,'Unlink device').click();await btn(p,'Confirm unlink').click();await p.getByText('No child device linked',{exact:true}).waitFor();
   await child.goto(`${url}/join`);await btn(child,'Create my Child ID').waitFor();assert.equal(await btn(child,'Continue to learning').count(),0);
   await btn(child,'Create my Child ID').click();await child.getByText('Pairing code:',{exact:false}).waitFor();
   const freshId=(await child.locator('code').first().textContent()).slice('Child ID: '.length),freshCode=(await child.locator('code').last().textContent()).slice('Pairing code: '.length);
   await btn(p,'Reconnect device').click();await dialog(p).getByLabel('Child ID').fill(freshId);await dialog(p).getByLabel('Pairing code').fill(freshCode);await dialog(p).getByRole('button',{name:'Reconnect device',exact:true}).click();
   await p.getByText('Child device linked',{exact:true}).waitFor();await btn(child,'Check if my parent connected').click();await child.getByText(`Child ID: ${id}`,{exact:true}).waitFor();
  }finally{await childBrowser.close();}
 });
 await fixture('Android phone: registration, multi-profile switch, managed Phase 4 evidence, history and exact JSON export',{...devices['Pixel 5'],viewport:{width:393,height:780}},async(p,c)=>{
  const email='mobile@example.test';await register(p,email);await head(p,'Add a child to get started').waitFor();await noOverflow(p);await addChild(p,'Nova');await head(p,'No lessons yet').waitFor();
  await btn(p,'Child profiles').click();await addChild(p,'River');const selector=p.getByLabel('Viewing child');await selector.selectOption({label:'Nova'});await btn(p,'Overview').click();await head(p,'No lessons yet').waitFor();
  await btn(p,'Start child learning').click();await btn(p,'Start managed learning').click();await p.waitForURL('**/?family=1');await p.getByText('Learning as Nova.',{exact:false}).waitFor();
  await p.goto(`${url}/parents`);await head(p,'Sign in to your account').waitFor();
  await p.goto(`${url}/play?demo=1`);await p.getByText('The sample is not recorded',{exact:false}).waitFor();
  const plan={...demoPlan,subject:'Geometry'};await p.locator('#plan-file').setInputFiles({name:'test-plan.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(plan))});
  await head(p,'The Shape Studio').waitFor();assert.equal(await p.getByText('Save progress on this device',{exact:false}).count(),0);
  const click=label=>btn(p,label).click(),next=()=>click('Next step →');
  await click('Purple triangle');await click('Triangle dock');await next();
  for(let i=0;i<4;i++)await click('◇ Hint');await p.getByText('Try another view',{exact:true}).waitFor();
  await click('Show all choices');await click('Blue circle');await click('Blue');await click('Gold rectangle');await click('Gold');await next();
  for(const label of ['Small','Medium','Large'])await click(label);await click('Check my answer');await next();
  for(let i=0;i<2;i++){await click('↷ Rotate right');await click('＋ Make larger');}await click('Check my answer');await next();
  await click('Bring together');await click('Check my answer');await next();
  await click('Right setting');await click('Finish exploring');await next();await click('Circle');await click('Finish lesson →');
  await p.getByText('Report saved for your parent.',{exact:true}).waitFor();
  const pending=p.waitForEvent('download');await click('Save learning report');const actual=JSON.parse(await readFile(await (await pending).path(),'utf8'));assert.ok(learningReport.safeParse(actual).success);
  assert.equal(actual.activitiesCompleted.length,7);assert.equal(actual.activitiesCompleted.find(a=>a.activityId==='pairs').highestHintLevel,4);
  await p.goto(`${url}/parents`);await login(p,email);await p.getByLabel('Viewing child').selectOption({label:'Nova'});await click('Learning history');await p.getByText('Geometry ·',{exact:false}).waitFor();await noOverflow(p);
  await click('View report');await head(p,'Concept evidence').waitFor();await p.getByText('Alternate view offered',{exact:false}).waitFor();
  const exported=p.waitForEvent('download');await click('Download report JSON');const exportFile=await exported;assert.equal(exportFile.suggestedFilename(),'pagepal-learning-report.json');assert.deepEqual(JSON.parse(await readFile(await exportFile.path(),'utf8')),actual);
  await click('Close dialog');await p.getByLabel('Viewing child').selectOption({label:'River'});await head(p,'No matching lessons').waitFor();
  await click('Import report');await dialog(p).getByLabel('Lesson title').fill('Revisited shapes');await dialog(p).getByLabel('Subject (optional)').fill('Geometry');
  await dialog(p).getByLabel('Learning report JSON').setInputFiles({name:'pagepal-learning-report.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(actual))});
  await dialog(p).getByRole('button',{name:'Import report',exact:true}).click();await p.getByText('Revisited shapes',{exact:true}).waitFor();assert.ok(await p.getByText('Parent import',{exact:false}).count());
  await click('Sign out');await head(p,'Sign in to your account').waitFor();assert.equal((await c.cookies()).some(x=>x.name==='pagepal_guardian'),false);
 });
 await fixture('Revoked access: a parent can pause an open managed player; a lost cookie does not silently start anonymous play',{viewport:{width:390,height:844},hasTouch:true},async(p,c)=>{
  const email='gate@example.test';await register(p,email);await addChild(p,'Pine');
  await btn(p,'Start child learning').click();await btn(p,'Start managed learning').click();await p.waitForURL('**/?family=1');
  await p.goto(`${url}/play`);const file={name:'test-plan.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(demoPlan))};
  await p.locator('#plan-file').setInputFiles(file);await head(p,'The Shape Studio').waitFor();
  const other=await browser.newContext();try{
   const parent=await other.newPage();await parent.goto(`${url}/parents`);await login(parent,email);
   await btn(parent,'Usage controls').click();await parent.getByLabel('Pause managed learning for this child').check();await btn(parent,'Save limits').click();
   await parent.getByLabel('Pause managed learning for this child').waitFor();
   await head(p,'Let’s pause here').waitFor({timeout:15000});await p.getByText('Learning is paused.',{exact:false}).waitFor();
   assert.equal(await btn(p,'Triangle dock').isVisible(),false);
  }finally{await other.close();}
  await c.clearCookies();await p.reload();await p.locator('#plan-file').setInputFiles(file);
  await p.locator('#pp-alert').getByText('Ask your parent to open managed learning.',{exact:false}).waitFor();
  assert.equal(await head(p,'The Shape Studio').count(),0);
 });
 await fixture('Android tablet and 320px: controls, billing, consent withdrawal, recovery and account deletion',{viewport:{width:800,height:1080},hasTouch:true},async p=>{
  const email='tablet@example.test';const code=await register(p,email);await addChild(p,'Fern');
  await btn(p,'Usage controls').click();await p.getByLabel('Lessons per day').fill('1');await p.getByLabel('Minutes per session').fill('5');await p.getByLabel('Pause managed learning for this child').check();await btn(p,'Save limits').click();await head(p,'0 of 1 lessons used').waitFor();await noOverflow(p);
  await btn(p,'Start child learning').click();await btn(p,'Start managed learning').click();await dialog(p).getByRole('alert').getByText('Learning is paused.',{exact:false}).waitFor();await btn(p,'Close dialog').click();
  await btn(p,'Subscription').click();await btn(p,'Simulate plus').click();await btn(p,'Simulate decline').click();await head(p,'Simulated payment declined').waitFor();await btn(p,'Close dialog').click();
  await btn(p,'Simulate plus').click();await btn(p,'Simulate approval').click();await head(p,'PLUS · Current plan').waitFor();await btn(p,'Cancel at term end').click();await btn(p,'Confirm cancellation').click();await head(p,'PLUS · Ends at term end').waitFor();
  await p.setViewportSize({width:320,height:640});await noOverflow(p);await btn(p,'Privacy & account').click();await btn(p,'Withdraw consent and erase reports').click();await btn(p,'Withdraw and erase').click();await p.getByText('Fern · Consent withdrawn',{exact:true}).waitFor();await noOverflow(p);
  await btn(p,'Sign out').click();await btn(p,'Forgot password?').click();await p.getByLabel('Email address').fill(email);await p.getByLabel('One-time recovery code').fill(code);const next='next-fictional-password';await p.getByLabel('New password (at least 12 characters)').fill(next);await btn(p,'Reset password').click();await head(p,'Keep your recovery code').waitFor();assert.notEqual(await dialog(p).locator('code').textContent(),code);await btn(p,'I’ve saved it').click();
  await btn(p,'Privacy & account').click();await btn(p,'Delete account').click();await p.getByLabel('Confirm your password').fill(next);await btn(p,'Permanently delete account').click();await head(p,'Sign in to your account').waitFor();
 });
}finally{await browser.close();await new Promise(done=>server.close(done));family.close();}
