import {familyApi,inPreviewTab,usePreviewTab} from './api.js?v=child-tab-1';
import {setPreviewChild} from './preview-child.js?v=child-tab-1';
import {setManaged} from './managed.js?v=child-tab-1';
import {downloadJson} from '../export.js';
const root=document.getElementById('family'),top=document.getElementById('family-header'),dialog=document.getElementById('family-dialog'),modalBody=document.getElementById('family-dialog-body');
const h=(tag,cls,...parts)=>{const e=document.createElement(tag);if(cls)e.className=cls;e.append(...parts.filter(x=>x!==null&&x!==undefined&&x!==false));return e;};
const btn=(title,fn,cls='')=>{const b=h('button',`fd-btn ${cls}`,title);b.type='button';b.onclick=fn;return b;};
const link=(label,url)=>{const a=h('a',null,label);a.href=url;return a;};
const embedded=window.top!==window;
const parentURL=new URL('/parents/preview-login',location.origin).href;
function directLink(){const a=link('Open Parents in a new tab',parentURL);a.target='_blank';a.rel='noopener noreferrer';a.className='fd-btn primary';return a;}
function openDirectly(){
 const address=input('parent-url','url',parentURL);address.readOnly=true;address.addEventListener('focus',()=>address.select());
 root.replaceChildren(h('section','fd-auth-card fd-direct',h('span','fd-sandbox','PARENTS · SANDBOX'),h('h1',null,'Open the parent area in your browser'),h('p',null,'The embedded preview can block the private session cookie. Open Page to Lesson in its own tab and sign in with the same account. You don’t need to sign up again.'),directLink(),group('If the new tab doesn’t open, copy this address:',address)));
}
const svgs={overview:'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',history:'M7 3h10v18H7zM10 8h4m-4 4h4m-4 4h3',profiles:'M16 20v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m11-12a3 3 0 0 0-3-3c-4 0-4 6 0 6a3 3 0 0 0 3-3m3 6c2 0 3 1 3 4v2',controls:'M4 7h16m-16 10h16m-11-13v6m6 4v6',privacy:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4m-4 4v2',billing:'M3 6h18v13H3zM3 10h18M7 15h4',book:'M12 6c-3-3-7-3-9-2v15c3-1 6-1 9 2 3-3 6-3 9-2V4c-2-1-6-1-9 2v15',tick:'m5 12 4 4L19 6',spark:'M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10Z',arrow:'M4 12h15m-6-6 6 6-6 6'};
function icon(name){const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.classList.add('fd-icon');path.setAttribute('d',svgs[name]??svgs.spark);svg.append(path);return svg;}
const tabs=[['overview','Overview'],['history','Learning history'],['profiles','Child profiles'],['controls','Usage controls'],['privacy','Privacy & account'],['billing','Subscription']];
const badges={demonstrated:'Demonstrated',partial:'Getting there',needs_practice:'More practice',insufficient:'Not enough evidence'};
const avatar={star:'✦',leaf:'❧',planet:'◎',kite:'◇'};
const date=n=>new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(n);
const time=n=>new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'}).format(n);
const labels={independent:'Independent',supported:'With support',participation:'Participation'};
const group=(label,input)=>h('label','fd-field',h('span',null,label),input);
const input=(name,type='text',value='')=>{const e=h('input');e.name=name;e.type=type;e.value=value;return e;};
const required=e=>{e.required=true;return e;};
const combo=(name,options,value)=>{const e=h('select');e.name=name;for(const [key,title] of options){const o=h('option',null,title);o.value=key;e.append(o);}e.value=value;return e;};
const tick=(name,label,checked=false)=>{const e=input(name,'checkbox');e.checked=checked;return h('label','fd-check',e,h('span',null,label));};
const set=(node,text)=>{node.textContent=text;node.hidden=!text;};
const get=(path)=>familyApi(`parent/${path}`);
const post=(path,data,method='POST')=>familyApi(`parent/${path}`,{method,data});
let session=null,children=[],current=null,tab='overview',auth='login',filter={status:'all',sort:'new',q:'',from:'',to:'',page:0},runId=0,selectedOrder=null,previewMemorySignIn=false;
const child=()=>children.find(p=>p.id===current);
const scoped=(path='')=>`children/${current}${path?`/${path}`:''}`;
const section=(title,desc,content,aside=null)=>h('section','fd-panel',h('div','fd-panel-head',h('div',null,h('h2',null,title),desc?h('p',null,desc):null),aside),content);
const empty=(title,desc,action)=>h('div','fd-empty',h('span','fd-empty-icon',icon('book')),h('h3',null,title),h('p',null,desc),action);
function form(fields,label,handler){
 const f=h('form','fd-form',...fields);const issue=h('p','fd-error');issue.setAttribute('role','alert');issue.hidden=true;
 const pending=h('p','fd-muted');pending.setAttribute('role','status');pending.hidden=true;
 const submit=h('button','fd-btn primary',label);submit.type='submit';f.append(issue,submit,pending);
 f.onsubmit=async ev=>{ev.preventDefault();submit.disabled=true;set(issue,'');set(pending,'Please wait…');
  try{await handler(new FormData(f));}catch(error){set(issue,error.message);}finally{submit.disabled=false;set(pending,'');}
 };return f;
}
function modal(title,contents){
 const heading=h('h2',null,title);heading.id='family-dialog-title';const closer=btn('×',()=>dialog.close(),'icon');closer.setAttribute('aria-label','Close dialog');
 modalBody.replaceChildren(h('div','fd-modal-head',heading,closer),contents);
 if(!dialog.open)dialog.showModal();
}
function reveal(code){modal('Keep your recovery code',h('div','fd-recovery',h('p',null,'Store this code somewhere private. It is shown only now and is needed if you forget your password. No recovery email is sent.'),h('code',null,code),btn('I’ve saved it',()=>dialog.close(),'primary')));}
function layoutHeader(){
 top.replaceChildren(link('Back to learning','/'));
 if(session)top.append(h('span','fd-user-pill',session.profile.name),btn('Sign out',async()=>{try{await post('logout',{});usePreviewTab(null);session=null;children=[];current=null;auth='login';tab='overview';paint();}catch(e){modal('Sign out',h('p',null,e.message));}},'quiet'));
}
function authScreen(){
 layoutHeader();
 const useEmail=required(input('email','email'));useEmail.autocomplete='email';
 const secret=required(input('password','password'));secret.autocomplete=auth==='login'?'current-password':'new-password';if(auth!=='login')secret.minLength=12;
 const title=auth==='login'?'Sign in to your account':auth==='register'?'Create a parent account':'Recover your account';
 const items=auth==='register'?[group('Your name',required(input('name'))),group('Email address',useEmail),group('Password (at least 12 characters)',secret),tick('adult','I am an adult managing this family space.'),tick('accept','I agree to use fictional profiles in this sandbox and to keep my account and recovery code private.')]:auth==='recover'?[group('Email address',useEmail),group('One-time recovery code',required(input('code'))),group('New password (at least 12 characters)',secret)]:[group('Email address',useEmail),group('Password',secret)];
 const f=form(items,auth==='login'?'Sign in':auth==='register'?'Create account':'Reset password',async data=>{
  const values=Object.fromEntries(data);if(auth==='register'){values.adult=data.has('adult');values.accept=data.has('accept');if(!values.adult||!values.accept)throw new Error('Confirm both boxes before creating a test account.');}
  const response=await familyApi(`parent/${auth}`,{method:'POST',data:values,wantPreviewFallback:previewMemorySignIn});const code=response.recoveryCode;
  try{await refreshSession({requireProfile:true,expectedId:response.profile?.id,tabSession:response.tabSession});setPreviewChild('grant',null);setManaged(false);}
  finally{if(code)reveal(code);}
 });
 const mode=(label,m)=>btn(label,()=>{auth=m;authScreen();},'link');
 const story=h('section','fd-welcome',h('span','fd-eyebrow','✦  A SPACE FOR GROWN-UPS'),h('h1',null,'See learning more clearly.'),h('p',null,'Follow what your child has shown, find a helpful next step, and set limits that work for your family.'),
  h('div','fd-orbit',h('div','fd-orbit-main',icon('book')),h('div','fd-orbit-small ls',icon('spark')),h('div','fd-orbit-small rs',icon('tick'))),
  h('div','fd-welcome-foot',icon('privacy'),'Private by design. Always under your control.'));
 const box=h('section','fd-auth-card',h('span','fd-sandbox','SANDBOX · TEST ACCOUNTS ONLY'),h('h2',null,title),h('p',null,auth==='register'?'Use fictional details. No billing or identity verification takes place here.':auth==='recover'?'Use the recovery code from registration.':'The parent area stays separate from the child’s lesson player.'),f,
  h('div','fd-auth-links',auth!=='login'?mode('Back to sign in','login'):mode('Forgot password?','recover'),auth!=='register'?mode('Create parent account','register'):null),h('small','fd-muted','Preview login updated'));
 root.replaceChildren(h('div','fd-auth-layout',story,box));
}
async function refreshSession({requireProfile=false,expectedId,tabSession}={}){
 let identity=await get('me');
 previewMemorySignIn=identity.previewMemorySignIn===true;
 const matches=()=>Boolean(identity.profile&&(!expectedId||expectedId===identity.profile.id));
 if(!matches()&&previewMemorySignIn&&tabSession){
  usePreviewTab(tabSession);
  try{identity=await get('me');}catch(error){usePreviewTab(null);throw error;}
  if(!matches())usePreviewTab(null);
 }
 if(embedded&&!identity.embeddedSignIn&&!requireProfile){openDirectly();return;}
 if(!matches()){session=null;if(requireProfile)throw new Error('Your sign-in was accepted, but the browser did not keep the session cookie. Try Arena’s Open in browser control, if available, or try the preview in an updated Chrome browser.');await paint();return;}
 session=identity;await refreshChildren();await paint();
}
async function refreshChildren(){children=(await get('children')).children;if(!child())current=children[0]?.id??null;}
const chooseTab=id=>{tab=id;filter.page=0;void paint();};
function profileModal(existing=null){
 const age=[['unset','Not set'],['5-7','5–7 years'],['8-10','8–10 years'],['11-13','11–13 years'],['14-17','14–17 years']];
 const language=[['source','Use the lesson language'],['en','English'],['hi','Hindi']];
 const fields=[group('Child’s nickname',required(input('nickname','text',existing?.nickname??''))),group('Age range (optional)',combo('ageBand',age,existing?.ageBand??'unset')),
  group('Learning level (optional)',combo('level',[['unset','Not set'],['beginner','Beginner'],['developing','Developing'],['independent','Independent']],existing?.level??'unset')),
  group('Preferred language',combo('language',language,existing?.language??'source')),group('Avatar',combo('avatar',[['star','Star'],['leaf','Leaf'],['planet','Planet'],['kite','Kite']],existing?.avatar??'star'))];
 if(!existing)fields.push(tick('consent','I am this child’s parent or guardian and allow Page to Lesson to store managed lesson summaries for this fictional sandbox profile.'));
 modal(existing?'Edit child profile':'Add a child profile',form(fields,existing?'Save profile':'Add child',async data=>{
  const payload=Object.fromEntries(data);if(!existing){payload.consent=data.has('consent');if(!payload.consent)throw new Error('Parent consent is required for a managed profile.');}
  const response=await post(existing?`children/${existing.id}`:'children',payload,existing?'PATCH':'POST');current=response.id;dialog.close();await refreshChildren();await paint();
 }));
}
function connectChild(existing=null){
 const id=required(input('childId'));id.autocapitalize='characters';id.placeholder='PP-…';id.maxLength=15;
 const code=required(input('code'));code.autocapitalize='characters';code.autocomplete='off';code.maxLength=12;code.spellcheck=false;
 const nickname=required(input('nickname'));nickname.maxLength=36;
 modal(existing?'Reconnect child device':'Connect a child',h('div','fd-recovery',h('p',null,existing?'Generate a fresh ID and code on the new child device. Reconnecting replaces the linked device without changing the permanent Child ID or reports.':'On the child’s device, open “Child ID · Connect this device.” Use the ID and one-time code shown there. Only link a fictional profile you’re authorized to manage.'),form([
  group('Child ID',id),group('Pairing code',code),...(existing?[]:[group('Fictional nickname',nickname),tick('consent','I am the parent or guardian and allow managed learning summaries for this fictional sandbox profile.')]),
 ],existing?'Reconnect device':'Link child',async d=>{
  if(!existing&&!d.has('consent'))throw new Error('Confirm the consent box before linking.');
  const proof={childId:d.get('childId'),code:d.get('code')};
  const result=await post(existing?`children/${existing.id}/reconnect-device`:'children/connect',existing?proof:{...proof,nickname:d.get('nickname'),consent:true});
  current=result.id;dialog.close();await refreshChildren();tab='profiles';await paint();
 })));
}

const connectButton=()=>btn('Connect a child',()=>connectChild(),'secondary');
const profileButton=()=>btn('+ Add child profile',()=>profileModal(),'primary');
const missingChild=()=>empty('Add a child to get started','Link a Child ID from another device or create a fictional profile here.',h('div','fd-actions',connectButton(),profileButton()));
function launch(){
 const p=child();if(!p)return;
 if(inPreviewTab()){modal('Child mode needs cookies',h('p',null,'You can manage profiles, reports and limits in this tab. To start managed child learning, open Page to Lesson in a browser that allows its session cookies.'));return;}
 modal('Switch to child mode',h('div','fd-recovery',h('p',null,`Start learning as ${p.nickname}. The parent area will sign out on this device so only a parent can reopen it.`),form([],'Start managed learning',async()=>{
  await post(scoped('switch'),{});setManaged(true);location.assign('/?family=1');
 })));
}
function rowHistory(x){
 const tag=h('span',`fd-pill ${x.status==='completed'?'success':'neutral'}`,x.status==='completed'?'Completed':x.status==='ended'?'Session ended':'In progress');
 const subtitle=[x.subject,x.topic&&x.topic!==x.title?x.topic:null,date(x.startedAt),x.source==='imported'?'Parent import':null].filter(Boolean).join(' · ');
 return h('li','fd-history-row',h('span','fd-item-icon',icon('book')),h('div','fd-history-name',h('strong',null,x.title),h('small',null,subtitle),x.outcomes?h('small',null,`${x.outcomes.demonstrated} demonstrated · ${x.outcomes.partial} partial · ${x.outcomes.needs_practice} for practice`):null),tag,
  x.reportAvailable?btn('View report',()=>void showReport(x.id),'quiet'):h('span','fd-muted fd-na','No report yet'));
}
async function showReport(id){
 try{const result=await get(scoped(`history/${id}`)),r=result.report;if(!r)throw new Error('There is no report for that lesson yet.');
  const target=r.concepts.find(c=>c.id===r.suggestedNext.conceptId);
  const summary=h('div','fd-report',h('p','fd-muted',`${result.subject??'Lesson'} · ${date(result.startedAt)}${result.source==='imported'?' · Parent import':''}`),
   h('div','fd-metrics',metric('Activities completed',r.activitiesCompleted.length,'tick'),metric('Hints requested',r.hintsUsed,'spark')),
   h('h3',null,'Concept evidence'),h('ul','fd-concepts',...r.concepts.map(c=>h('li',null,h('div',null,h('strong',null,c.name),h('small',null,`${c.independentActivities} independent · ${c.assistedActivities} with support${c.improvedWithSupport?' · improved with support':''}`)),h('span',`fd-pill ${c.status}`,badges[c.status])))),
   h('h3',null,'Activity support'),h('ul','fd-phase-list',...r.activitiesCompleted.map((a,i)=>h('li',null,h('span',null,`Activity ${i+1} · ${a.phase==='assess'?'Check':a.phase==='practice'?'Practice':'Introduction'}`),h('span',null,`${labels[a.evidence]} · ${a.hintsUsed} hints${a.highestHintLevel===4?' · Alternate view offered':''}`)))),
   h('div','fd-next',h('strong',null,'Suggested next step'),h('p',null,target?`${r.suggestedNext.kind==='practice_concept'?'Try another short activity on':'Try a new example of'} ${target.name}.`:'No next concept was recorded.')),
   h('p','fd-muted','These are observations from this lesson, not a measure of ability or mastery.'),btn('Download report JSON',()=>downloadJson(r,'page-to-lesson-learning-report.json'),'secondary'));
  modal(result.title,summary);
 }catch(error){modal('Learning report',h('p','fd-error',error.message));}
}
function metric(label,value,mark,tone='violet'){return h('div','fd-metric',h('span',`fd-metric-icon ${tone}`,icon(mark)),h('div',null,h('p',null,label),h('strong',null,String(value))));}
async function overview(){
 if(!child())return section('Your family at a glance','Create a profile to begin.',missingChild());
 const [data,notifications]=await Promise.all([get(scoped('dashboard')),get('notices')]);
 const demonstrated=data.concepts.filter(c=>c.status==='demonstrated').length;
 const conceptList=h('ul','fd-concepts',...data.concepts.slice(0,8).map(c=>h('li',null,h('div',null,h('strong',null,c.name),h('small',null,`${c.subject?`${c.subject} · `:''}${c.independent} independent · ${c.assisted} with support`)),h('span',`fd-pill ${c.status}`,badges[c.status]))));
 return h('div','fd-flow',
  h('div','fd-metrics',metric('Managed lessons started',data.totals.started,'book'),metric('Managed lessons completed',data.totals.completed,'tick','mint'),metric('Concepts demonstrated in reports',demonstrated,'spark','amber')),
  h('div','fd-two',section('Concept progress','Latest reported evidence by subject and concept. This is not a mastery rating.',data.concepts.length?conceptList:empty('No concept reports yet','Concept evidence will appear after a managed lesson or a report import.')),
   section('What to try next','A suggestion from the latest available report.',data.next?h('div','fd-next',h('span','fd-metric-icon amber',icon('arrow')),h('h3',null,data.next.name),h('p',null,data.next.kind==='practice_concept'?'Try another short activity on this idea.':'Try a different example of this idea.')):empty('No suggestion yet','Finish a lesson to see what might help next.'))),
  section('Recent lessons',`${data.totals.imported} parent-imported report${data.totals.imported===1?'':'s'} · separate from managed lesson totals.`,data.recent.length?h('ul','fd-history',...data.recent.map(rowHistory)):empty('No lessons yet','Start a managed lesson or import a real Page to Lesson learning report.',btn('Open learning history',()=>chooseTab('history'),'secondary')),btn('View history',()=>chooseTab('history'),'quiet')),
  notifications.items.length?section('Family updates','Only the updates you enabled.',h('ul','fd-phase-list',...notifications.items.slice(0,5).map(n=>h('li',null,h('span',null,n.kind==='lesson'?`Lesson completed${n.nickname?` · ${n.nickname}`:''}`:n.kind==='limit'?`Lesson limit reached${n.nickname?` · ${n.nickname}`:''}`:'Sandbox subscription updated'),h('small',null,`${date(n.at)} · ${time(n.at)}`))))):null);
}
function importModal(){
 const file=required(input('report','file'));file.accept='.json,application/json';
 modal('Import a learning report',h('div','fd-recovery',h('p',null,'Use the actual JSON from “Save learning report” at the end of a Page to Lesson lesson.'),form([group('Lesson title',required(input('title'))),group('Subject (optional)',input('subject')),group('Topic (optional)',input('topic')),group('Learning report JSON',file)],'Import report',async data=>{
  const selected=data.get('report');if(!selected?.size||selected.size>80*1024)throw new Error('Choose a learning report JSON file under 80 KB.');
  let report;try{report=JSON.parse(await selected.text());}catch{throw new Error('That file could not be read as JSON.');}
  await post(scoped('import'),{title:data.get('title'),subject:data.get('subject')||null,topic:data.get('topic')||null,report});dialog.close();await paint();
 })));
}
async function history(){
 if(!child())return section('Learning history',null,missingChild());
 const rows=await get(`${scoped('history')}?${new URLSearchParams(filter)}`);
 const toolbar=form([group('Find a lesson',input('q','search',filter.q)),group('Status',combo('status',[['all','All lessons'],['completed','Completed'],['unfinished','Unfinished']],filter.status)),group('Sort',combo('sort',[['new','Newest first'],['old','Oldest first']],filter.sort)),group('From date (India time)',input('from','date',filter.from)),group('To date (India time)',input('to','date',filter.to))],'Apply filters',async d=>{filter={...Object.fromEntries(d),page:0};await paint();});toolbar.classList.add('fd-filter');
 const pager=h('div','fd-actions',filter.page>0?btn('Previous page',()=>{filter.page--;void paint();},'secondary'):null,rows.more?btn('Next page',()=>{filter.page++;void paint();},'secondary'):null);
 return section('Learning history','Reports reflect what happened in a lesson, not a grade.',h('div','fd-flow',toolbar,rows.items.length?h('ul','fd-history',...rows.items.map(rowHistory)):empty('No matching lessons','Start a managed lesson, import a report, or change the filters.'),pager),btn('Import report',importModal,'secondary'));
}
function profiles(){
 return section('Child profiles','Nicknames are enough. No birthdays or contact details are needed.',children.length?h('div','fd-profiles',...children.map(p=>h('article','fd-child-card',h('span','fd-child-avatar',avatar[p.avatar]),h('h3',null,p.nickname),h('p',null,`Age: ${p.ageBand==='unset'?'Not set':p.ageBand} · ${p.language==='en'?'English':p.language==='hi'?'Hindi':'Lesson language'}`),p.childId?h('code','fd-pair-id',p.childId):null,h('p',null,p.deviceLinked?'Child device linked':'No child device linked'),h('p',null,p.paused?'Learning paused':p.consent?.action==='granted'?'Managed learning enabled':'Consent withdrawn'),
  h('div','fd-actions',p.deviceLinked?btn('Unlink device',()=>modal('Unlink this device?',h('div','fd-recovery',h('p',null,'The child device loses access. The Child ID, profile and existing reports stay in your dashboard.'),form([],'Confirm unlink',async()=>{await post(`children/${p.id}/unlink-device`,{});dialog.close();await refreshChildren();await paint();}))), 'secondary'):null,p.consent?.action==='granted'?btn('Reconnect device',()=>connectChild(p),'secondary'):null,btn('Edit profile',()=>profileModal(p),'secondary'),btn('Delete profile',()=>modal('Delete this child profile?',h('div','fd-recovery',h('p',null,`This permanently deletes ${p.nickname}’s profile and server-side lesson records.`),form([],'Delete profile and data',async()=>{await post(`children/${p.id}`,{},'DELETE');dialog.close();await refreshChildren();await paint();}))), 'danger'))))):empty('No child profiles yet','Connect a device or add a profile to track managed sessions.'),h('div','fd-actions',connectButton(),profileButton()));
}
function controls(){
 if(!child())return section('Usage controls',null,missingChild());
 const p=child();const daily=required(input('dailyLimit','number',p.dailyLimit));daily.min=1;daily.max=30;const minutes=required(input('sessionMinutes','number',p.sessionMinutes));minutes.min=5;minutes.max=90;
 return h('div','fd-two',section('Learning limits',`These settings apply when ${p.nickname} enters managed child mode.`,form([group('Lessons per day',daily),group('Minutes per session',minutes),tick('paused','Pause managed learning for this child',p.paused)],'Save limits',async d=>{
  await post(scoped('controls'),{dailyLimit:Number(d.get('dailyLimit')),sessionMinutes:Number(d.get('sessionMinutes')),paused:d.has('paused')},'PATCH');await refreshChildren();await paint();
 })),section('Today’s allowance','Daily limits reset at midnight India time.',h('div','fd-next',h('span','fd-metric-icon mint',icon('controls')),h('h3',null,`${p.usedToday} of ${p.effectiveLimit} lessons used`),h('p',null,'The lower of your family limit and your plan allowance applies. Anonymous learning on a different browser is not controlled here.'))));
}
async function privacy(){
 const s=session.profile,p=child();const audits=(await get('audit')).events;
 const auditCopy={account_created:'Account created',signed_in:'Signed in',password_recovered:'Password reset',consent_granted:'Consent recorded',consent_withdrawn:'Consent withdrawn',child_deleted:'Child profile deleted',profile_edited:'Child profile edited',controls_updated:'Usage controls changed',privacy_updated:'Privacy choices changed',report_imported:'Report imported',child_mode_started:'Child mode opened',sandbox_checkout:'Sandbox checkout opened',sandbox_plan_updated:'Sandbox plan changed',sandbox_payment_declined:'Sandbox payment declined',subscription_canceled:'Subscription cancellation requested',sessions_revoked:'Signed out across devices',device_linked:'Child device linked',device_unlinked:'Child device unlinked',device_reconnected:'Child device reconnected'};
 return h('div','fd-flow',h('div','fd-two',section('Parent account','Your email is used to sign in. Keep your offline recovery code private.',form([group('Your name',required(input('name','text',s.name))),h('p','fd-muted',s.email),group('Report retention',combo('retention',[['30','30 days'],['90','90 days'],['180','180 days']],String(s.retention))),tick('lesson','Show completed lesson updates',s.notifications.lesson),tick('limit','Show limit reached updates',s.notifications.limit),tick('plan','Show subscription updates',s.notifications.plan)],'Save privacy choices',async d=>{
  session=await post('settings',{name:d.get('name'),retention:Number(d.get('retention')),notifications:{lesson:d.has('lesson'),limit:d.has('limit'),plan:d.has('plan')}},'PATCH');await paint();
 })),section('Children’s data','Only a parent account can see family reports.',h('div','fd-data-note',h('p',null,'Managed learning stores lesson titles, dates and summaries. Photos, OCR text, card details and raw learning events are not stored in the family database. If an AI reader is enabled, the upload screen explains how it receives photos.'),h('p',null,'This is a fictional-profile sandbox. Checking the consent box does not verify a parent’s identity.'),p?h('div','fd-next',h('strong',null,`${p.nickname} · ${p.consent?.action==='granted'?'Consent recorded':'Consent withdrawn'}`),p.consent?h('p',null,`${date(p.consent.at)} · Sandbox parent declaration`):null,btn(p.consent?.action==='granted'?'Withdraw consent and erase reports':'Allow managed learning',()=>modal('Managed learning consent',h('div','fd-recovery',h('p',null,p.consent?.action==='granted'?'Managed access will stop, and existing server-side lessons and reports for this profile will be erased.':'Allow managed summaries for this fictional profile.'),form([],p.consent?.action==='granted'?'Withdraw and erase':'Record consent',async()=>{await post(scoped('consent'),{share:p.consent?.action!=='granted'});dialog.close();await refreshChildren();await paint();}))), 'secondary')):null))),
  section('Recent account changes','Security and privacy changes only. No raw player events.',audits.length?h('ul','fd-phase-list',...audits.slice(0,12).map(a=>h('li',null,h('span',null,auditCopy[a.action]||'Account updated'),h('small',null,`${date(a.at)} · ${time(a.at)}`)))):empty('No changes yet','Account changes will appear here.')),
  section('Sign out everywhere','End every parent sign-in and managed child session for this account.',btn('Sign out all devices',()=>modal('Sign out all devices?',form([],'Confirm sign out everywhere',async()=>{await post('sessions/revoke',{});usePreviewTab(null);session=null;children=[];current=null;auth='login';dialog.close();await paint();})), 'secondary')),
  section('Delete your account','Permanently removes your parent account, child profiles, and learning records.',btn('Delete account',()=>modal('Delete your account?',h('div','fd-recovery',h('p',null,'This action is permanent. It removes all your family learning records.'),form([group('Confirm your password',required(input('password','password')))],'Permanently delete account',async d=>{await post('account',{password:d.get('password')},'DELETE');usePreviewTab(null);session=null;children=[];current=null;auth='login';dialog.close();await paint();}))), 'danger')));
}
async function billing(){
 const b=await get('billing');const plan=b.subscription;
 async function choose(tier){
  try{selectedOrder=await post('billing/checkout',{plan:tier});modal('Simulated checkout',h('div','fd-recovery',h('p',null,`Switch to ${tier}. This is a simulation; no card, money, or merchant is involved.`),h('div','fd-actions',btn('Simulate approval',()=>void settle('paid'),'primary'),btn('Simulate decline',()=>void settle('failed'),'secondary'))));}catch(error){modal('Subscription',h('p','fd-error',error.message));}
 }
 async function settle(outcome){
  try{await post('billing/simulate',{orderId:selectedOrder.orderId,outcome});dialog.close();await refreshChildren();await paint();if(outcome==='failed')modal('Simulated payment declined',h('p',null,'Your plan did not change. No payment took place.'));}catch(error){modal('Checkout result',h('p','fd-error',error.message));}
 }
 return h('div','fd-flow',section('Your subscription','Sandbox only. No real payments or prices are configured.',h('div','fd-next',h('h3',null,`${plan.id.toUpperCase()} · ${plan.status==='ending'?'Ends at term end':plan.status==='expired'?'Previous plan expired':'Current plan'}`),h('p',null,plan.endsAt?`Current paid term ends ${date(plan.endsAt)}.`:'The free tier is available now.'),plan.endsAt&&plan.status!=='ending'?btn('Cancel at term end',()=>modal('Cancel subscription?',h('div','fd-recovery',h('p',null,'The sandbox plan stays active until its current term ends, then returns to Free.'),form([],'Confirm cancellation',async()=>{await post('billing/cancel',{});dialog.close();await paint();}))), 'secondary'):null)),
  section('Compare tiers','Proposed allowances, configurable on the server.',h('div','fd-profiles',...b.plans.map(x=>h('article',`fd-child-card ${x.id===plan.id?'current-plan':''}`,h('span','fd-eyebrow',x.id),h('h3',null,`${x.daily} lessons / day`),h('p',null,`Up to ${x.children} child profiles · per-child lesson allowance`),b.mode==='sandbox'&&x.id!=='free'&&x.id!==plan.id?btn(`Simulate ${x.id}`,()=>void choose(x.id),'secondary'):x.id===plan.id?h('span','fd-pill success','Current tier'):null)))));
}
const views={overview,history,profiles,controls,privacy,billing};
async function paint(){
 const ticket=++runId;if(!session){authScreen();return;}
 layoutHeader();
 const navigation=h('nav','fd-nav');navigation.setAttribute('aria-label','Dashboard');
 navigation.append(h('p','fd-nav-kicker','FAMILY SPACE'),...tabs.map(([id,label])=>{const b=btn(h('span','fd-nav-button',icon(id),label),()=>chooseTab(id),'nav');if(tab===id)b.setAttribute('aria-current','page');return b;}),h('div','fd-nav-footer',icon('privacy'),'Private family area'));
 const p=child();const chooser=combo('child',children.map(c=>[c.id,c.nickname]),current);chooser.onchange=()=>{current=chooser.value;filter.page=0;void paint();};
 const banner=h('div','fd-banner',h('div',null,h('span','fd-eyebrow','✦  FAMILY LEARNING'),h('h1',null,tab==='overview'?`Hi, ${session.profile.name}.`:tabs.find(([id])=>id===tab)[1]),h('p',null,tab==='overview'?'A practical look at learning, one lesson at a time.':'Your space to manage learning and privacy.')),
  p?h('div','fd-banner-actions',group('Viewing child',chooser),btn('Start child learning',launch,'primary')):h('div','fd-actions',connectButton(),profileButton()));
 const content=h('div','fd-flow',h('p','fd-loading','Loading family details…'));
 root.replaceChildren(h('div','fd-app',navigation,h('div','fd-main',h('div','fd-sandbox-row',h('span','fd-sandbox','SANDBOX'),h('span',null,inPreviewTab()?'Temporary parent session · sign in again after a reload':'Fictional profiles only · no real payments')),banner,content)));
 try{const next=await views[tab]();if(ticket===runId)content.replaceChildren(next);}
 catch(error){if(ticket!==runId)return;if(error.status===401){usePreviewTab(null);session=null;await paint();return;}content.replaceChildren(empty('Could not load this section',error.message,btn('Try again',()=>void paint(),'secondary')));}
}
refreshSession().catch(error=>root.replaceChildren(empty('Could not open the parent area',error.message,btn('Try again',()=>location.reload(),'secondary'))));

window.addEventListener('pagehide',()=>usePreviewTab(null));
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});

document.addEventListener('visibilitychange',()=>{if(document.hidden||!session)return;void get('me').then(data=>{if(!data.profile||data.profile.id!==session?.profile.id){dialog.close();usePreviewTab(null);session=null;children=[];current=null;void paint();}}).catch(()=>{});});
