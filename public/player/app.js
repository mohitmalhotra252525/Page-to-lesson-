import {managedPreparation,describeChildMode} from '../parent/managed.js?v=child-tab-1';
import {mountPlayer} from './player.js';
import {validateForPlay} from './launch.js?v=child-tab-1';
const get=id=>document.getElementById(id);
const welcome=get('pp-welcome'),area=get('pp-session'),file=get('plan-file'),message=get('pp-alert');
let session=null;let controller=null;
function status(text,failed=false){message.textContent=text;message.hidden=!text;message.classList.toggle('failure',failed);}
async function start(load,demo=false){
  controller?.abort();const mine=new AbortController();controller=mine;
  status('Checking the lesson…');
  try{
    const raw=await load(mine.signal);if(mine.signal.aborted)return;
    const validated=await validateForPlay(raw,mine.signal);
    const family=await managedPreparation(validated,mine.signal,{demo});
    if(mine.signal.aborted)return;
    session?.destroy();welcome.hidden=true;status('');session=mountPlayer(area,validated,{demo,...family});
  }catch(e){if(!mine.signal.aborted)status(e.message,true);}
}
const demo=()=>start(async signal=>{const response=await fetch('/player/demo.json',{signal});if(!response.ok)throw new Error('The test scene could not be loaded.');return response.json();},true);
get('demo-plan').onclick=demo;
get('open-plan').onclick=get('choose-plan').onclick=()=>file.click();
file.onchange=()=>{
  const selected=file.files[0];file.value='';if(!selected)return;
  if(selected.size>512*1024){status('Choose a lesson plan smaller than 512 KB.',true);return;}
  void start(async()=>{try{return JSON.parse(await selected.text());}catch{throw new Error('That file isn’t valid lesson JSON.');}});
};
if(new URLSearchParams(location.search).get('demo')==='1')void demo();
window.addEventListener('pagehide',e=>{if(!e.persisted){controller?.abort();session?.destroy();}});

describeChildMode();
