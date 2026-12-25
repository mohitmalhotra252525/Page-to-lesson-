// Sandbox-only short-lived credentials. Session storage is needed to move from Join to the player in the same tab.
const name=kind=>`pagepal.preview.child.${kind}`;
function read(kind){try{
 const entry=JSON.parse(sessionStorage.getItem(name(kind))??'null');
 return entry&&entry.until>Date.now()&&/^[a-f0-9]{64}$/.test(entry.value)?entry.value:null;
}catch{return null;}}
export function setPreviewChild(kind,value,expiresAt){
 try{
  if(!value){sessionStorage.removeItem(name(kind));return true;}
  if(!/^[a-f0-9]{64}$/.test(value)||!Number.isFinite(expiresAt)||expiresAt<=Date.now())return false;
  sessionStorage.setItem(name(kind),JSON.stringify({value,until:expiresAt}));return read(kind)===value;
 }catch{return false;}
}
export const hasPreviewPair=()=>Boolean(read('pair'));
export function previewChildHeaders({pair=false}={}){
 const token=read('grant'),device=pair?read('pair'):null;
 return {...(token?{'X-PagePal-Child-Tab':token}:{}),...(device?{'X-PagePal-Pair-Tab':device}:{})};
}
