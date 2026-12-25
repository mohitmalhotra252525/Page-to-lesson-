import {previewChildHeaders} from './preview-child.js?v=child-tab-1';
export class RequestError extends Error{constructor(message,code,status){super(message);this.code=code;this.status=status;}}
let previewToken=null;
export const inPreviewTab=()=>Boolean(previewToken);
export function usePreviewTab(token){previewToken=typeof token==='string'?token:null;}
export async function familyApi(path,{method='GET',data,signal,wantPreviewFallback=false,wantChildFallback=false}={}){
 const options={method,signal,credentials:'same-origin',cache:'no-store'};
 if(method!=='GET'){options.headers={'Content-Type':'application/json','X-PagePal-Intent':'1'};options.body=JSON.stringify(data??{});}
 if(path.startsWith('parent/')&&previewToken)(options.headers??={})['X-PagePal-Tab-Session']=previewToken;
 if(wantPreviewFallback&&/^parent\/(login|register|recover)$/.test(path))(options.headers??={})['X-PagePal-Preview-Fallback']='1';
 if(path.startsWith('child/')||/^parent\/(login|register|recover)$/.test(path))Object.assign(options.headers??={},previewChildHeaders({pair:path.startsWith('child/pair/')}));
 if(wantChildFallback&&/^child\/pair\/(generate|activate)$/.test(path))(options.headers??={})['X-PagePal-Preview-Child']='1';
 const timeout=signal?null:new AbortController();
 const timer=timeout?setTimeout(()=>timeout.abort(),18000):null;
 if(timeout)options.signal=timeout.signal;
 let response;try{response=await fetch(`/api/${path}`,options);}catch(error){if(signal?.aborted)throw error;if(timeout?.signal.aborted)throw new RequestError('Page to Lesson took too long to respond. Please try again. If you were creating an account, try signing in first.','timeout',0);throw new RequestError('Check your connection and try again.','network',0);}finally{if(timer!==null)clearTimeout(timer);}
 const payload=await response.json().catch(()=>null);
 if(!response.ok||!payload)throw new RequestError(payload?.error||'This request could not be finished. Please try again.',payload?.code,response.status);
 return payload;
}
