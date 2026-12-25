import {familyApi} from './api.js?v=child-tab-1';
import {hasPreviewPair,setPreviewChild} from './preview-child.js?v=child-tab-1';
import {setManaged} from './managed.js?v=child-tab-1';
const body=document.getElementById('pair-body'),alert=document.getElementById('pair-alert');
const h=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
const route=(action,data,wantChildFallback=false)=>familyApi(`child/pair/${action}`,data===undefined?{}:{method:'POST',data,wantChildFallback});
let details=null,busy=false,previewAllowed=false;
const issue=message=>{alert.textContent=message;alert.hidden=!message;};
function button(label,fn,style='primary'){
 const b=h('button',label);b.type='button';b.className=`fd-btn ${style}`;
 b.onclick=async()=>{if(busy)return;busy=true;issue('');body.setAttribute('aria-busy','true');for(const x of body.querySelectorAll('button'))x.disabled=true;try{await fn();}catch(error){issue(error.message);}finally{busy=false;body.setAttribute('aria-busy','false');for(const x of body.querySelectorAll('button'))x.disabled=false;}};return b;
}
function show(state){
 body.replaceChildren();body.setAttribute('aria-busy','false');
 if(state.state==='linked'){
  body.append(h('h2','You’re linked!'),h('p',`Child ID: ${state.childId}`),button('Continue to learning',async()=>{
   setPreviewChild('grant',null);
   const useTab=previewAllowed&&hasPreviewPair();let response=await route('activate',{},useTab);
   if(useTab&&response.tabChild)setPreviewChild('grant',response.tabChild,response.tabExpiresAt);
   let context=await familyApi('child/context');
   if(!context.managed&&previewAllowed&&!useTab){response=await route('activate',{},true);
    if(setPreviewChild('grant',response.tabChild,response.tabExpiresAt))context=await familyApi('child/context');
   }
   if(!context.managed)throw new Error('This browser did not keep the learning session. Open Page to Lesson in a browser that allows cookies.');
   setManaged(true);location.assign('/?family=1');
  }));return;
 }
 if(state.state==='pending'){
  const id=h('code',`Child ID: ${state.childId}`);id.className='fd-pair-id';body.append(id);
  if(details?.childId===state.childId){
   const code=h('code',`Pairing code: ${details.code}`);code.className='fd-pair-id';body.append(code,h('p','Show both to your parent privately. In Parents, choose “Connect a child.” The pairing code works once and expires after 15 minutes.'));
  }else body.append(h('p','If you didn’t save the code, make a new one. Your Child ID stays the same while the request is pending.'));
  body.append(button('Check if my parent connected',check),button('Make a new pairing code',generate,'secondary'));return;
 }
 body.append(button('Create my Child ID',generate));
}
async function check(){const state=await route('status');previewAllowed=state.previewChildSession===true;if(state.state==='none'){details=null;setPreviewChild('pair',null);}show(state);}
async function generate(){
 const {tabDevice,...showable}=await route('generate',{},previewAllowed);details=showable;
 let state=await route('status');
 if(state.childId!==details.childId&&tabDevice&&setPreviewChild('pair',tabDevice,Date.now()+3600000))state=await route('status');
 if(state.childId!==details.childId){details=null;throw new Error('This browser did not keep the device cookie. Open Page to Lesson in a browser that allows cookies, then try again.');}
 show(state);
}
check().catch(error=>{show({state:'none'});issue(error.message);});
