import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { SafeError } from './images.js';

const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
const minute=60_000, day=86_400_000;
const operationNames=new Set(['vision_quality','vision_understanding','educational_intent','ocr','lesson_planning','lesson_request','adaptive_teaching','upload','clarification','security','api']);
const outcomeNames=new Set(['ok','rejected','upstream_error','error','timeout','unavailable','retry','limit']);
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().filter(k=>value[k]!==undefined).map(k=>[k,canonical(value[k])])):value;
const configInt=(env,k,defaultValue,max)=>{
 const v=Number(env[k]??defaultValue);if(!Number.isInteger(v)||v<1||v>max)throw new Error(`Invalid staging limit: ${k}`);return v;
};
export function staging(env,clock=Date.now){
 if(env.PAGEPAL_PHASE7!=='1')return null;
 const secret=env.PAGEPAL_STAGE_SECRET;
 if(typeof secret!=='string'||secret.length<32)throw new Error('Staging requires a strong server-only PAGEPAL_STAGE_SECRET');
 if(env.PAGEPAL_STAGE_TLS==='1'&&(!env.PAGEPAL_STAGE_ACCESS||env.PAGEPAL_STAGE_ACCESS.length<24))throw new Error('HTTPS staging requires a private access password');
 const maxDay=configInt(env,'PAGEPAL_STAGE_DAILY_REQUESTS',80,5000);
 const maxSession=configInt(env,'PAGEPAL_STAGE_SESSION_REQUESTS',12,500);
 const maxChild=configInt(env,'PAGEPAL_STAGE_CHILD_REQUESTS',12,500);
 const maxParent=configInt(env,'PAGEPAL_STAGE_PARENT_REQUESTS',24,2000);
 const maxMinute=configInt(env,'PAGEPAL_STAGE_MINUTE_REQUESTS',8,500);
 const money=env.PAGEPAL_STAGE_DAILY_LIST_PRICE_USD===undefined?null:Number(env.PAGEPAL_STAGE_DAILY_LIST_PRICE_USD);
 const ratedModel=env.PAGEPAL_AI_PROVIDER==='anthropic'&&(env.PAGEPAL_TEACHING_PROVIDER||env.PAGEPAL_AI_PROVIDER)==='anthropic'&&(env.ANTHROPIC_MODEL||'claude-haiku-5-5')==='claude-haiku-5-5';
 if(money!==null&&(!Number.isFinite(money)||money<=0||!ratedModel))throw new Error('The staging price guard requires a positive budget and the supported Anthropic model');
 let date=-1,window=-1,minuteCalls=0,total=0,metered=0,meterUnknown=false;const counts=new Map(),flight=new Map();
 const mac=(...parts)=>createHmac('sha256',secret).update(JSON.stringify(parts)).digest('base64url');
 const rollover=()=>{const d=Math.floor(clock()/day);if(date!==d){date=d;total=0;metered=0;meterUnknown=false;counts.clear();}};
 const log=(operation,outcome,ms,tokens)=>{
   if(!operationNames.has(operation)||!outcomeNames.has(outcome))return;
   const record={component:'stage',operation,outcome};
   if(Number.isFinite(ms))record.ms=Math.max(0,Math.round(ms));
   for(const key of ['inputTokens','outputTokens','cachedInputTokens','cacheWriteTokens'])if(Number.isSafeInteger(tokens?.[key])&&tokens[key]>=0)record[key]=tokens[key];
   // This is public list-price arithmetic on actual provider tokens, not an invoice.
   // Unknown cache-write tiers or unmetered provider replies do not become $0.
   if(ratedModel&&['vision_quality','vision_understanding','lesson_planning'].includes(operation)&&(tokens||outcome==='timeout'||outcome==='upstream_error')){
    rollover();
    if(record.inputTokens!==undefined&&record.outputTokens!==undefined&&!record.cacheWriteTokens){
     const high=record.inputTokens+(record.cachedInputTokens??0)>100000;
     const price=(record.inputTokens*(high ? .50 : .10)+record.outputTokens*(high ? 2.50 : .50)+(record.cachedInputTokens??0)*(high ? .05 : .01))/1e6;
     metered+=price;record.listPriceUsd=Number(price.toFixed(8));
    }else if(money!==null)meterUnknown=true;
   }
   if(env.PAGEPAL_STAGE_MONITOR==='1')console.log(JSON.stringify(record));
 };
 const reject=(status,message)=>{throw new SafeError(status,message);};
 function access(req,res){
   if(env.PAGEPAL_STAGE_PAUSED==='1')reject(503,'Learning access is paused right now. Please check with your pilot contact.');
   if(env.PAGEPAL_STAGE_ACCESS){
    const expected=`Basic ${Buffer.from(`pilot:${env.PAGEPAL_STAGE_ACCESS}`).toString('base64')}`;
    if(!equal(req.headers.authorization??'',expected)){
     log('security','rejected');res.setHeader('WWW-Authenticate','Basic realm="Private learning staging"');
     reject(401,'This is a private test. Ask your pilot contact for access.');
    }
   }
 }
 function session(req,res){
   const cookie=req.headers.cookie?.split(';').map(x=>x.trim()).find(x=>x.startsWith('ptl_stage='))?.slice('ptl_stage='.length)??'';
   const [id,time,tag]=cookie.split('.');const t=Number(time);
   if(/^[A-Za-z0-9_-]{24}$/.test(id)&&t>clock()&&t<=clock()+day&&tag&&equal(tag,mac('session',id,time)))return id;
   const fresh=randomBytes(18).toString('base64url'),expires=String(clock()+day);
   res.setHeader('Set-Cookie',`ptl_stage=${fresh}.${expires}.${mac('session',fresh,expires)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=86400${env.PAGEPAL_STAGE_TLS==='1'?'; Secure':''}`);
   return fresh;
 }
 const ticket=(scope,id,value)=>{const expires=clock()+30*minute;return `${expires}.${mac(scope,id,expires,canonical(value))}`;};
 function verify(scope,id,value,ticketValue){
   const [expiry,tag]=String(ticketValue??'').split('.');const expires=Number(expiry);
   if(!tag||!Number.isSafeInteger(expires)||expires<=clock()||!equal(tag,mac(scope,id,expires,canonical(value)))){
     log('security','rejected');reject(409,'This scan has expired or changed. Please read your photos again.');
   }
 }
 function charge(id,managed){
   rollover();const m=Math.floor(clock()/minute);
   if(money!==null&&(meterUnknown||metered>=money)){log('api','limit');reject(429,'The reading budget is paused. Please try again later.');}
   if(window!==m){window=m;minuteCalls=0;}
   const keys=[[mac('session-budget',id),maxSession]];
   if(managed?.child?.id)keys.push([mac('child-budget',managed.child.id),maxChild]);
   if(managed?.parent?.id)keys.push([mac('parent-budget',managed.parent.id),maxParent]);
   if(total>=maxDay||minuteCalls>=maxMinute||keys.some(([key,limit])=>(counts.get(key)??0)>=limit)){
     log('api','limit');reject(429,'The reading limit has been reached. Please try again later.');
   }
   total++;minuteCalls++;for(const [key] of keys)counts.set(key,(counts.get(key)??0)+1);
 }
 async function run(op,id,dedupe,managed,fn){
   const k=mac(op,id,dedupe);
   if(flight.has(k))return flight.get(k);
   charge(id,managed);
   const promise=(async()=>{const start=performance.now();try{const value=await fn();log(op,'ok',performance.now()-start);return value;}
     catch(e){log(op,e.status===502?'upstream_error':e.status===503?'unavailable':'error',performance.now()-start);throw e;}})();
   flight.set(k,promise);
   try{return await promise;}finally{flight.delete(k);}
 }
 return {access,session,ticket,verify,run,log,paused:env.PAGEPAL_STAGE_PAUSED==='1'};
}

