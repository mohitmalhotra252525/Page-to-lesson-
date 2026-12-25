// Only these internally generated failure codes may reach diagnostic logs.
export class ModelReplyError extends Error {
 constructor(code,status){super('AI reply unavailable');this.code=code;this.status=status;}
}

export function parseModelJson(text,{allowSingleFence=false}={}){
 if(typeof text!=='string')throw new ModelReplyError('missing_text');
 const trimmed=text.trim();
 const fenced=allowSingleFence?trimmed.match(/^```(?:json)?[ \t]*\r?\n([\s\S]+?)\r?\n```$/i):null;
 try{return JSON.parse(fenced?fenced[1]:trimmed);}catch{throw new ModelReplyError('invalid_json');}
}

// Native Messages transport. It never follows redirects or sends Anthropic credentials to an override URL.
const endpoint='https://api.anthropic.com/v1/messages';
export function anthropicMessages(env=process.env,fetcher=fetch,observe){
 const key=env.ANTHROPIC_API_KEY;
 if(!key)return null;
 const model=env.ANTHROPIC_MODEL||'claude-haiku-5-5';
 const workspace=env.ANTHROPIC_WORKSPACE_ID;
 return async ({system,content,maxTokens,timeoutMs,operation,allowSingleFence=false})=>{
 const start=performance.now();let usage;
 try {
  const headers={'x-api-key':key,'anthropic-version':'2023-06-01','content-type':'application/json'};
  if(workspace)headers['anthropic-workspace-id']=workspace;
  const response=await fetcher(endpoint,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(timeoutMs),
   body:JSON.stringify({model,system,messages:[{role:'user',content}],max_tokens:maxTokens})});
  if(!response.ok)throw new ModelReplyError('provider_http',response.status);
  const raw=await response.text();
  if(raw.length>1024*1024)throw new ModelReplyError('reply_too_large');
  const item=parseModelJson(raw);
  usage=item.usage;
  if(item?.stop_reason==='max_tokens')throw new ModelReplyError('output_limit');
  if(item?.stop_reason==='refusal')throw new ModelReplyError('provider_refusal');
  if(item?.stop_reason!=='end_turn'||!Array.isArray(item.content))throw new ModelReplyError('incomplete_reply');
  const text=item.content.filter(block=>block.type==='text').map(block=>block.text);
  if(!text.length||!text.every(block=>typeof block==='string'))throw new ModelReplyError('missing_text');
  const parsed=parseModelJson(text.join('\n'),{allowSingleFence});
  observe?.(operation,'ok',performance.now()-start,metrics(usage));
  return parsed;
 } catch(e){observe?.(operation,e.name==='TimeoutError'?'timeout':'upstream_error',performance.now()-start,metrics(usage));throw e;}
 };
}

function metrics(usage){
 return {inputTokens:usage?.input_tokens,outputTokens:usage?.output_tokens,cachedInputTokens:usage?.cache_read_input_tokens,cacheWriteTokens:usage?.cache_creation_input_tokens};
}
