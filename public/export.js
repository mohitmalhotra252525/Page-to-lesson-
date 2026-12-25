// The Android host sends a port to the trusted, top-level origin; browsers use a local Blob instead.
let androidExport=null;
window.addEventListener('message',event=>{
  if(window.top===window&&event.data==='pagepal-export-port'&&!event.source&&event.ports.length===1){androidExport?.close();androidExport=event.ports[0];}
});
export function downloadJson(data,filename){
  const json=JSON.stringify(data,null,2);
  if(androidExport){androidExport.postMessage(JSON.stringify({filename,json}));return;}
  const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