// A Git push can create the first Preview before its secrets have been set.
// This named staging branch must never silently fall back to the legacy app.
export function previewSetupIssue(env){
 if(env.VERCEL_GIT_COMMIT_REF!=='phase-7-staging')return null;
 if(env.VERCEL_ENV!=='preview')return {error:'This branch is for a protected Preview only.'};
 const checks=[
  ['PAGEPAL_PHASE7',env.PAGEPAL_PHASE7==='1','Set the value to 1.'],
  ['PAGEPAL_STAGE_TLS',env.PAGEPAL_STAGE_TLS==='1','Set the value to 1.'],
  ['PAGEPAL_STAGE_SECRET',(env.PAGEPAL_STAGE_SECRET??'').length>=32,'Set a random secret of at least 32 characters.'],
  ['PAGEPAL_STAGE_ACCESS',(env.PAGEPAL_STAGE_ACCESS??'').length>=24,'Set a different random password of at least 24 characters.'],
 ];
 const check=checks.filter(([,valid])=>!valid).map(([variable,,hint])=>({variable,hint}));
 return check.length?{error:'Protected Preview setup is not complete yet.',check}:null;
}

// Static diagnostics for the authenticated Preview. Never return an env value
// or attempt an Anthropic call from the capabilities route.
export function previewVisionChecks(env){
 const check=[];
 if(env.PAGEPAL_AI_PROVIDER!=='anthropic')check.push({variable:'PAGEPAL_AI_PROVIDER',hint:'Set exactly anthropic, without quotes or spaces.'});
 if(!env.ANTHROPIC_API_KEY?.trim())check.push({variable:'ANTHROPIC_API_KEY',hint:'Save a fresh key as Sensitive for this Preview branch.'});
 else if(env.ANTHROPIC_API_KEY!==env.ANTHROPIC_API_KEY.trim())check.push({variable:'ANTHROPIC_API_KEY',hint:'Replace the value without surrounding spaces or line breaks.'});
 return check;
}
