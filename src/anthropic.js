// Native Messages transport. It never follows redirects or sends Anthropic credentials to an override URL.
const endpoint='https://api.anthropic.com/v1/messages';
export function anthropicMessages(env=process.env,fetcher=fetch,observe){
 const key=env.ANTHROPIC_API_KEY;
 if(!key)return null;
 const model=env.ANTHROPIC_MODEL||'claude-haiku-5-5';
 const workspace=env.ANTHROPIC_WORKSPACE_ID;
 return async ({system,content,maxTokens,timeoutMs,operation})=>{
 const start=performance.now();let usage;
 try {
  const headers={'x-api-key':key,'anthropic-version':'2023-06-01','content-type':'application/json'};
  if(workspace)headers['anthropic-workspace-id']=workspace;
  const response=await fetcher(endpoint,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(timeoutMs),
   body:JSON.stringify({model,system,messages:[{role:'user',content}],max_tokens:maxTokens})});
  if(!response.ok)throw new Error('Provider status');
  const raw=await response.text();
  if(raw.length>1024*1024)throw new Error('Provider response too large');
  const item=JSON.parse(raw);
  usage=item.usage;
  if(item.stop_reason!=='end_turn'||!Array.isArray(item.content))throw new Error('Incomplete response');
  const text=item.content.filter(block=>block.type==='text').map(block=>block.text);
  if(!text.length||!text.every(block=>typeof block==='string'))throw new Error('Missing response text');
  const parsed=JSON.parse(text.join('\n'));
  observe?.(operation,'ok',performance.now()-start,metrics(usage));
  return parsed;
 } catch(e){observe?.(operation,e.name==='TimeoutError'?'timeout':'upstream_error',performance.now()-start,metrics(usage));throw e;}
 };
}

function metrics(usage){
 return {inputTokens:usage?.input_tokens,outputTokens:usage?.output_tokens,cachedInputTokens:usage?.cache_read_input_tokens,cacheWriteTokens:usage?.cache_creation_input_tokens};
}
