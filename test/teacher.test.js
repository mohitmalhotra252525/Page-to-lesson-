import test from 'node:test';
import assert from 'node:assert/strict';
import {makeActivity} from '../public/player/core.js';
import {observations} from '../public/teacher/observe.js';
import {teacherModel} from '../public/teacher/model.js';
import {teachingHint,teachingDecision,supportive} from '../public/teacher/coach.js';
import {progressStore,lessonFingerprint} from '../public/teacher/progress.js';
import {learningEvent,learningReport} from '../src/teacher/contracts.js';
import {demoPlan} from './player-demo.js';
import {makeConfirmed,material,mockReply} from './teaching-fixtures.js';
import {planLesson} from '../src/teaching/engine.js';
const identity={lessonId:`lesson_${'a'.repeat(64)}`,sessionId:`session_${'b'.repeat(32)}`};
const trainer=(plan=demoPlan,values={})=>teacherModel(plan,{...identity,...values});
const scene=(id,plan=demoPlan,saved=null)=>makeActivity(plan.lesson.steps.find(s=>s.id===id),plan.enhancements?.find(e=>e.step===id),saved);
function send(model,a,...actions){return actions.flatMap(action=>{const before=a.snapshot();a.dispatch(action);return model.capture(a.step.id,observations(a,action,before,a.snapshot()));});}
const concept=m=>m.report().concepts[0];
const correctDock={type:'drop',id:'triangle',target:'dock'};
const select=id=>({type:'select',id});
const check={type:'check'};
const hint={type:'hint'};
const correctChallenge=select('circle');
const blueCorrect={type:'drop',id:'blue',target:'bluename'},goldCorrect={type:'drop',id:'gold',target:'goldname'};
const blueWrong={type:'drop',id:'blue',target:'goldname'};
const makeStorage=()=>{const data=new Map();return {get length(){return data.size;},key:i=>[...data.keys()][i]??null,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};};

test('one correct first attempt is partial evidence, not mastery; records expected and actual outcomes',()=>{
  const m=trainer(undefined,{now:()=>1891234033456}),dock=scene('dock');
  const events=send(m,dock,correctDock);
  assert.deepEqual(events.map(e=>e.action),['placement_attempt','activity_completed']);
  assert.ok(events.every(e=>learningEvent.safeParse(e).success));
  assert.equal(events[0].expectedOutcome.target,'dock');assert.equal(events[0].actualOutcome.target,'dock');assert.equal(events[0].timestamp,1891234033000);
  assert.equal(concept(m).status,'partial');assert.equal(concept(m).independentActivities,1);
});

test('one targeted error followed by an independent correction is isolated recovery, not a diagnosis',()=>{
  const m=trainer(),match=scene('pairs');send(m,match,blueWrong,blueCorrect,goldCorrect);
  assert.equal(concept(m).supportPattern,'recovered_once');assert.equal(m.report().activitiesCompleted[0].evidence,'independent');
  assert.equal(concept(m).status,'partial');
});

test('ambiguous off-target drops request clarification, and time alone never changes the assessment',()=>{
  const m=trainer(undefined,{now:()=>1}),dock=scene('dock');
  const event=send(m,dock,{...correctDock,target:null})[0];
  assert.equal(event.correctness,'ambiguous');assert.equal(m.snapshot('dock').errors,0);assert.equal(concept(m).status,'insufficient');
  assert.equal(teachingDecision(demoPlan,m,0).style,'clarify');
  const slow=trainer(undefined,{now:()=>90_000_000});send(slow,scene('dock'),{...correctDock,target:null});
  assert.deepEqual(slow.report(),m.report());
});

test('repeated comparable wrong responses trigger an alternative, not a claim about why',()=>{
  const m=trainer(),match=scene('pairs');send(m,match,blueWrong,blueWrong);
  assert.equal(concept(m).status,'needs_practice');assert.equal(concept(m).supportPattern,'repeated_response');
  assert.equal(teachingDecision(demoPlan,m,1).style,'alternate');
});

