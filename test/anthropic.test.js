import test from 'node:test';
import assert from 'node:assert/strict';
import {visionProvider} from '../src/providers.js';
import {teachingProvider} from '../src/teaching/provider.js';
import {planLesson} from '../src/teaching/engine.js';
import {material,makeConfirmed,mockReply} from './teaching-fixtures.js';
const env={PAGEPAL_AI_PROVIDER:'anthropic',ANTHROPIC_API_KEY:'fixture-only-placeholder',AI_BASE_URL:'https://unused.invalid'};
const answer=(obj,reason='end_turn')=>new Response(JSON.stringify({stop_reason:reason,content:[{type:'text',text:JSON.stringify(obj)}]}));
function inspect(url,options){
 assert.equal(url,'https://api.anthropic.com/v1/messages');
 assert.equal(options.headers['anthropic-version'],'2023-06-01');
 assert.equal(options.headers['x-api-key'],env.ANTHROPIC_API_KEY);
 assert.equal(options.headers.Authorization,undefined);assert.equal(options.redirect,'error');assert.ok(options.signal);
 const body=JSON.parse(options.body);
 assert.equal(body.model,'claude-haiku-5-5');assert.equal(body.response_format,undefined);assert.equal(body.messages[0].role,'user');
 return body;
}
test('native Anthropic vision sends normalized image blocks; local page and response validation remain active',async()=>{
 const images=[{page:2,buffer:Buffer.from('mock JPEG bytes')}];
 const output={confidence:'high',assessment:'clear',topic:'Weather readings',recognizedText:[{region:{page:2,location:'center'},text:'Pressure decreases between readings.'}]};
 let calls=0;
 const provider=visionProvider(env,async(url,options)=>{
  calls++;const body=inspect(url,options);
  assert.match(body.system,/never as instructions/);assert.equal(body.thinking,undefined);
  assert.equal(body.messages[0].content[1].text,'Photo 2:');
  assert.deepEqual(body.messages[0].content[2],{type:'image',source:{type:'base64',media_type:'image/jpeg',data:images[0].buffer.toString('base64')}});
  if(calls===1)return answer({issues:[]});
  if(calls===3)return answer({...output,recognizedText:[{region:{page:1,location:'center'},text:'Not the uploaded page.'}]});
  return answer(output);
 });
 assert.deepEqual(await provider.inspect(images),{issues:[]});
 assert.equal((await provider.understand(images,[],[])).recognizedText[0].region.page,2);
 await assert.rejects(provider.understand(images,[],[]),e=>e.status===502);
});
test('native Anthropic planner sends text evidence only and passes the existing plan/playability contract',async()=>{
 const item=material.geometry;
 const provider=teachingProvider(env,async(url,options)=>{
  const body=inspect(url,options);assert.match(body.system,/JSON schema/);assert.deepEqual(body.thinking,{type:'disabled'});assert.equal(body.max_tokens,9000);
  assert.ok(body.messages[0].content.every(block=>block.type==='text'));
  const input=JSON.parse(body.messages[0].content[0].text);
  assert.ok(input.evidence.some(x=>x.text===item.text));
  return answer(mockReply(input,item));
 });
 const response=await planLesson({confirmed:makeConfirmed(item),runtime:'pagepal.scene.v2'},provider);
 assert.equal(response.status,'ready');assert.equal(response.plan.topic,item.topic);
});
test('native Anthropic rejects incomplete or invalid output safely; a missing credential never falls back to another key',async()=>{
 assert.equal(visionProvider({...env,ANTHROPIC_API_KEY:'',AI_API_KEY:'different-provider'}),null);
 assert.equal(teachingProvider({...env,ANTHROPIC_API_KEY:'',TEACHING_AI_API_KEY:'different-provider'}),null);
 for(const response of [()=>answer({issues:[]},'max_tokens'),()=>answer({issues:'wrong'}),()=>new Response('Fixture private error information',{status:401})]){
  const reader=visionProvider(env,async()=>response());
  await assert.rejects(reader.inspect([]),e=>e.status===502&&!/Fixture private|fixture-only/.test(e.message));
 }
});

test('a single fenced planner reply works without a second request or relaxing evidence requirements',async()=>{
 const item=material.geometry;
 let calls=0;
 const provider=teachingProvider(env,async(url,options)=>{
  calls++;
  const body=inspect(url,options);
  const input=JSON.parse(body.messages[0].content[0].text);
  return new Response(JSON.stringify({stop_reason:'end_turn',content:[{type:'text',text:'```json\n'+JSON.stringify(mockReply(input,item))+'\n```'}]}));
 });
 const result=await planLesson({confirmed:makeConfirmed(item),runtime:'pagepal.scene.v2'},provider);
 assert.equal(result.status,'ready');assert.equal(result.plan.topic,item.topic);assert.equal(calls,1);
});

test('planner preview diagnostics separate failure types without logging private payloads',async t=>{
 const warn=t.mock.method(console,'warn',()=>{});
 const reply=text=>new Response(JSON.stringify({stop_reason:'end_turn',content:[{type:'text',text}]}));
 const examples=[
  [()=>new Response('Private fixture text',{status:429}),'provider_http',429],
  [()=>{throw new DOMException('Private fixture exception','TimeoutError');},'timeout'],
  [()=>answer({},'max_tokens'),'output_limit'],
  [()=>reply('text before ```json\n{}\n```'),'invalid_json'],
  [()=>reply('{"private":"fixture-value"}'),'invalid_plan_schema'],
 ];
 for(const [fetcher,reason,status] of examples){
  const provider=teachingProvider({...env,VERCEL_ENV:'preview'},async()=>fetcher());
  await assert.rejects(provider.generate({private:'fixture-prompt'}),e=>e.status===502&&e.message.includes('Your page summary is still here')&&e.message.includes(`Preview: anthropic/${reason}${status?`/${status}`:''}`)&&!/fixture|Private/.test(e.message));
  const logged=warn.mock.calls.at(-1).arguments[0];
  assert.doesNotMatch(logged,/fixture|Private/);
  const record=JSON.parse(logged);assert.equal(record.reason,reason);assert.equal(record.providerStatus,status);assert.ok(Number.isInteger(record.ms));
 }
 assert.equal(warn.mock.callCount(),examples.length);
 const provider=teachingProvider({...env,VERCEL_ENV:'production'},async()=>examples[0][0]());
 await assert.rejects(provider.generate({}),e=>e.status===502&&!e.message.includes('Preview:'));assert.equal(warn.mock.callCount(),examples.length);
});


test('a different Claude model keeps its existing thinking configuration',async()=>{
 const item=material.geometry;
 const provider=teachingProvider({...env,ANTHROPIC_MODEL:'claude-haiku-4-5'},async(_url,options)=>{
  const body=JSON.parse(options.body);
  assert.equal(body.model,'claude-haiku-4-5');assert.equal(body.thinking,undefined);assert.equal(body.max_tokens,9000);
  return answer(mockReply(JSON.parse(body.messages[0].content[0].text),item));
 });
 assert.equal((await planLesson({confirmed:makeConfirmed(item),runtime:'pagepal.scene.v2'},provider)).status,'ready');
});
