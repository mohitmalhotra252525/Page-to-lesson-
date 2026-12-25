import * as shape from './contracts.js';
import {parsedCookie,limiter,digest} from './auth.js';
import {FamilyError} from './service.js';
const parentCookie='pagepal_guardian',childCookie='pagepal_managed',pairCookie='pagepal_pair';
const UUID='([a-f0-9-]{36})';
const childRoute=new RegExp(`^/api/parent/children/${UUID}(?:/(controls|consent|switch|dashboard|history|import|unlink-device|reconnect-device))?$`);
const lessonRoute=new RegExp(`^/api/parent/children/${UUID}/history/${UUID}$`);
const reject=(status,message,code)=>{throw new FamilyError(status,message,code);};
const json=(schema,data)=>{const parsed=schema.safeParse(data);if(!parsed.success)reject(400,'Check the details and try again.','invalid_input');return parsed.data;};
export function familyRouter(service,env=process.env){
 const rate=limiter(service?.clock??Date.now);let jobs=0;
 // Behind the preview proxy, HTTPS is forwarded. Production deployments can force secure cookies.
 const secure=req=>env.PAGEPAL_SECURE_COOKIES==='1'||!!req.socket.encrypted||env.PAGEPAL_TRUST_PROXY==='1'&&req.headers['x-forwarded-proto']?.split(',')[0].trim()==='https';
 // The sandbox can opt into browser-partitioned cookies for a cross-site preview iframe.
 const embedded=req=>service?.mode==='sandbox'&&env.PAGEPAL_EMBEDDED_COOKIES==='1'&&secure(req);
 const childPreview=req=>embedded(req)&&env.PAGEPAL_PREVIEW_CHILD_SESSION==='1';
 const previewSecret=(req,key)=>childPreview(req)&&typeof req.headers[key]==='string'&&/^[a-f0-9]{64}$/.test(req.headers[key])?req.headers[key]:null;
 const allowTabSession=req=>embedded(req)&&env.PAGEPAL_PREVIEW_MEMORY_SESSION==='1';
 const cookies=(req,res,items)=>res.setHeader('Set-Cookie',items.map(([name,value,ms])=>`${name}=${value}; HttpOnly; ${embedded(req)?'SameSite=None; Secure; Partitioned':`SameSite=Strict${secure(req)?'; Secure':''}`}; Path=/; Max-Age=${Math.floor(ms/1000)}`));
 function csrf(req){
  if(req.headers['x-pagepal-intent']!=='1'||req.headers['sec-fetch-site']==='cross-site')reject(403,'Open Page to Lesson directly to continue.','csrf');
  const origin=req.headers.origin;
  if(origin){
   try{
    const location=new URL(origin);const forwarded=env.PAGEPAL_TRUST_PROXY==='1'?req.headers['x-forwarded-host']?.split(',')[0].trim():null;
    if(!['http:','https:'].includes(location.protocol)||location.host!==req.headers.host&&location.host!==forwarded)throw new Error();
   }catch{reject(403,'Open Page to Lesson directly to continue.','csrf');}
  }
 }
 async function parse(req,body){
  csrf(req);
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))reject(415,'Send a Page to Lesson JSON request.');
  const raw=await body(req,96*1024);let result;
  try{result=JSON.parse(raw.toString('utf8'));}catch{reject(400,'Could not read that request.');}
  return result;
 }
 async function authWork(req,action,data,work){
  const id=req.socket.remoteAddress??'unknown';
  if(!rate(`${action}:ip:${id}`,36,15*60000)||!rate(`${action}:email:${digest(data.email)}`,9,15*60000)||jobs>=4)reject(429,'Too many attempts. Wait a few minutes and try again.','rate_limit');
  jobs++;
  try{return await work();}finally{jobs--;}
 }
 function requireParent(raw){const p=service.lookup(raw);if(!p)reject(401,'Sign in to the parent area first.','sign_in');return p;}
 const oldToken=req=>parsedCookie(req,parentCookie),kidToken=req=>previewSecret(req,'x-pagepal-child-tab')??parsedCookie(req,childCookie);
 return {
  guardLegacy(req){
   const raw=kidToken(req);if(!raw){if(req.headers['x-pagepal-managed']==='1')reject(401,'Ask your parent to open managed learning.','managed_required');return;}
   csrf(req);
   if(!service)reject(503,'Managed learning is unavailable right now.','managed_unavailable');
   return service.grant(raw);
  },
  matches:path=>path.startsWith('/api/parent/')||path.startsWith('/api/child/'),
  async run(req,res,url,body,send){
   const path=url.pathname;const method=req.method;
   const cToken=kidToken(req),pCookie=oldToken(req);
   const tabHeader=req.headers['x-pagepal-tab-session'];
   const inTab=allowTabSession(req)&&typeof tabHeader==='string'&&/^[a-f0-9]{64}$/.test(tabHeader);
   const pToken=inTab?tabHeader:pCookie;
   const parent=()=>{
    if(inTab&&!service.lookup(pToken,{maxAge:3600000}))reject(401,'This preview session ended. Sign in again.','sign_in');
    return requireParent(pToken);
   };
   if(path==='/api/child/context'&&method==='GET'&&!cToken)return send(200,{managed:false});
   if(req.headers['sec-fetch-site']==='cross-site'){req.resume();reject(403,'Open Page to Lesson directly to continue.','csrf');}
   if(!service){req.resume();return send(503,{error:'Family tools are unavailable right now.',code:'family_unavailable'});}
   service.sweep();
   const tabDevice=previewSecret(req,'x-pagepal-pair-tab');
   const device=tabDevice??parsedCookie(req,pairCookie);
   const offerChildTab=childPreview(req)&&req.headers['x-pagepal-preview-child']==='1';
   if(path==='/api/child/pair/status'&&method==='GET')return send(200,{...service.pairStatus(device,!!tabDevice),...(childPreview(req)?{previewChildSession:true}:{})});
   if(path==='/api/child/pair/generate'&&method==='POST'){
    json(shape.empty,await parse(req,body));
    if(!rate(`pair-create:${req.socket.remoteAddress??'unknown'}`,24,15*60000))reject(429,'Too many codes requested. Try again in a few minutes.','rate_limit');
    const {secret,...output}=service.generatePair(device,!!tabDevice);
    cookies(req,res,[[pairCookie,secret,service.deviceTtl]]);return send(201,{...output,...(offerChildTab?{tabDevice:secret}:{})});
   }
   if(path==='/api/child/pair/activate'&&method==='POST'){
    json(shape.empty,await parse(req,body));const {secret,deviceMaxAge,grantExpires}=service.startPaired(device,cToken,pCookie,{previewDevice:!!tabDevice,shortGrant:offerChildTab});
    cookies(req,res,[[pairCookie,device,deviceMaxAge],[childCookie,secret,Math.min(offerChildTab?3600000:service.childTtl,deviceMaxAge)],[parentCookie,'',0]]);
    return send(200,{managed:true,...(offerChildTab?{tabChild:secret,tabExpiresAt:grantExpires}:{})});
   }
   if(path.startsWith('/api/child/')){
    if(!cToken)reject(401,'Ask your parent to open managed learning.','managed_required');
    const g=service.grant(cToken);
    if(path==='/api/child/context'&&method==='GET')return send(200,service.childInfo(g));
    if(method==='POST'){
     const data=await parse(req,body);const latest=service.grant(cToken);
     if(path==='/api/child/start')return send(200,service.start(latest,json(shape.sessionStart,data)));
     if(path==='/api/child/check')return send(200,service.check(latest,json(shape.sessionState,data).playerKey));
     if(path==='/api/child/complete')return send(200,service.complete(latest,json(shape.report,data)));
    }
    req.resume();return send(404,{error:'That family route is not available.'});
   }
   for(const route of ['register','login','recover'])if(path===`/api/parent/${route}`&&method==='POST'){
    const input=json(shape[route],await parse(req,body));const out=await authWork(req,route,input,()=>service[route](input,pToken,cToken));
    cookies(req,res,[[parentCookie,out.token,service.parentTtl],[childCookie,'',0]]);
    const {token,...safe}=out;
    if(allowTabSession(req)&&req.headers['x-pagepal-preview-fallback']==='1')safe.tabSession=token;
    return send(route==='register'?201:200,safe);
   }
   if(path==='/api/parent/logout'&&method==='POST'){
    json(shape.empty,await parse(req,body));service.killSession(pToken);
    cookies(req,res,[[parentCookie,'',0]]);return send(200,{signedOut:true});
   }
   if(path==='/api/parent/me'&&method==='GET'){const p=service.lookup(pToken,inTab?{maxAge:3600000}:undefined);return send(200,{...(p?service.identity(p):{profile:null,mode:'sandbox'}),embeddedSignIn:!!embedded(req),previewMemorySignIn:!!allowTabSession(req)});}
   let p;
   try{p=parent();}catch(e){req.resume();throw e;}
   if(method==='GET'){
    if(path==='/api/parent/children')return send(200,{children:service.list(p)});
    if(path==='/api/parent/billing')return send(200,service.billing(p));
    if(path==='/api/parent/audit')return send(200,{events:service.auditLog(p)});
    if(path==='/api/parent/notices')return send(200,{items:service.notifications(p)});
    const selected=path.match(childRoute), detail=path.match(lessonRoute);
    if(detail)return send(200,service.detail(p,detail[1],detail[2]));
    if(selected?.[2]==='dashboard')return send(200,service.dashboard(p,selected[1]));
    if(selected?.[2]==='history')return send(200,service.history(p,selected[1],url.searchParams));
   }
   if(['POST','PATCH','DELETE'].includes(method)){
    const data=await parse(req,body);p=parent();
    const limitPair=()=>{if(!rate(`pair-claim:${p.id}`,10,15*60000)||!rate(`pair-ip:${req.socket.remoteAddress??'unknown'}`,60,15*60000))reject(429,'Too many attempts. Try again in a few minutes.','rate_limit');};
    if(method==='POST'&&path==='/api/parent/children/connect'){
     limitPair();
     return send(201,service.claimPair(p,json(shape.pairClaim,data),device));
    }
    if(method==='POST'&&path==='/api/parent/children')return send(201,service.create(p,json(shape.childCreate,data)));
    if(method==='PATCH'&&path==='/api/parent/settings')return send(200,service.settings(p,json(shape.settings,data)));
    if(method==='DELETE'&&path==='/api/parent/account'){
     const {password}=json(shape.deleting,data);
     const out=await authWork(req,'erase',{email:p.email},()=>service.deleteAccount(p,password));
     cookies(req,res,[[parentCookie,'',0],[childCookie,'',0]]);return send(200,out);
    }
    if(method==='POST'&&path==='/api/parent/sessions/revoke'){
     json(shape.empty,data);const output=service.revokeAll(p);cookies(req,res,[[parentCookie,'',0],[childCookie,'',0]]);return send(200,output);
    }
    if(method==='POST'&&path==='/api/parent/billing/checkout')return send(200,service.checkout(p,json(shape.checkout,data).plan));
    if(method==='POST'&&path==='/api/parent/billing/simulate'){const {orderId,outcome}=json(shape.simulate,data);return send(200,service.simulate(p,orderId,outcome));}
    if(method==='POST'&&path==='/api/parent/billing/cancel'){json(shape.empty,data);return send(200,service.cancel(p));}
    const match=path.match(childRoute);
    if(match){
     const [,id,action]=match;
     if(!action&&method==='PATCH')return send(200,service.edit(p,id,json(shape.childEdit,data)));
     if(!action&&method==='DELETE'){json(shape.empty,data);return send(200,service.remove(p,id));}
     if(action==='controls'&&method==='PATCH')return send(200,service.controls(p,id,json(shape.controls,data)));
     if(action==='consent'&&method==='POST')return send(200,service.consent(p,id,json(shape.consent,data).share));
     if(action==='reconnect-device'&&method==='POST'){limitPair();return send(200,service.reconnectPair(p,id,json(shape.pairReconnect,data),device));}
     if(action==='unlink-device'&&method==='POST'){json(shape.empty,data);return send(200,service.unlinkPair(p,id));}
     if(action==='import'&&method==='POST')return send(200,service.import(p,id,json(shape.imported,data)));
     if(action==='switch'&&method==='POST'){
      json(shape.empty,data);if(inTab)reject(409,'Starting child learning requires cookies. Preview tab sign-in supports the parent dashboard only.','child_cookie_required');
      const raw=service.switch(p,id,pToken,cToken);
      cookies(req,res,[[childCookie,raw,service.childTtl],[parentCookie,'',0]]);return send(200,{managed:true});
     }
    }
   }
   req.resume();return send(404,{error:'That family route is not available.'});
  },
 };
}
