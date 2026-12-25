const prefix='pagepal.progress.v1:';
const ttl=7*24*60*60*1000;
const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('');
export function newSessionId(){
  if(globalThis.crypto?.getRandomValues)return `session_${hex(crypto.getRandomValues(new Uint8Array(16)))}`;
  return `session_${Math.floor(Date.now()).toString(16).padStart(32,'0')}`;
}
export async function lessonFingerprint(plan){
  if(!globalThis.crypto?.subtle)return null;
  try{return `lesson_${hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(plan)))))}`;}catch{return null;}
}
export function progressStore(storage,lessonId,now=Date.now){
  let revision=null;
  const key=lessonId&&prefix+lessonId;
  const read=k=>{
    const raw=storage.getItem(k);
    if(!raw)return null;
    let value;
    try{ if(raw.length>48000)throw new Error();value=JSON.parse(raw); }catch{storage.removeItem(k);return null;}
    if(value?.version!==1||!Number.isFinite(value.expiresAt)||value.expiresAt<=now()||!Number.isInteger(value.revision)||value.revision<1||!/^session_[a-f0-9]{32}$/.test(value.sessionId)||!Array.isArray(value.activities)||value.activities.length>7||!Number.isInteger(value.index)||typeof value.coach!=='object'){
      storage.removeItem(k);return null;
    }
    return value;
  };
  function clearExpired(overLimit=false){
    const keys=[];
    for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(prefix))keys.push(k);}
    const items=keys.map(k=>[k,read(k)]).filter(([,v])=>v).sort((a,b)=>b[1].expiresAt-a[1].expiresAt);
    if(overLimit){let remaining=3;for(const [k] of items){if(k===key)continue;if(remaining-->0)continue;storage.removeItem(k);}}
  }
  return {
    load(){if(!storage||!key)return null;try{clearExpired();const value=read(key);revision=value?.revision??null;return value;}catch{return null;}},
    write(checkpoint){
      if(!storage||!key)return 'unavailable';
      try{
        const current=read(key);
        if((current?.revision??null)!==revision)return 'conflict';
        const next=(revision??0)+1;
        const serialized=JSON.stringify({...checkpoint,version:1,revision:next,expiresAt:now()+ttl});
        if(serialized.length>48000)return 'unavailable';
        storage.setItem(key,serialized);revision=next;clearExpired(true);return 'saved';
      }catch{return 'unavailable';}
    },
    forget(){if(!storage||!key)return false;try{storage.removeItem(key);revision=null;return true;}catch{return false;}},
  };
}
export async function prepareProgress(plan,{local=true}={}){
  const lessonId=await lessonFingerprint(plan);
  let storage=null;
  try{if(local)storage=globalThis.localStorage;}catch{}
  const store=progressStore(storage,lessonId);
  return {lessonId,store,saved:store.load()};
}