test('progressive hints use safe clues, a step demonstration, and a different representation; assessment answers stay concealed',()=>{
  const m=trainer(),seq=scene('order');
  for(let i=1;i<=4;i++){
    send(m,seq,hint);const guide=teachingHint(demoPlan,seq,m.snapshot('order').level);
    assert.equal(guide.level,i);
    if(i===1)assert.equal(guide.focus.length,3);
    if(i===3)assert.ok(guide.cues.length>=2);
    if(i===4){assert.deepEqual(guide.focus,['small']);assert.equal(guide.scaffold,true);assert.equal(guide.compare[0].id,'small');}
  }
  const challenge=scene('challenge');assert.ok(teachingHint(demoPlan,challenge,3).cues.every(ids=>ids.length===2));
  assert.equal(supportive('That was stupid.','Try another way.'),'Try another way.');
});

test('assigns assisted progress after a hint and does not double-credit a cleared and repeated activity',()=>{
  const m=trainer(),match=scene('pairs');send(m,match,blueWrong,hint,blueCorrect,goldCorrect);
  assert.equal(concept(m).status,'partial');assert.ok(concept(m).improvedWithSupport);
  assert.equal(m.report().activitiesCompleted[0].evidence,'supported');assert.equal(m.report().hintsUsed,1);
  send(m,scene('pairs'),blueCorrect,goldCorrect);assert.equal(m.report().activitiesCompleted.length,1);
  assert.equal(m.report().activitiesCompleted[0].evidence,'supported');
});

test('experimentation records changes and completion as participation; independent assessment adds different evidence',()=>{
  const m=trainer(),experiment=scene('switch');
  const events=send(m,experiment,{type:'sample',index:1},check);
  assert.ok(events.every(e=>learningEvent.safeParse(e).success));
  assert.deepEqual(events.map(e=>e.action),['variable_changed','observations_completed','activity_completed']);
  assert.equal(m.report().activitiesCompleted[0].evidence,'participation');assert.equal(concept(m).status,'partial');assert.equal(concept(m).independentActivities,0);
  send(m,scene('challenge'),correctChallenge);assert.equal(concept(m).status,'partial');assert.equal(concept(m).independentAssessment,true);
});

test('separate independent design and assessment challenges support understanding; prior independent work suggests fewer prompts',()=>{
  const m=trainer();send(m,scene('dock'),correctDock);
  send(m,scene('pairs'),blueCorrect,goldCorrect);assert.equal(teachingDecision(demoPlan,m,1).style,'stretch');
  send(m,scene('challenge'),correctChallenge);
  assert.equal(concept(m).status,'demonstrated');assert.equal(concept(m).distinctIndependentTasks,3);assert.equal(concept(m).variedTaskTypes,true);
  assert.equal(m.report().strengths.length,1);assert.ok(learningReport.safeParse(m.report()).success);
});

test('same task labeled practice and assessment is not enough for demonstrated understanding',async()=>{
  const item=material.geometry;
  const response=await planLesson({confirmed:makeConfirmed(item)},{generate:async input=>mockReply(input,item)});
  const plan=response.plan,m=trainer(plan);
  send(m,scene('try',plan),select('object_0'));send(m,scene('show',plan),select('object_0'));
  assert.equal(concept(m).independentActivities,2);assert.equal(concept(m).distinctIndependentTasks,1);assert.equal(concept(m).status,'partial');
});

test('coach policy follows interaction and concept for unfamiliar English and Hindi plans',async()=>{
  for(const item of [material.science,material.grammar,material.math,material.map,material.hindi,material.handwritten]){
    const response=await planLesson({confirmed:makeConfirmed(item)},{generate:async input=>mockReply(input,item)});
    const m=trainer(response.plan),activity=scene('try',response.plan);send(m,activity,hint,hint,hint,hint);
    const adapted=teachingHint(response.plan,activity,4,teachingDecision(response.plan,m,1));
    assert.ok(adapted.compare.every(o=>activity.step.scene.objects.some(source=>source.id===o.id)));
    if(item.hi)assert.match(adapted.title,/\p{Script=Devanagari}/u);
    assert.equal(concept(m).status,'insufficient');
  }
});

