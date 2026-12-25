import Database from 'better-sqlite3';
import {readFileSync,mkdirSync,chmodSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {randomUUID,randomBytes} from 'node:crypto';
import {digest,token,makeRecovery,hashPassword,verifyPassword,equal} from './auth.js';
import {planConfig,entitlement,sandboxProvider} from './billing.js';
const DAY=86400000, PARENT_TTL=12*3600000, CHILD_TTL=8*3600000;
const PAIR_TTL=15*60000, DEVICE_TTL=30*DAY;
const hex=()=>randomBytes(6).toString('hex').toUpperCase();
const CONSENT='family-sandbox-2026-01';
const dayFmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'});
export class FamilyError extends Error {constructor(status,message,code='request_failed'){super(message);this.status=status;this.code=code;}}
const fail=(status,message,code)=>{throw new FamilyError(status,message,code);};
const missing=()=>fail(404,'That profile or record is not available.','not_found');
export function createFamilyService({path=process.env.PAGEPAL_PARENT_DB||'.local/pagepal/parents.sqlite',clock=Date.now,env=process.env,payment=sandboxProvider()}={}){
 if(env.PAGEPAL_FAMILY_MODE!=='sandbox')return null;
 const dbPath=path===':memory:'?path:resolve(path);
 if(dbPath!==':memory:')mkdirSync(dirname(dbPath),{recursive:true,mode:0o700});
 const db=new Database(dbPath);
 if(dbPath!==':memory:')chmodSync(dbPath,0o600);
 db.pragma('journal_mode = WAL');db.pragma('secure_delete = ON');db.pragma('busy_timeout = 5000');
 db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 if(!db.pragma('table_info(lessons)').some(c=>c.name==='topic'))db.exec('ALTER TABLE lessons ADD COLUMN topic TEXT');
 const plans=planConfig(env), q=sql=>db.prepare(sql), now=()=>clock();
 const row=id=>q('SELECT * FROM parents WHERE id=?').get(id);
 const audit=(id,action)=>q('INSERT INTO audit(parent_id,action,at) VALUES(?,?,?)').run(id,action,now());
 function notice(parent,child,kind,key){
  if(parent[`notify_${kind==='lesson'?'lessons':kind==='limit'?'limits':'plan'}`])q('INSERT OR IGNORE INTO notices(parent_id,child_id,kind,dedup,at) VALUES(?,?,?,?,?)').run(parent.id,child,kind,key,now());
 }
 let lastSweep=-Infinity;
 function sweep(force=false){
  const t=now();if(!force&&t-lastSweep<60000)return;lastSweep=t;
  db.transaction(()=>{
   q('DELETE FROM child_pairings WHERE child_id IS NULL AND expires<=?').run(t);
   q('UPDATE child_pairings SET device_key=NULL,grant_hash=NULL WHERE child_id IS NOT NULL AND device_key IS NOT NULL AND expires<=?').run(t);
   q('DELETE FROM parent_sessions WHERE expires<=?').run(t);q('DELETE FROM child_grants WHERE expires<=?').run(t);
   q('DELETE FROM orders WHERE created<?').run(t-180*DAY);
   q('DELETE FROM lessons WHERE COALESCE(ended,started) < ?-(SELECT retention_days*? FROM parents JOIN children ON children.parent_id=parents.id WHERE children.id=lessons.child_id)').run(t,DAY);
   q('DELETE FROM usage WHERE local_day<?').run(dayFmt.format(t-2*DAY));
   q('DELETE FROM audit WHERE at<?').run(t-90*DAY);q('DELETE FROM notices WHERE at<?').run(t-30*DAY);
  })();
 }
 const own=(parent,id)=>{const c=q('SELECT * FROM children WHERE id=? AND parent_id=?').get(id,parent.id);if(!c)missing();return c;};
 const lastConsent=id=>q('SELECT document,action,at,method FROM consents WHERE child_id=? ORDER BY id DESC LIMIT 1').get(id);
 const usage=(id,t)=>q('SELECT started FROM usage WHERE child_id=? AND local_day=?').get(id,dayFmt.format(t))?.started??0;
 const entitled=p=>entitlement(p,now(),plans);
 const profile=(c,p)=>{const terms=lastConsent(c.id), ent=entitled(p), pair=q('SELECT public_id,device_key,expires FROM child_pairings WHERE child_id=?').get(c.id);return {id:c.id,childId:pair?.public_id??null,deviceLinked:Boolean(pair?.device_key&&pair.expires>now()),nickname:c.nickname,ageBand:c.age_band,level:c.level,language:c.language,avatar:c.avatar,paused:!!c.paused,dailyLimit:c.daily_limit,
   effectiveLimit:Math.min(c.daily_limit,ent.daily),sessionMinutes:c.session_minutes,usedToday:usage(c.id,now()),consent:terms??null};};
 const account=p=>({id:p.id,name:p.name,email:p.email,retention:p.retention_days,notifications:{lesson:!!p.notify_lessons,limit:!!p.notify_limits,plan:!!p.notify_plan}});
 const lookup=(raw,{maxAge=PARENT_TTL}={})=>raw?q('SELECT p.* FROM parent_sessions s JOIN parents p ON p.id=s.parent_id WHERE s.token=? AND s.expires>?').get(digest(raw),now()+PARENT_TTL-maxAge):null;
 const killSession=raw=>{if(raw)q('DELETE FROM parent_sessions WHERE token=?').run(digest(raw));};
 const killGrant=raw=>{if(raw)q('DELETE FROM child_grants WHERE token=?').run(digest(raw));};
 function issue(id,old,child){
  killSession(old);killGrant(child);const raw=token();q('INSERT INTO parent_sessions VALUES(?,?,?)').run(digest(raw),id,now()+PARENT_TTL);return raw;
 }
 function eligible(c){
  if(lastConsent(c.id)?.action!=='granted')fail(403,'A parent needs to allow managed learning first.','consent_required');
  if(c.paused)fail(403,'Learning is paused. Ask your parent when you can try again.','paused');
 }
 function grant(raw){
  const g=raw?q('SELECT c.*, g.expires AS grant_expires FROM child_grants g JOIN children c ON c.id=g.child_id WHERE g.token=? AND g.expires>?').get(digest(raw),now()):null;
  if(!g)fail(403,'Ask your parent to start another managed learning session.','grant_expired');
  eligible(g);return {child:g,parent:row(g.parent_id)};
 }
 function publicLesson(x,t=now()){
  const report=x.report?JSON.parse(x.report):null;
  const outcomes=report?Object.fromEntries(['demonstrated','partial','needs_practice','insufficient'].map(s=>[s,report.concepts.filter(c=>c.status===s).length])):null;
  return {id:x.id,title:x.title,subject:x.subject,topic:x.topic,startedAt:x.started,completedAt:x.ended,status:x.ended!==null?'completed':x.expires<=t?'ended':'in_progress',source:x.source,outcomes,reportAvailable:!!report};
 }
 function currentLesson(c,key){const x=q('SELECT * FROM lessons WHERE child_id=? AND player_key=? AND source=?').get(c.id,key,'managed');if(!x)missing();return x;}
 function lease(x,c){
  if(x.ended!==null)return{status:'completed',expiresAt:x.expires,id:x.id};
  const expires=Math.min(x.expires,x.started+c.session_minutes*60000,c.grant_expires??Infinity);
  if(expires<=now())fail(403,'This session has ended. Take a break or ask your parent.','session_ended');
  return{status:'in_progress',expiresAt:expires,id:x.id};
 }
 const addConsent=(child,action)=>q('INSERT INTO consents(child_id,document,action,at,method) VALUES(?,?,?,?,?)').run(child,CONSENT,action,now(),'sandbox_parent_attestation');
 function reservePair(childId,deviceKey=null,codeHash=null,expires=0){
  for(let i=0;i<8;i++){
   const id=`PP-${hex()}`;
   if(q('INSERT OR IGNORE INTO child_pairings(public_id,child_id,device_key,code_hash,expires,created) VALUES(?,?,?,?,?,?)').run(id,childId,deviceKey,codeHash,expires,now()).changes)return id;
  }
  fail(503,'Could not prepare a Child ID. Please try again.');
 }
 db.transaction(()=>{for(const entry of q('SELECT id FROM children WHERE id NOT IN (SELECT child_id FROM child_pairings WHERE child_id IS NOT NULL)').all())reservePair(entry.id);})();
 function addChild(p,x){
  if(q('SELECT COUNT(*) AS n FROM children WHERE parent_id=?').get(p.id).n>=entitled(p).children)fail(409,'Your current plan has reached its profile limit.','profile_limit');
  const id=randomUUID();q('INSERT INTO children(id,parent_id,nickname,age_band,level,language,avatar,created) VALUES(?,?,?,?,?,?,?,?)').run(id,p.id,x.nickname,x.ageBand,x.level,x.language,x.avatar,now());
  addConsent(id,'granted');audit(p.id,'consent_granted');return id;
 }
 const devicePair=(raw,preview=false)=>{
  const x=raw?q('SELECT * FROM child_pairings WHERE device_key=? AND expires>?').get(digest(raw),now()):null;
  if(preview&&x&&x.expires-(x.child_id?DEVICE_TTL:PAIR_TTL)+3600000<=now())return null;
  return x;
 };
 function pendingClaim(x,self){
  const pending=q('SELECT * FROM child_pairings WHERE public_id=? AND child_id IS NULL AND expires>?').get(x.childId,now());
  if(!pending?.code_hash||!equal(pending.code_hash,digest(x.code)))fail(404,'That Child ID and code could not be linked. Check both or generate a fresh code.','pair_invalid');
  if(self&&digest(self)===pending.device_key)fail(409,'Sign in on a separate parent device or browser to link this child device.','pair_same_browser');
  return pending;
 }
 function revokePair(child){
  q('DELETE FROM child_grants WHERE token=(SELECT grant_hash FROM child_pairings WHERE child_id=?)').run(child);
  q('UPDATE child_pairings SET device_key=NULL,grant_hash=NULL,expires=0 WHERE child_id=?').run(child);
 }
 function revokeDevices(p){q('UPDATE child_pairings SET device_key=NULL,grant_hash=NULL,expires=0 WHERE child_id IN (SELECT id FROM children WHERE parent_id=?)').run(p.id);}

 return {
  clock,sweep,pairTtl:PAIR_TTL,deviceTtl:DEVICE_TTL,close:()=>db.close(),plans,mode:'sandbox',suspended:()=>sweep(), lookup,killSession,killGrant,grant, parentTtl:PARENT_TTL,childTtl:CHILD_TTL,
  async register(input,old,child){
   if(q('SELECT 1 FROM parents WHERE email=?').get(input.email))fail(409,'Could not create this account. Try signing in or recovering access.');
   const hashed=await hashPassword(input.password),id=randomUUID(),code=makeRecovery();
   try{return db.transaction(()=>{
    q('INSERT INTO parents(id,email,name,password,recovery,created) VALUES(?,?,?,?,?,?)').run(id,input.email,input.name,hashed,digest(code),now());
    audit(id,'account_created');return{token:issue(id,old,child),profile:account(row(id)),recoveryCode:code};
   })();}catch(e){if(e.code==='SQLITE_CONSTRAINT_UNIQUE')fail(409,'Could not create this account. Try signing in or recovering access.');throw e;}
  },
  async login(input,old,child){
   const p=q('SELECT * FROM parents WHERE email=?').get(input.email);
   if(!(await verifyPassword(input.password,p?.password)))fail(401,'Email or password did not match.');
   if(!row(p.id)||row(p.id).password!==p.password)fail(401,'Please sign in again.');
   return db.transaction(()=>{audit(p.id,'signed_in');return{token:issue(p.id,old,child),profile:account(row(p.id))};})();
  },
  async recover(input,old,child){
   const p=q('SELECT * FROM parents WHERE email=?').get(input.email);
   if(!p||!equal(p.recovery,digest(input.code)))fail(401,'Could not recover this account. Check the email and recovery code.');
   const next=await hashPassword(input.password),code=makeRecovery();
   return db.transaction(()=>{
    if(!q('UPDATE parents SET password=?,recovery=? WHERE id=? AND recovery=?').run(next,digest(code),p.id,p.recovery).changes)fail(401,'This recovery code has already been used.');
    q('DELETE FROM parent_sessions WHERE parent_id=?').run(p.id);
    q('DELETE FROM child_grants WHERE child_id IN (SELECT id FROM children WHERE parent_id=?)').run(p.id);
    revokeDevices(p);audit(p.id,'password_recovered');return{token:issue(p.id,old,child),profile:account(row(p.id)),recoveryCode:code};
   })();
  },
  revokeAll(p){return db.transaction(()=>{
   q('DELETE FROM parent_sessions WHERE parent_id=?').run(p.id);
   q('DELETE FROM child_grants WHERE child_id IN (SELECT id FROM children WHERE parent_id=?)').run(p.id);
   revokeDevices(p);audit(p.id,'sessions_revoked');return {signedOut:true};
  })();},
  identity(p){return{profile:account(p),mode:'sandbox',subscription:entitled(p)};},
  list(p){return q('SELECT * FROM children WHERE parent_id=? ORDER BY created,id').all(p.id).map(c=>profile(c,p));},
  create(p,x){return db.transaction(()=>{const id=addChild(p,x);reservePair(id);return profile(own(p,id),p);})();},
  generatePair(raw,preview=false){return db.transaction(()=>{
   const existing=devicePair(raw,preview);
   if(existing?.child_id)fail(409,'This browser is already linked to a family.','device_linked');
   const secret=existing?raw:token(),code=hex(),expires=now()+PAIR_TTL;
   const id=existing?.public_id??reservePair(null,digest(secret),digest(code),expires);
   if(existing)q('UPDATE child_pairings SET code_hash=?,expires=? WHERE public_id=?').run(digest(code),expires,id);
   return {secret,childId:id,code,expiresAt:expires};
  })();},
  pairStatus(raw,preview=false){const pair=devicePair(raw,preview);return pair?{state:pair.child_id?'linked':'pending',childId:pair.public_id,expiresAt:pair.expires}:{state:'none'};},
  claimPair(p,x,self){return db.transaction(()=>{
   const pending=pendingClaim(x,self);
   const id=addChild(p,x);
   q('UPDATE child_pairings SET child_id=?,code_hash=NULL,expires=? WHERE public_id=?').run(id,now()+DEVICE_TTL,pending.public_id);
   audit(p.id,'device_linked');return profile(own(p,id),p);
  })();},
  reconnectPair(p,id,x,self){return db.transaction(()=>{
   const c=own(p,id);if(lastConsent(id)?.action!=='granted')fail(403,'Record managed-learning consent before reconnecting a device.');
   const pending=pendingClaim(x,self);revokePair(id);
   q('DELETE FROM child_pairings WHERE public_id=?').run(pending.public_id);
   q('UPDATE child_pairings SET device_key=?,expires=? WHERE child_id=?').run(pending.device_key,now()+DEVICE_TTL,id);
   audit(p.id,'device_reconnected');return profile(c,p);
  })();},
  startPaired(raw,other,parentRaw,{previewDevice=false,shortGrant=false}={}){return db.transaction(()=>{
   const pair=devicePair(raw,previewDevice);
   if(!pair?.child_id)fail(403,'Ask your parent to link this device first.','pair_required');
   const c=q('SELECT * FROM children WHERE id=?').get(pair.child_id);eligible(c);killSession(parentRaw);killGrant(other);
   if(pair.grant_hash)q('DELETE FROM child_grants WHERE token=?').run(pair.grant_hash);
   const secret=token(),hashed=digest(secret),grantExpires=Math.min(now()+(shortGrant?3600000:CHILD_TTL),pair.expires);q('INSERT INTO child_grants VALUES(?,?,?)').run(hashed,c.id,grantExpires);
   q('UPDATE child_pairings SET grant_hash=? WHERE public_id=?').run(hashed,pair.public_id);
   return {secret,deviceMaxAge:pair.expires-now(),grantExpires};
  })();},
  unlinkPair(p,id){own(p,id);return db.transaction(()=>{revokePair(id);audit(p.id,'device_unlinked');return profile(own(p,id),p);})();},
  edit(p,id,x){own(p,id);q('UPDATE children SET nickname=?,age_band=?,level=?,language=?,avatar=? WHERE id=? AND parent_id=?').run(x.nickname,x.ageBand,x.level,x.language,x.avatar,id,p.id);audit(p.id,'profile_edited');return profile(own(p,id),p);},
  controls(p,id,x){own(p,id);return db.transaction(()=>{q('UPDATE children SET daily_limit=?,session_minutes=?,paused=? WHERE id=? AND parent_id=?').run(x.dailyLimit,x.sessionMinutes,+x.paused,id,p.id);
   q('UPDATE lessons SET expires=MIN(expires,started+?) WHERE child_id=? AND ended IS NULL').run(x.sessionMinutes*60000,id);
   audit(p.id,'controls_updated');return profile(own(p,id),p);
  })();},
  consent(p,id,share){own(p,id);return db.transaction(()=>{
   if(lastConsent(id)?.action!==(share?'granted':'withdrawn')){addConsent(id,share?'granted':'withdrawn');audit(p.id,share?'consent_granted':'consent_withdrawn');}
   if(!share){revokePair(id);q('DELETE FROM child_grants WHERE child_id=?').run(id);q('DELETE FROM lessons WHERE child_id=?').run(id);q('DELETE FROM usage WHERE child_id=?').run(id);q('DELETE FROM notices WHERE child_id=?').run(id);}
   return profile(own(p,id),p);
  })();},
  remove(p,id){own(p,id);return db.transaction(()=>{q('DELETE FROM children WHERE id=? AND parent_id=?').run(id,p.id);audit(p.id,'child_deleted');return {deleted:true};})();},
  async deleteAccount(p,password){
   if(!await verifyPassword(password,p.password))fail(403,'The password did not match.');
   if(row(p.id)?.password!==p.password)fail(403,'Please sign in again.');
   return db.transaction(()=>{q('DELETE FROM audit WHERE parent_id=?').run(p.id);q('DELETE FROM parents WHERE id=?').run(p.id);return{deleted:true};})();
  },
  settings(p,x){q('UPDATE parents SET name=?,retention_days=?,notify_lessons=?,notify_limits=?,notify_plan=? WHERE id=?').run(x.name,x.retention,+x.notifications.lesson,+x.notifications.limit,+x.notifications.plan,p.id);audit(p.id,'privacy_updated');sweep(true);return this.identity(row(p.id));},
  auditLog(p){return q('SELECT action,at FROM audit WHERE parent_id=? ORDER BY id DESC LIMIT 30').all(p.id);},
  notifications(p){return q('SELECT n.kind,n.at,c.nickname FROM notices n LEFT JOIN children c ON n.child_id=c.id WHERE n.parent_id=? AND ((n.kind=\'lesson\' AND ?) OR (n.kind=\'limit\' AND ?) OR (n.kind=\'plan\' AND ?)) ORDER BY n.id DESC LIMIT 16').all(p.id,p.notify_lessons,p.notify_limits,p.notify_plan);},
  dashboard(p,id){
   const c=own(p,id);const data=q('SELECT * FROM lessons WHERE child_id=? ORDER BY COALESCE(ended,started) DESC,id LIMIT 100').all(c.id);
   const totals=q("SELECT COUNT(CASE WHEN source='managed' THEN 1 END) AS started, COUNT(CASE WHEN source='managed' AND ended IS NOT NULL THEN 1 END) AS completed,COUNT(CASE WHEN source='imported' THEN 1 END) AS imported FROM lessons WHERE child_id=?").get(c.id);
   const latest=new Map();let next=null;
   for(const entry of data){if(!entry.report)continue;const r=JSON.parse(entry.report);
    if(!next&&r.suggestedNext.conceptId){const concept=r.concepts.find(x=>x.id===r.suggestedNext.conceptId);if(concept)next={kind:r.suggestedNext.kind,name:concept.name};}
    for(const x of r.concepts){const key=JSON.stringify([entry.subject??entry.topic??entry.title,x.name].map(v=>v.normalize('NFC').trim().toLowerCase()));if(!latest.has(key))latest.set(key,{subject:entry.subject,name:x.name,status:x.status,independent:x.independentActivities,assisted:x.assistedActivities});}
   }
   return{child:profile(c,p),totals,concepts:[...latest.values()].slice(0,48),next,recent:data.slice(0,5).map(x=>publicLesson(x))};
  },
  history(p,id,params){
   own(p,id);const sort=params.get('sort')==='old'?'ASC':'DESC',filter=params.get('status');
   const text=(params.get('q')??'').slice(0,80).toLowerCase().trim();
   const page=Number(params.get('page')??0);const offset=Number.isInteger(page)&&page>=0&&page<=200?page*20:0;
   const clause=filter==='completed'?' AND ended IS NOT NULL':filter==='unfinished'?' AND ended IS NULL':'';
   const boundary=value=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(value??''))return null;const ms=Date.parse(`${value}T00:00:00+05:30`);return Number.isFinite(ms)&&dayFmt.format(ms)===value?ms:null;};
   const from=boundary(params.get('from')),to=boundary(params.get('to'));
   const rows=q(`SELECT * FROM lessons WHERE child_id=? AND (?='' OR instr(lower(title||' '||COALESCE(subject,'')||' '||COALESCE(topic,'')),?)>0) AND (? IS NULL OR started>=?) AND (? IS NULL OR started<?)${clause} ORDER BY started ${sort}, id ${sort} LIMIT 21 OFFSET ?`).all(id,text,text,from,from,to,to===null?null:to+DAY,offset);
   return{items:rows.slice(0,20).map(x=>publicLesson(x)),more:rows.length>20};
  },
  detail(p,id,lesson){own(p,id);const x=q('SELECT * FROM lessons WHERE id=? AND child_id=?').get(lesson,id);if(!x)missing();return{...publicLesson(x),report:x.report?JSON.parse(x.report):null};},
  import(p,id,x){
   const c=own(p,id);if(lastConsent(id)?.action!=='granted')fail(403,'Allow managed learning before importing a report.');
   return db.transaction(()=>{
    const previous=q('SELECT * FROM lessons WHERE child_id=? AND player_key=?').get(id,x.report.sessionId);
    if(previous){
     if(previous.fingerprint!==x.report.lessonId||previous.report&&previous.report!==JSON.stringify(x.report))fail(409,'This lesson already has a different report.');
     if(!previous.report){q('UPDATE lessons SET ended=?,report=? WHERE id=?').run(now(),JSON.stringify(x.report),previous.id);audit(p.id,'report_imported');}
     return this.detail(p,id,previous.id);
    }
    const t=now(),key=randomUUID();q('INSERT INTO lessons(id,child_id,player_key,fingerprint,title,subject,topic,started,expires,ended,source,report) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(key,c.id,x.report.sessionId,x.report.lessonId,x.title,x.subject,x.topic,t,t,t,'imported',JSON.stringify(x.report));audit(p.id,'report_imported');
    return this.detail(p,id,key);
   })();
  },
  switch(p,id,old,other){
   const c=own(p,id);eligible(c);const raw=token();
   return db.transaction(()=>{killGrant(other);killSession(old);q('INSERT INTO child_grants VALUES(?,?,?)').run(digest(raw),id,now()+CHILD_TTL);audit(p.id,'child_mode_started');return raw;})();
  },
  childInfo(g){const {child,parent}=g;return {managed:true,profile:{nickname:child.nickname,language:child.language,level:child.level},controls:{sessionMinutes:child.session_minutes,limit:Math.min(child.daily_limit,entitled(parent).daily),usedToday:usage(child.id,now()),timezone:'Asia/Kolkata'}};},
  start(g,x){
   const {child:c,parent:p}=g;
   const result=db.transaction(()=>{
    const prev=q('SELECT * FROM lessons WHERE child_id=? AND player_key=?').get(c.id,x.playerKey);
    if(prev){if(prev.fingerprint!==x.fingerprint||prev.source!=='managed')fail(409,'Open the same lesson file to resume.','lesson_mismatch');return lease(prev,c);}
    const t=now(),count=usage(c.id,t), limit=Math.min(c.daily_limit,entitled(p).daily);
    if(count>=limit){notice(p,c.id,'limit',`limit:${c.id}:${dayFmt.format(t)}`);return null;}
    q('INSERT INTO usage(child_id,local_day,started) VALUES(?,?,1) ON CONFLICT(child_id,local_day) DO UPDATE SET started=started+1').run(c.id,dayFmt.format(t));
    const id=randomUUID(),expires=Math.min(t+c.session_minutes*60000,c.grant_expires);
    q('INSERT INTO lessons(id,child_id,player_key,fingerprint,title,subject,topic,started,expires,source) VALUES(?,?,?,?,?,?,?,?,?,?)').run(id,c.id,x.playerKey,x.fingerprint,x.title,x.subject,x.topic,t,expires,'managed');
    return{status:'in_progress',id,expiresAt:expires};
   })();
   return result??fail(429,'You’ve reached today’s lesson limit. Try again after midnight in India.','daily_limit');
  },
  check(g,key){return lease(currentLesson(g.child,key),g.child);},
  complete(g,r){return db.transaction(()=>{
   const x=currentLesson(g.child,r.sessionId);if(x.fingerprint!==r.lessonId)fail(409,'This report does not belong to that session.');
   const serialized=JSON.stringify(r);
   if(x.ended!==null){if(x.report!==serialized)fail(409,'This session already has a different report.');return{saved:true,id:x.id};}
   lease(x,g.child);if(!r.activitiesCompleted.length)fail(422,'There are no completed activities in this report.');
   q('UPDATE lessons SET ended=?,report=? WHERE id=? AND ended IS NULL').run(now(),serialized,x.id);
   notice(g.parent,g.child.id,'lesson',`lesson:${x.id}`);return{saved:true,id:x.id};
  })();},
  billing(p){return{mode:payment?.mode==='sandbox'?'sandbox':'unavailable',plans:Object.values(plans),subscription:entitled(p)};},
  checkout(p,plan){
   if(payment?.mode!=='sandbox')fail(503,'Sandbox payments are unavailable.');
   if(q('SELECT COUNT(*) AS n FROM orders WHERE parent_id=? AND status=? AND expires>?').get(p.id,'pending',now()).n>=12)fail(429,'Wait for a pending checkout to expire before starting another.');
   const id=randomUUID(),t=now();const order={id,parent_id:p.id,plan};payment.create(order);
   q('INSERT INTO orders(id,parent_id,plan,status,created,expires) VALUES(?,?,?,?,?,?)').run(id,p.id,plan,'pending',t,t+15*60000);audit(p.id,'sandbox_checkout');return{orderId:id,plan,mode:'sandbox',status:'pending'};
  },
  applyReceipt(receipt){
   const event=payment?.verify(receipt);
   if(!event||!['paid','failed'].includes(event.outcome))fail(400,'The payment confirmation could not be verified.','invalid_receipt');
   return db.transaction(()=>{
    const o=q('SELECT * FROM orders WHERE id=?').get(event.orderId);
    if(!o||o.parent_id!==event.account||o.plan!==event.plan)fail(400,'The payment confirmation could not be verified.','invalid_receipt');
    if(o.status!=='pending'){if(o.receipt!==event.eventId||o.status!==event.outcome)fail(409,'This checkout is already closed.');return this.billing(row(o.parent_id));}
    if(o.expires<=now())fail(409,'This checkout expired. Start another sandbox checkout.');
    q('UPDATE orders SET status=?,receipt=? WHERE id=?').run(event.outcome,event.eventId,o.id);
    if(event.outcome==='paid')q('UPDATE parents SET plan=?,plan_until=?,cancel_at_end=0 WHERE id=?').run(o.plan,now()+30*DAY,o.parent_id);
    audit(o.parent_id,event.outcome==='paid'?'sandbox_plan_updated':'sandbox_payment_declined');notice(row(o.parent_id),null,'plan',`plan:${o.id}`);return this.billing(row(o.parent_id));
   })();
  },
  simulate(p,id,outcome){
   if(payment?.mode!=='sandbox'||!payment.simulate)fail(503,'Sandbox payments are unavailable.');
   const order=q('SELECT * FROM orders WHERE id=? AND parent_id=?').get(id,p.id);if(!order)missing();
   return this.applyReceipt(payment.simulate(order,outcome));
  },
  cancel(p){return db.transaction(()=>{if(entitled(p).id!=='free'){q('UPDATE parents SET cancel_at_end=1 WHERE id=?').run(p.id);audit(p.id,'subscription_canceled');notice(row(p.id),null,'plan',`cancel:${p.plan_until}`);}return this.billing(row(p.id));})();},
 };
}
