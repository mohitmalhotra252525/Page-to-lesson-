import {previewChildHeaders} from '../parent/preview-child.js?v=child-tab-1';
import {managedPreparation,knownManaged} from '../parent/managed.js?v=child-tab-1';
import {mountPlayer,h,button} from './player.js';

export async function validateForPlay(plan,signal) {
  let response;
  try{response=await fetch('/api/player/validate',{method:'POST',headers:{'Content-Type':'application/json','X-PagePal-Intent':'1',...previewChildHeaders(),...(knownManaged()?{'X-PagePal-Managed':'1'}:{})},body:JSON.stringify(plan),signal});}
  catch(error){if(error.name==='AbortError')throw error;throw new Error('Couldn’t check the lesson. Check your connection and try again.');}
  const payload=await response.json().catch(()=>null);
  if(!response.ok||!payload)throw new Error(payload?.error||'This lesson couldn’t be opened.');
  return payload;
}
export function openLesson(plan) {
  const dialog=h('dialog','pp-dialog');
  dialog.setAttribute('aria-label','Lesson player');
  const content=h('div','pp-dialog-content');dialog.append(content);document.body.append(dialog);
  const abort=new AbortController();let mounted=null;
  const close=()=>dialog.close();
  const loading=h('p','pp-loading','Checking the scene…');loading.setAttribute('role','status');
  content.append(loading,button('Close player',close));
  dialog.addEventListener('close',()=>{abort.abort();mounted?.destroy();dialog.remove();},{once:true});
  dialog.showModal();
  void (async()=>{
    try{const validated=await validateForPlay(plan,abort.signal);const family=await managedPreparation(validated,abort.signal);if(dialog.open)mounted=mountPlayer(content,validated,{onClose:close,...family});}
    catch(e){if(!dialog.open)return;const failure=h('p','pp-loading',e.message);failure.setAttribute('role','alert');content.replaceChildren(failure,button('Close player',close));}
  })();
}
