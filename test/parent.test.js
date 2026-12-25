import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdtempSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Database from 'better-sqlite3';
import {createServer} from '../src/server.js';
import {createFamilyService} from '../src/parent/service.js';
import {sandboxProvider} from '../src/parent/billing.js';
import {teacherModel} from '../public/teacher/model.js';
import {makeActivity} from '../public/player/core.js';
import {observations} from '../public/teacher/observe.js';
import {demoPlan} from './player-demo.js';
const password='sandbox-test-password';
const H=3600000,D=24*H;
const start=n=>({playerKey:`session_${n.toString(16).padStart(32,'0')}`,fingerprint:`lesson_${'3'.repeat(64)}`,title:'Shape activity',subject:'Geometry',topic:'Shape controls'});
function realReport(x){
 const model=teacherModel(demoPlan,{sessionId:x.playerKey,lessonId:x.fingerprint});
 const exercise={dock:[{type:'drop',id:'triangle',target:'dock'}],pairs:[...Array(4).fill({type:'hint'}),{type:'drop',id:'blue',target:'bluename'},{type:'drop',id:'gold',target:'goldname'}],challenge:[{type:'select',id:'circle'}]};
 for(const [id,actions] of Object.entries(exercise)){
  const a=makeActivity(demoPlan.lesson.steps.find(s=>s.id===id),demoPlan.enhancements.find(s=>s.step===id));
  for(const act of actions){const b=a.snapshot();a.dispatch(act);model.capture(id,observations(a,act,b,a.snapshot()));}
 }
 return model.report();
}
async function setup(t,{env={},payment,familyEnv}={}){
 const base=mkdtempSync(join(tmpdir(),'pagepal-family-')),path=join(base,'parents.db');
 let now=Date.parse('2026-12-23T18:25:00Z');
 const service=createFamilyService({path,env:{PAGEPAL_FAMILY_MODE:'sandbox',...env},clock:()=>now,payment});
 const server=createServer({family:service,ocr:null,vision:null,teaching:null,familyEnv});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 t.after(async()=>{await new Promise(done=>server.close(done));service?.close();rmSync(base,{recursive:true,force:true});});
 const url=`http://127.0.0.1:${server.address().port}`;
 const browser=()=>{
  const cookies=new Map();
  return {cookies,async request(path,status,data,method=data===undefined?'GET':'POST',options={}){
   const cookie=[...cookies].map(([k,v])=>`${k}=${v}`).join('; ');
   const response=await fetch(`${url}/api/${path}`,{method,headers:{...(data!==undefined?{'content-type':'application/json','x-pagepal-intent':'1',origin:url}:{}),...(cookie?{cookie}:{}),...options.headers},body:data===undefined?undefined:JSON.stringify(data)});
   const payload=await response.json();assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(payload)}`);
   for(const line of response.headers.getSetCookie()){
    assert.match(line,familyEnv?.PAGEPAL_EMBEDDED_COOKIES==='1'?/HttpOnly; SameSite=None; Secure; Partitioned; Path=\//:/HttpOnly; SameSite=Strict; Path=\//);
    const [key,value]=line.split(';')[0].split('=');if(value)cookies.set(key,value);else cookies.delete(key);
   }
   assert.ok(!('token' in payload));return payload;
  }};
 };
 return{service,browser,path,move:ms=>{now+=ms;},look(fn){const db=new Database(path,{readonly:true});try{return fn(db);}finally{db.close();}}};
}
const reg=(cl,email='parent@example.test')=>cl.request('parent/register',201,{name:'Practice Parent',email,password,adult:true,accept:true});
const login=(cl,email='parent@example.test',pass=password,status=200)=>cl.request('parent/login',status,{email,password:pass});
const add=(cl,nickname='Cloud')=>cl.request('parent/children',201,{nickname,consent:true});
const forChild=(id,a)=>`parent/children/${id}${a?`/${a}`:''}`;
const sw=(cl,id)=>cl.request(forChild(id,'switch'),200,{});

test('Phase 5 auth: validation, CSRF, rotated login/logout, single-use recovery and expiry',async t=>{
 const f=await setup(t);const a=f.browser(),b=f.browser();
 const register={name:'Test',email:'parent@example.test',password,adult:true,accept:true};
 await a.request('parent/register',403,register,'POST',{headers:{origin:'https://elsewhere.test'}});
 await a.request('parent/register',403,register,'POST',{headers:{'x-pagepal-intent':'0'}});
 await a.request('parent/register',400,{...register,adult:false});
 assert.equal((await a.request('parent/me',200)).profile,null);
 const {recoveryCode}=await reg(a);assert.match(recoveryCode,/^[a-f0-9]{32}$/);
 assert.equal(statSync(f.path).mode&0o777,0o600);
 f.look(db=>{const row=db.prepare('SELECT password,recovery FROM parents').get();assert.match(row.password,/^scrypt-v1:/);assert.notEqual(row.recovery,recoveryCode);assert.notEqual(db.prepare('SELECT token FROM parent_sessions').get().token,a.cookies.get('pagepal_guardian'));});
 const copy=a.cookies.get('pagepal_guardian');await login(a);assert.notEqual(a.cookies.get('pagepal_guardian'),copy);
 b.cookies.set('pagepal_guardian',copy);await b.request('parent/children',401);await login(b);const child=await add(b);await sw(b,child.id);
 assert.equal((await b.request('parent/me',200)).profile,null);
 const next='changed-sandbox-password';const c=f.browser();
 const recovered=await c.request('parent/recover',200,{email:register.email,code:recoveryCode,password:next});assert.notEqual(recovered.recoveryCode,recoveryCode);
 await b.request('child/context',403);await a.request('parent/children',401);
 await c.request('parent/recover',401,{email:register.email,code:recoveryCode,password:next});await login(a,register.email,password,401);
 await c.request('parent/logout',200,{});await c.request('parent/children',401);await login(c,register.email,next);
 f.move(12*H);await c.request('parent/children',401);
 await login(c,register.email,next);await login(b,register.email,next);await sw(b,child.id);await login(a,register.email,next);
 await c.request('parent/sessions/revoke',200,{});await a.request('parent/children',401);await b.request('child/context',403);
});

test('Phase 5 reports: owner and sibling isolation, empty states, observed evidence, idempotence, filters and unchanged export payload',async t=>{
 const f=await setup(t);const parent=f.browser(),kid=f.browser(),other=f.browser();await reg(parent);await reg(other,'other@example.test');
 const a=await add(parent),b=await add(parent,'Comet');assert.equal((await parent.request('parent/children',200)).children.length,2);
 assert.deepEqual((await parent.request(forChild(a.id,'dashboard'),200)).totals,{started:0,completed:0,imported:0});
 assert.deepEqual((await parent.request(forChild(b.id,'history'),200)).items,[]);
 await other.request(forChild(a.id,'dashboard'),404);await other.request(forChild(a.id,'controls'),404,{dailyLimit:2,sessionMinutes:15,paused:false},'PATCH');
 await login(kid);await sw(kid,a.id);await kid.request('parent/children',401);
 const request=start(1),r=realReport(request);assert.equal(r.activitiesCompleted.find(a=>a.activityId==='pairs').highestHintLevel,4);
 const first=await kid.request('child/start',200,request);assert.deepEqual(await kid.request('child/start',200,request),first);
 await kid.request('child/complete',409,{...r,lessonId:null});await kid.request('child/complete',400,{...r,extra:'discard'});
 const saved=await kid.request('child/complete',200,r);assert.equal(saved.id,first.id);await kid.request('child/complete',200,r);
 const detail=await parent.request(forChild(a.id,`history/${saved.id}`),200);assert.deepEqual(detail.report,r);assert.equal(detail.topic,'Shape controls');
 await other.request(forChild(a.id,`history/${saved.id}`),404);await parent.request(forChild(b.id,`history/${saved.id}`),404);
 const imported=await parent.request(forChild(b.id,'import'),200,{title:'Second lesson',subject:'Geometry',topic:'Extra example',report:r});assert.equal(imported.source,'imported');assert.deepEqual(imported.report,r);
 assert.equal((await parent.request(forChild(b.id,'dashboard'),200)).totals.imported,1);
 assert.equal((await parent.request(forChild(a.id,'history?status=completed&sort=old&q=controls&from=2026-12-23&to=2026-12-23'),200)).items.length,1);
 assert.equal((await parent.request(forChild(a.id,'history?from=2026-12-24'),200)).items.length,0);
 assert.equal((await parent.request(forChild(a.id,'history?status=unfinished'),200)).items.length,0);
 const progress=await parent.request(forChild(a.id,'dashboard'),200);assert.deepEqual(progress.totals,{started:1,completed:1,imported:0});assert.equal(progress.concepts[0].assisted,1);assert.ok(progress.next.name);
 await parent.request(forChild(b.id),200,{nickname:'Edited',language:'hi'},'PATCH');
 await parent.request(forChild(b.id),200,{},'DELETE');await parent.request(forChild(b.id,`history/${imported.id}`),404);
});

test('Phase 5 managed limits: cap, India rollover, server expiry, pause, uploads and withdrawal',async t=>{
 const f=await setup(t);const parent=f.browser(),kid=f.browser(),anon=f.browser();await reg(parent);
 const c=await add(parent);await parent.request('parent/settings',200,{name:'Practice',retention:90,notifications:{lesson:false,limit:true,plan:false}},'PATCH');
 await parent.request(forChild(c.id,'controls'),200,{dailyLimit:1,sessionMinutes:5,paused:false},'PATCH');await login(kid);await sw(kid,c.id);
 assert.equal((await kid.request('child/context',200)).controls.limit,1);
 await kid.request('child/start',200,start(1));await kid.request('child/start',429,start(2));await kid.request('child/start',429,start(3));
 assert.equal((await parent.request('parent/notices',200)).items.length,1);
 f.move(5*60000);await kid.request('child/check',403,{playerKey:start(1).playerKey});await kid.request('child/complete',403,realReport(start(1)));
 await kid.request('child/start',200,start(2));
 await parent.request(forChild(c.id,'controls'),200,{dailyLimit:1,sessionMinutes:5,paused:true},'PATCH');
 await kid.request('child/check',403,{playerKey:start(2).playerKey});await kid.request('analyze',403,{});
 await anon.request('analyze',401,{},'POST',{headers:{'x-pagepal-managed':'1'}});await anon.request('analyze',415,{});
 await parent.request(forChild(c.id,'consent'),200,{share:false});await kid.request('child/context',403);
 assert.deepEqual((await parent.request(forChild(c.id,'history'),200)).items,[]);
 await parent.request(forChild(c.id,'import'),403,{title:'Test',report:realReport(start(3))});
 assert.equal((await parent.request(forChild(c.id,'dashboard'),200)).child.consent.method,'sandbox_parent_attestation');
});

test('Phase 5 sandbox plans: owner-bound checkout, verified receipt, fail, switch, cancel and expiry; account and retention purge',async t=>{
 const pay=sandboxProvider();const f=await setup(t,{payment:pay,env:{PAGEPAL_PLAN_LIMITS_JSON:'{"free":{"children":1},"plus":{"daily":7},"premium":{"daily":12}}'}});
 const a=f.browser(),b=f.browser();await reg(a);await reg(b,'other@example.test');
 const child=await add(a);await a.request('parent/children',409,{nickname:'Too many',consent:true});
 const checkout=tier=>a.request('parent/billing/checkout',200,{plan:tier});
 const settle=(order,outcome,status=200,cl=a)=>cl.request('parent/billing/simulate',status,{orderId:order.orderId,outcome});
 const failed=await checkout('plus');await settle(failed,'paid',404,b);
 assert.throws(()=>f.service.applyReceipt({payload:{orderId:failed.orderId},signature:'0'.repeat(64)}),e=>e.code==='invalid_receipt');
 assert.equal((await settle(failed,'failed')).subscription.id,'free');await settle(failed,'paid',409);
 const upgraded=await checkout('premium');assert.equal((await settle(upgraded,'paid')).subscription.id,'premium');await settle(upgraded,'paid');
 const switched=await checkout('plus');assert.equal((await settle(switched,'paid')).subscription.daily,7);const ending=await a.request('parent/billing/cancel',200,{});assert.equal(ending.subscription.status,'ending');
 const second=await add(a,'Extra');assert.ok(second.id);
 await a.request('parent/settings',200,{name:'Parent',retention:30,notifications:{lesson:false,limit:false,plan:false}},'PATCH');
 await a.request(forChild(child.id,'import'),200,{title:'Old report',report:realReport(start(4))});
 f.move(31*D);await login(a);
 assert.equal((await a.request('parent/billing',200)).subscription.status,'expired');assert.equal((await a.request('parent/children',200)).children.length,2);
 await a.request('parent/children',409,{nickname:'Blocked',consent:true});assert.equal((await a.request(forChild(child.id,'history'),200)).items.length,0);
 await a.request('parent/account',403,{password:'wrong-password'},'DELETE');await a.request('parent/account',200,{password},'DELETE');await a.request('parent/children',401);
 f.look(db=>{for(const table of ['children','consents','lessons','orders','notices'])assert.equal(db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n,0);});
 await login(b,'other@example.test');assert.ok((await b.request('parent/me',200)).profile);
});

test('Phase 5 non-sandbox configuration disables family routes without disabling Phase 1–4',async t=>{
 const f=await setup(t,{env:{PAGEPAL_FAMILY_MODE:'disabled'}}),a=f.browser();
 await a.request('parent/me',503);assert.deepEqual(await a.request('child/context',200),{managed:false});
 assert.equal((await a.request('capabilities',200)).teaching,false);
});


test('Preview tab credential is opt-in, expiring, parent-only and revoked by logout',async t=>{
 const f=await setup(t,{familyEnv:{PAGEPAL_EMBEDDED_COOKIES:'1',PAGEPAL_PREVIEW_MEMORY_SESSION:'1',PAGEPAL_SECURE_COOKIES:'1'}});
 const owner=f.browser(),tab=f.browser(),guest=f.browser();
 await reg(owner);const c=await add(owner);
 const data={email:'parent@example.test',password};
 assert.equal((await tab.request('parent/login',200,data)).tabSession,undefined);
 const proof={'x-pagepal-preview-fallback':'1'};
 await tab.request('parent/login',403,data,'POST',{headers:{...proof,'sec-fetch-site':'cross-site'}});
 const {tabSession}=await tab.request('parent/login',200,data,'POST',{headers:proof});assert.match(tabSession,/^[a-f0-9]{64}$/);
 const use={headers:{'x-pagepal-tab-session':tabSession}};
 await guest.request('parent/children',401);
 await guest.request(forChild(c.id,'controls'),200,{dailyLimit:1,sessionMinutes:5,paused:false},'PATCH',use);
 await guest.request(forChild(c.id,'switch'),409,{},'POST',use);
 f.move(H);await guest.request('parent/children',401,undefined,'GET',use);
 const next=await tab.request('parent/login',200,data,'POST',{headers:proof});const credentials={headers:{'x-pagepal-tab-session':next.tabSession}};
 await guest.request('parent/logout',200,{},'POST',credentials);await guest.request('parent/children',401,undefined,'GET',credentials);
});

test('Child-generated ID: two devices, one-time proof, profile ownership, consent, guarded learning and unlink',async t=>{
 const f=await setup(t),device=f.browser(),parent=f.browser(),other=f.browser(),anonymous=f.browser();
 await reg(parent);await reg(other,'second-owner@example.test');
 assert.deepEqual(await device.request('child/pair/status',200),{state:'none'});
 const first=await device.request('child/pair/generate',201,{});assert.match(first.childId,/^PP-[A-F0-9]{12}$/);assert.match(first.code,/^[A-F0-9]{12}$/);
 const second=await device.request('child/pair/generate',201,{});assert.equal(second.childId,first.childId);assert.notEqual(second.code,first.code);
 const input={childId:second.childId,code:second.code,nickname:'Comet',consent:true};
 await anonymous.request('parent/children/connect',401,input);
 await parent.request('parent/children/connect',400,{...input,consent:false});
 await parent.request('parent/children/connect',404,{...input,code:first.code});
 await device.request('child/pair/activate',403,{});
 const profile=await parent.request('parent/children/connect',201,input);assert.equal(profile.childId,second.childId);assert.equal(profile.deviceLinked,true);
 assert.equal((await device.request('child/pair/status',200)).state,'linked');await other.request('parent/children/connect',404,input);
 await other.request(forChild(profile.id,'dashboard'),404);await other.request(forChild(profile.id,'unlink-device'),404,{});
 await device.request('child/pair/activate',200,{});assert.equal((await device.request('child/context',200)).profile.nickname,'Comet');
 await device.request('parent/children',401);await device.request('child/start',200,start(11));
 await parent.request(forChild(profile.id,'controls'),200,{dailyLimit:1,sessionMinutes:5,paused:true},'PATCH');
 await device.request('child/check',403,{playerKey:start(11).playerKey});await device.request('child/pair/activate',403,{});
 await parent.request(forChild(profile.id,'controls'),200,{dailyLimit:1,sessionMinutes:5,paused:false},'PATCH');
 assert.equal((await parent.request(forChild(profile.id,'unlink-device'),200,{})).deviceLinked,false);
 await device.request('child/context',403);await device.request('child/pair/activate',403,{});
 const dashboard=await parent.request(forChild(profile.id,'dashboard'),200);assert.equal(dashboard.child.childId,second.childId);assert.equal(dashboard.totals.started,1);
 const replacement=f.browser(),fresh=await replacement.request('child/pair/generate',201,{});
 const proof={childId:fresh.childId,code:fresh.code};
 await other.request(forChild(profile.id,'reconnect-device'),404,proof);
 const reconnected=await parent.request(forChild(profile.id,'reconnect-device'),200,proof);assert.equal(reconnected.childId,second.childId);
 assert.equal((await replacement.request('child/pair/status',200)).childId,second.childId);await replacement.request('child/pair/activate',200,{});
 await parent.request(forChild(profile.id,'consent'),200,{share:false});await replacement.request('child/pair/activate',403,{});
 const expired=await anonymous.request('child/pair/generate',201,{});f.move(15*60000);
 await parent.request('parent/children/connect',404,{...input,childId:expired.childId,code:expired.code});
});