test('duplicate, foreign, and out-of-order events are ignored; sequence resumes from the checkpoint',()=>{
  const model=trainer();const events=send(model,scene('dock'),correctDock);
  assert.equal(model.consume(events[0]),false);assert.equal(model.consume({...events[1],sequence:8}),false);
  assert.equal(model.consume({...events[1],lessonId:'other',sequence:3}),false);
  const hydrated=trainer(undefined,{saved:model.checkpoint()});assert.deepEqual(hydrated.report(),model.report());
  assert.equal(hydrated.consume(events[1]),false);
  assert.equal(hydrated.consume({...events[1],sequence:3,eventId:`${identity.sessionId}:3`}),false);
  assert.equal(send(hydrated,scene('pairs'),blueCorrect)[0].sequence,3);
});

test('checkpoint reopens partial placements, sequences, experiments, and completed activities; malformed data fails closed',()=>{
  const m=trainer(),a=scene('pairs');send(m,a,blueCorrect);
  const match=scene('pairs',demoPlan,a.checkpoint());assert.equal(match.snapshot().dropped.size,1);send(m,match,goldCorrect);assert.ok(match.snapshot().done);
  assert.ok(scene('pairs',demoPlan,match.checkpoint()).snapshot().done);
  const seq=scene('order');send(m,seq,select('small'),select('medium'));
  assert.deepEqual(scene('order',demoPlan,seq.checkpoint()).snapshot().order,['small','medium']);
  const exp=scene('switch');send(m,exp,{type:'sample',index:1});assert.equal(scene('switch',demoPlan,exp.checkpoint()).snapshot().visited,2);
  assert.equal(scene('pairs',demoPlan,{...match.checkpoint(),dropped:[['blue','goldname']]}).snapshot().done,false);
});

test('device storage is opt-in, scoped by fingerprint, bounded and expires; forgetting clears only that lesson',async()=>{
  const storage=makeStorage();let time=1000;
  const fingerprint=await lessonFingerprint(demoPlan);assert.match(fingerprint,/^lesson_[a-f0-9]{64}$/);
  assert.equal(await lessonFingerprint(structuredClone(demoPlan)),fingerprint);
  const store=progressStore(storage,fingerprint,()=>time);assert.equal(store.load(),null);assert.equal(storage.length,0);
  const payload={sessionId:identity.sessionId,activities:[scene('dock').checkpoint()],index:0,finished:false,coach:trainer().checkpoint()};
  assert.equal(store.write(payload),'saved');assert.equal(progressStore(storage,fingerprint,()=>time).load().sessionId,identity.sessionId);
  assert.doesNotMatch(storage.getItem(storage.key(0)),/Purple triangle|Engine test instructions|The Shape Studio/);
  for(let i=1;i<=5;i++){
    const different=structuredClone(demoPlan);different.lesson.title+=` ${i}`;
    const newKey=await lessonFingerprint(different),instance=progressStore(storage,newKey,()=>time+i);assert.equal(instance.load(),null);assert.equal(instance.write(payload),'saved');
    if(i===5)assert.equal(instance.forget(),true);
  }
  assert.ok(storage.length<=4);time+=8*86400000;assert.equal(store.load(),null);assert.equal(storage.length,0);
});

test('busy tabs and storage failures do not replace newer progress or stop play',()=>{
  const storage=makeStorage(),first=progressStore(storage,identity.lessonId),other=progressStore(storage,identity.lessonId);
  first.load();other.load();const record={sessionId:identity.sessionId,index:0,activities:[scene('dock').checkpoint()],finished:false,coach:trainer().checkpoint()};
  assert.equal(first.write(record),'saved');assert.equal(other.write(record),'conflict');
  assert.equal(progressStore(null,identity.lessonId).write(record),'unavailable');
  const failing=progressStore({getItem:()=>null,setItem:()=>{throw new Error('blocked');}},identity.lessonId);
  assert.equal(failing.write(record),'unavailable');
  const m=trainer();send(m,scene('dock'),correctDock);assert.equal(m.report().activitiesCompleted.length,1);
});
