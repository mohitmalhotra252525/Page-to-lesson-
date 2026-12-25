import {familyApi} from './api.js?v=child-tab-1';
import {newSessionId,prepareProgress} from '../teacher/progress.js';
const MODE='pagepal.managed';
const remember=value=>{try{if(value)sessionStorage.setItem(MODE,'1');else sessionStorage.removeItem(MODE);}catch{}};
export const knownManaged=()=>{try{return sessionStorage.getItem(MODE)==='1'||new URLSearchParams(location.search).get('family')==='1';}catch{return false;}};
export async function context(signal){
 try{const c=await familyApi('child/context',{signal});if(!c.managed&&knownManaged())throw new Error('Ask your parent to open managed learning again.');remember(c.managed);return c;}
 catch(e){if(e.name==='AbortError')throw e;if(e.code==='network'&&!knownManaged())return{managed:false};throw e;}
}
export async function managedPreparation(plan,signal,{demo=false}={}){
 const c=await context(signal);
 if(demo&&c.managed)throw new Error('The sample is not recorded in managed learning. Open a lesson plan file or return to the photo reader.');
 const progressData=await prepareProgress(plan,{local:!c.managed});
 if(!c.managed)return{progressData,managed:null};
 let playerKey=newSessionId(), started=null, pause=null;
 const metadata={fingerprint:progressData.lessonId,title:plan.lesson.title,subject:plan.subject,topic:plan.topic};
 async function begin(id){
  const next=await familyApi('child/start',{method:'POST',data:{playerKey:id,...metadata},signal});
  playerKey=id;started=next;pause=null;return next;
 }
 await begin(playerKey);
 return {progressData,managed:{nickname:c.profile.nickname,sessionId:playerKey,begin,
  status(){return pause||(started?.expiresAt<=Date.now()&&started.status!=='completed'?'Your session has ended. Ask your parent when you can try again.':null);},
  async check(){
   try{started=await familyApi('child/check',{method:'POST',data:{playerKey},signal});pause=null;}
   catch(e){if(e.name==='AbortError')return;pause=e.code==='network'?'Reconnect to check your family settings. Your work is still here.':e.message;}
   return this.status();
  },
  complete(report){return familyApi('child/complete',{method:'POST',data:report,signal});},
 }};
}
export function setManaged(value){remember(value);}
export function describeChildMode(onProfile){
 const el=document.getElementById('managed-info');if(!el)return;
 if(new URLSearchParams(location.search).get('family')==='1')remember(true);
 const player=document.getElementById('home-player');
 if(knownManaged()&&player)player.href='/play';
 context().then(c=>{if(c.managed){onProfile?.(c.profile);if(player)player.href='/play';el.textContent=`Learning as ${c.profile.nickname}. Family limits apply to managed lessons.`;el.hidden=false;}}).catch(error=>{el.textContent=error.message;el.hidden=false;});
}
