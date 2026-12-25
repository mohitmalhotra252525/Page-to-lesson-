import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePlayable,EXTENDED_SCENE_VERSION} from '../src/player/contract.js';
import {makeActivity,frameOf,makeTimeline} from '../public/player/core.js';
import {demoPlan} from './player-demo.js';
import {planLesson} from '../src/teaching/engine.js';
import {createServer} from '../src/server.js';
import {material,makeConfirmed,mockReply} from './teaching-fixtures.js';
const scenario=(id)=>makeActivity(demoPlan.lesson.steps.find(s=>s.id===id),demoPlan.enhancements.find(e=>e.step===id));
const modify=(fn)=>{const plan=structuredClone(demoPlan);fn(plan);return plan;};
const run=(a,...actions)=>actions.forEach(action=>a.dispatch(action));

test('Phase 2 v1 handoff renders diverse structured plans without changing the original scene vocabulary',async()=>{
  for(const name of ['science','math','geometry','history','grammar','map','handwritten','hindi']){
    const item=material[name];
    const response=await planLesson({confirmed:makeConfirmed(item)},{generate:async(input)=>mockReply(input,item)});
    const plan=validatePlayable(response.plan);
    assert.equal(plan.sceneVersion,'pagepal.scene.v1');
    assert.equal(plan.lesson.steps[1].interaction.kind,item.kind);
    assert.ok(plan.lesson.steps.every(step=>makeActivity(step).snapshot().attempts===0));
  }
});

test('v2 is negotiated separately; unrequested extensions and unsupported experiment claims are rejected',async()=>{
  const item={...material.science,text:'Water moves through a narrow wick. The wet front first appears low. It then climbs up the wick.'};
  const gen=(quote='The wet front first appears low.')=>({generate:async input=>{
    const reply=mockReply(input,item);
    reply.enhancements=[{step:'try',placements:[{object:'object_0',layer:'back'}],groups:[],animations:[],activity:{kind:'experiment',control:'Wet front position',states:[
      {id:'low',label:'Start',observation:'The wet front is low.',effects:[{object:'object_0',anchor:{x:.3,y:.7}}],evidence:{id:'s1',quote}},
      {id:'high',label:'Later',observation:'The wet front is higher.',effects:[{object:'object_0',anchor:{x:.3,y:.2}}],evidence:{id:'s1',quote:'It then climbs up the wick.'}},
    ]}}];return reply;
  }});
  await assert.rejects(planLesson({confirmed:makeConfirmed(item)},gen()),{status:502});
  const optIn={confirmed:makeConfirmed(item),runtime:EXTENDED_SCENE_VERSION};
  assert.equal((await planLesson(optIn,gen())).plan.sceneVersion,EXTENDED_SCENE_VERSION);
  await assert.rejects(planLesson(optIn,gen('Unsourced evaporation rate')),{status:502});
});

test('validates strict enums, bounds, actions, layer/group IDs, safe text, and declarative resources',()=>{
  assert.equal(validatePlayable(demoPlan).lesson.steps.length,7);
  assert.throws(()=>validatePlayable(modify(p=>p.sceneVersion='pagepal.scene.v999')),{code:'unsupported'});
  assert.throws(()=>validatePlayable(modify(p=>p.lesson.steps[0].interaction.kind='runScript')),{code:'unsupported'});
  assert.throws(()=>validatePlayable(modify(p=>p.enhancements[0].animations[0].kind='exec')),{code:'unsupported'});
  const invalid=[p=>p.lesson.steps[0].scene.objects[0].label='<img src=x onerror=alert(1)>',p=>p.lesson.steps[0].scene.objects[0].href='https://example.test/file',
    p=>p.lesson.steps[0].scene.objects[0].points=[],p=>p.lesson.steps[0].scene.objects[0].anchor={x:2,y:0},
    p=>p.lesson.steps[0].interaction.target='missing',p=>p.lesson.steps[0].scene.objects.push(p.lesson.steps[0].scene.objects[0]),
    p=>p.enhancements[0].placements[0].layer='above_window',p=>p.enhancements[1].activity.group='other_group',
    p=>p.enhancements[1].groups[0].objects=['part_a','part_a'],p=>p.enhancements[2].activity.states[1].effects=[{object:'pointer',anchor:{x:.24,y:.46}}],
    p=>p.enhancements[2].activity.states[1].evidence.id='phantom',p=>p.enhancements[0].animations[1].percent=1000];
  for(const edit of invalid)assert.throws(()=>validatePlayable(modify(edit)),{code:'invalid_plan'});
});

test('drag/click placement rejects incorrect drops, accepts correct targets, and tracks attempts',()=>{
  const a=scenario('dock');
  run(a,{type:'drop',id:'triangle',target:null});assert.equal(a.snapshot().verdict,'retry');assert.equal(a.snapshot().dropped.size,0);
  run(a,{type:'select',id:'triangle'},{type:'select',id:'dock'});
  assert.equal(a.snapshot().verdict,'correct');assert.equal(a.snapshot().attempts,2);assert.deepEqual(a.visuals().get('triangle').anchor,{x:.76,y:.51});
});

test('matching locks correct pairs and requires every pair, not just one',()=>{
  const a=scenario('pairs');
  run(a,{type:'drop',id:'blue',target:'goldname'});assert.equal(a.snapshot().verdict,'retry');
  run(a,{type:'drop',id:'blue',target:'bluename'});assert.equal(a.snapshot().verdict,'partial');assert.equal(a.isSource('blue'),false);
  run(a,{type:'select',id:'gold'},{type:'select',id:'goldname'});assert.equal(a.snapshot().done,true);
});

