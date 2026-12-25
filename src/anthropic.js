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
export function anthropicMessages(env=process.env,fetcher=fetch){
 const key=env.ANTHROPIC_API_KEY;
 if(!key)return null;
 const model=env.ANTHROPIC_MODEL||'claude-haiku-5-5';
 const workspace=env.ANTHROPIC_WORKSPACE_ID;
 return async ({system,content,maxTokens,timeoutMs,allowSingleFence=false,preferVisibleOutput=false})=>{
  const headers={'x-api-key':key,'anthropic-version':'2023-06-01','content-type':'application/json'};
  if(workspace)headers['anthropic-workspace-id']=workspace;
  // This model defaults to adaptive thinking, which shares max_tokens with
  // the JSON response. Reserve the existing ceiling for the planner's reply.
  const mode=preferVisibleOutput&&model==='claude-haiku-5-5'?{thinking:{type:'disabled'}}:{};
  const response=await fetcher(endpoint,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(timeoutMs),
   body:JSON.stringify({model,system,messages:[{role:'user',content}],max_tokens:maxTokens,...mode})});
  if(!response.ok)throw new ModelReplyError('provider_http',response.status);
  const raw=await response.text();
  if(raw.length>1024*1024)throw new ModelReplyError('reply_too_large');
  const item=parseModelJson(raw);
  if(item?.stop_reason==='max_tokens')throw new ModelReplyError('output_limit');
  if(item?.stop_reason==='refusal')throw new ModelReplyError('provider_refusal');
  if(item?.stop_reason!=='end_turn'||!Array.isArray(item.content))throw new ModelReplyError('incomplete_reply');
  const text=item.content.filter(block=>block.type==='text').map(block=>block.text);
  if(!text.length||!text.every(block=>typeof block==='string'))throw new ModelReplyError('missing_text');
  return parseModelJson(text.join('\n'),{allowSingleFence});
 };
}
