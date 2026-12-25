// Native Messages transport. It never follows redirects or sends Anthropic credentials to an override URL.
const endpoint='https://api.anthropic.com/v1/messages';
export function anthropicMessages(env=process.env,fetcher=fetch){
 const key=env.ANTHROPIC_API_KEY;
 if(!key)return null;
 const model=env.ANTHROPIC_MODEL||'claude-haiku-5-5';
 const workspace=env.ANTHROPIC_WORKSPACE_ID;
 return async ({system,content,maxTokens,timeoutMs})=>{
  const headers={'x-api-key':key,'anthropic-version':'2023-06-01','content-type':'application/json'};
  if(workspace)headers['anthropic-workspace-id']=workspace;
  const response=await fetcher(endpoint,{method:'POST',headers,redirect:'error',signal:AbortSignal.timeout(timeoutMs),
   body:JSON.stringify({model,system,messages:[{role:'user',content}],max_tokens:maxTokens})});
  if(!response.ok)throw new Error('Provider status');
  const raw=await response.text();
  if(raw.length>1024*1024)throw new Error('Provider response too large');
  const item=JSON.parse(raw);
  if(item.stop_reason!=='end_turn'||!Array.isArray(item.content))throw new Error('Incomplete response');
  const text=item.content.filter(block=>block.type==='text').map(block=>block.text);
  if(!text.length||!text.every(block=>typeof block==='string'))throw new Error('Missing response text');
  return JSON.parse(text.join('\n'));
 };
}