test('sequence rejects bad order, supports reordering and removal, and validates final order',()=>{
  const a=scenario('order');
  run(a,{type:'select',id:'big'},{type:'check'});assert.equal(a.snapshot().attempts,0);
  run(a,{type:'select',id:'small'},{type:'select',id:'medium'},{type:'check'});assert.equal(a.snapshot().verdict,'retry');
  run(a,{type:'remove',index:0},{type:'select',id:'big'},{type:'reorder',index:0,by:1},{type:'reorder',index:1,by:-1},{type:'check'});
  assert.deepEqual(a.snapshot().order,['small','medium','big']);assert.equal(a.snapshot().done,true);
});

test('rotation, resizing and movement have typed goals and validated bounds',()=>{
  const a=scenario('rotate');
  run(a,{type:'rotate',by:999},{type:'check'});assert.equal(a.snapshot().verdict,'retry');
  run(a,{type:'rotate',by:15},{type:'rotate',by:15},{type:'scale',by:10},{type:'scale',by:10},{type:'check'});
  assert.equal(a.snapshot().done,true);assert.equal(a.visuals().get('arrow').degrees,30);
  const s=demoPlan.lesson.steps[3];const moving=makeActivity(s,{activity:{kind:'transform',object:'arrow',goalAnchor:{x:.9,y:.1}}});
  run(moving,{type:'position',x:8,y:-3},{type:'check'});assert.deepEqual(moving.snapshot().pose.anchor,{x:1,y:0});assert.equal(moving.snapshot().done,false);
  run(moving,{type:'position',x:.9,y:.1},{type:'check'});assert.equal(moving.snapshot().done,true);
});

test('group assembly can combine and separate the same parts while keeping their identities',()=>{
  const a=scenario('join');run(a,{type:'assemble',combined:true});assert.equal(a.visuals().size,2);
  run(a,{type:'assemble',combined:false},{type:'check'});assert.equal(a.visuals().size,0);assert.equal(a.snapshot().verdict,'retry');
  run(a,{type:'assemble',combined:true},{type:'check'});assert.equal(a.snapshot().done,true);
});

test('finite experiments require distinct observations and allow repeated setting changes',()=>{
  const a=scenario('switch');run(a,{type:'sample',index:0},{type:'check'});assert.equal(a.snapshot().done,false);
  run(a,{type:'sample',index:1},{type:'check'});assert.equal(a.snapshot().done,true);assert.deepEqual(a.visuals().get('pointer').anchor,{x:.76,y:.46});
  run(a,{type:'sample',index:0});assert.deepEqual(a.visuals().get('pointer').anchor,{x:.24,y:.46});
});

test('choice supports retry and only the designated answer succeeds',()=>{
  const a=scenario('challenge');run(a,{type:'select',id:'square'});assert.equal(a.snapshot().attempts,0);
  run(a,{type:'select',id:'other'});assert.equal(a.snapshot().verdict,'retry');run(a,{type:'select',id:'circle'});assert.equal(a.snapshot().done,true);
});

test('animation frames handle position, opacity, highlight, rotation, scale, and deterministic replay',()=>{
  const elements=demoPlan.lesson.steps[0].scene.objects;
  const ops=[{kind:'fade_in',object:'triangle',ms:200},{kind:'translate_to',object:'triangle',destination:'dock',ms:200},{kind:'highlight',object:'triangle',ms:200},{kind:'rotate_to',object:'triangle',degrees:90,ms:200},{kind:'scale_to',object:'triangle',percent:150,ms:200},{kind:'fade_out',object:'triangle',ms:200}];
  assert.equal(frameOf(elements,ops,100).get('triangle').opacity,.5);assert.equal(frameOf(elements,ops,500).get('triangle').highlight,1);
  assert.equal(frameOf(elements,ops,700).get('triangle').degrees,45);assert.equal(frameOf(elements,ops,900).get('triangle').percent,125);
  assert.equal(frameOf(elements,ops,1200).get('triangle').visible,false);assert.deepEqual(frameOf(elements,ops,1200).get('triangle').anchor,{x:.76,y:.51});
  let clock=0,nextId=0;const work=new Map();let rendered;
  const config={objects:elements,ops,schedule:fn=>{work.set(++nextId,fn);return nextId;},cancel:id=>work.delete(id),now:()=>clock,render:f=>{rendered=f;}};
  const t=makeTimeline(config);t.play();assert.equal(work.size,1);t.pause();assert.equal(work.size,0);assert.equal(t.state(),'paused');
  t.play();clock=1200;for(const [id,frame] of [...work]){work.delete(id);frame();}assert.equal(t.state(),'finished');
  t.play();assert.equal(rendered.get('triangle').opacity,0);t.destroy();assert.equal(work.size,0);
  const accessible=makeTimeline({...config,reduced:true});accessible.play();assert.equal(accessible.state(),'finished');assert.equal(work.size,0);
});

test('validation API safe errors and no-store behavior; existing routes are present',async()=>{
  const server=createServer({ocr:{read:async()=>[]},teaching:null,vision:null});await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url=`http://127.0.0.1:${server.address().port}`;
  const check=(plan)=>fetch(url+'/api/player/validate',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(plan)});
  try{
    const ok=await check(demoPlan);assert.equal(ok.status,200);assert.equal(ok.headers.get('cache-control'),'no-store');
    const bad=await check(modify(p=>p.lesson.steps[0].interaction.kind='exec'));assert.equal(bad.status,422);assert.equal((await bad.json()).code,'unsupported');
    const x=await check(modify(p=>p.lesson.steps[0].instruction+='x'.repeat(126)));assert.equal(x.status,422);
    assert.equal((await fetch(url+'/play')).status,200);assert.equal((await fetch(url+'/')).status,200);
  }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
});
