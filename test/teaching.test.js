import test from 'node:test';
import assert from 'node:assert/strict';
import { lessonPlan, LESSON_VERSION, SCENE_VERSION } from '../src/teaching/contract.js';
import { checkArithmetic } from '../src/teaching/arithmetic.js';
import { planLesson, quantities } from '../src/teaching/engine.js';
import { teachingProvider } from '../src/teaching/provider.js';
import { createServer } from '../src/server.js';
import { makeConfirmed, material, mockReply } from './teaching-fixtures.js';
const req=(item,profile)=>({confirmed:makeConfirmed(item),...(profile?{learner:profile}:{})});
const provider=(item,mutate) => ({generate:async input=>{const reply=mockReply(input,item);mutate?.(reply,input);return reply;}});
const notCalled={generate:()=>assert.fail('Provider should not be called')};

for(const [domain,item] of Object.entries(material)) test(`validated plan adapter and scene semantics: ${domain}`,async()=>{
  const lesson=await planLesson(req(item),provider(item));
  assert.equal(lesson.status,'ready'); assert.equal(lesson.plan.schemaVersion,LESSON_VERSION); assert.equal(lesson.plan.sceneVersion,SCENE_VERSION);
  assert.equal(lesson.plan.topic,item.topic); assert.ok(lessonPlan.safeParse(lesson.plan).success);
  assert.deepEqual(lesson.plan.lesson.steps.map(s=>s.phase),['introduce','practice','assess']);
  assert.equal(lesson.plan.lesson.steps[1].strategy,item.strategy); assert.equal(lesson.plan.lesson.steps[2].interaction.kind,item.kind);
  assert.equal(lesson.plan.lesson.learner.level,'beginner');
  assert.match(lesson.plan.lesson.concepts[0].citations[0].quote,/\S/);
  if (domain==='math') assert.deepEqual(lesson.plan.mathReview,[{evidenceId:'s1',expression:item.math,status:'verified_arithmetic'}]);
  if (domain==='hindi'){assert.equal(lesson.language,'hi');assert.match(lesson.plan.lesson.steps[0].instruction,/\p{Script=Devanagari}/u);}
});

test('pending, missing, unclear and conflicting Phase 1 evidence never reaches the provider',async()=>{
  const item=material.math;
  const pending=req(item);pending.confirmed.status='awaiting_confirmation';
  await assert.rejects(planLesson(pending,notCalled),{status:409});
  const missing=makeConfirmed({...material.science,text:'Unclear'},{update:{recognizedText:[]}});
  assert.equal((await planLesson({confirmed:missing},notCalled)).notice.reason,'missing_source');
  const ambiguous=makeConfirmed(item,{update:{assessment:'partial'},next:'clarify_section'});
  assert.equal((await planLesson({confirmed:ambiguous},notCalled)).notice.action,'retake');
  const conflicting=makeConfirmed({...item,math:'12 ÷ 3 = 5'});
  const b=await planLesson({confirmed:conflicting},notCalled);
  assert.equal(b.notice.reason,'source_conflict');assert.deepEqual(b.notice.evidenceIds,['s1']);
  assert.equal((await planLesson(req(item),null)).status,'unavailable');
});

test('source and child inputs are separate; preferred language/age/grade/reading level reach the provider',async()=>{
  const item=material.geometry;
  const confirmed=makeConfirmed(item,{focus:'Midpoint on the pictured segment'});
  confirmed.childClarifications=[{text:'I think it says 300 cm',verified:false}];
  const input={confirmed,learner:{language:'hi',age:10,grade:5,readingLevel:'developing'}};
  const output=await planLesson(input,provider({...item,hi:true},(_,input)=>{
    assert.equal(input.focus.topic,'Midpoint on the pictured segment');
    assert.deepEqual(input.learner,{language:'hi',age:10,grade:5,readingLevel:'developing',defaultReadingLevel:'beginner'});
    assert.ok(input.evidence.every(e=>!e.text.includes('300 cm')));
    assert.equal(input.childClarifications[0].verified,false);
  }));
  assert.equal(output.plan.topic,'Midpoint on the pictured segment');assert.equal(output.plan.language,'hi');
  assert.equal(output.plan.lesson.learner.level,'developing');
});

test('provider can ask about a contradiction, insufficient reading context, wrong focus or unsupported interaction',async()=>{
  for(const [reason,action,status] of [['source_conflict','retake','clarification_required'],['focus_mismatch','adjust_focus','clarification_required'],['learner_needs','reading_level','clarification_required'],['unsupported_visual','none','unsupported']]){
    const reply=await planLesson(req(material.map),{generate:async()=>({status,notice:{reason,action,question:'Can you check the map key?',evidenceIds:['s1']}})});
    assert.equal(reply.status,status);assert.equal(reply.notice.action,action);
  }
  await assert.rejects(planLesson(req(material.map),{generate:async()=>({status:'unsupported',notice:{reason:'source_conflict',action:'none',question:'Check the source.',evidenceIds:[]}})}),{status:502});
});

test('malformed, executable, ungrounded, misplaced, and unassessable outputs are rejected',async()=>{
  const mutations=[
    ({lesson:l})=>{l.code='run()';},
    ({lesson:l})=>{l.steps[0].instruction='<script>bad()</script>';},
    ({lesson:l})=>{l.steps[1].scene.objects[0].url='https://example.com/image';},
    ({lesson:l})=>{l.steps[1].scene.objects[0].anchor={x:99,y:0};},
    ({lesson:l})=>{l.steps[1].scene.objects[0].shape='polygon';},
    ({lesson:l})=>{l.steps[0].scene.animations[0].object='not_defined';},
    ({lesson:l})=>{l.steps[1].interaction.answer='not_defined';},
    ({lesson:l})=>{l.steps[1].strategy='matching';},
    ({lesson:l})=>{l.steps[1].phase='introduce'; l.steps[0].phase='practice';},
    ({lesson:l})=>{l.concepts[0].claim='inference';},
    ({lesson:l})=>{l.concepts[0].citations[0].quote='The ground is covered by an ice sheet.';},
    ({lesson:l})=>{l.steps[2].outcome='The distance is 50 cm.';},
    ({lesson:l})=>{l.finalAssessment[0].step='look';},
    ({lesson:l})=>{l.finalAssessment[0].objectives=['invented'];},
    ({lesson:l})=>{l.learner.level='independent';},
  ];
  for(const fn of mutations) await assert.rejects(planLesson(req(material.map),provider(material.map,fn)),{status:502});
});

test('numbers, units and raw equations are not rewritten as new facts',async()=>{
  assert.deepEqual(quantities('The line is १२ सेमी, and the hill is 2 km.'),['12cm','2km']);
  assert.equal(checkArithmetic('0.1 + 0.2 = 0.3'),'verified_arithmetic');
  assert.equal(checkArithmetic('7 ÷ 0 = 0'),'conflict');
  assert.equal(checkArithmetic('5 × -2 = -10'),'verified_arithmetic');
  assert.equal(checkArithmetic('x² + 2x = 4'),'unverified');
  const units={...material.geometry,text:'The edge is 12 cm long. The midpoint is marked with a dot.'};
  await assert.rejects(planLesson(req(units),provider(units,({lesson:l})=>{l.steps[1].outcome='The edge is 12 m long.';})),{status:502});
  await assert.rejects(planLesson(req(material.math),provider(material.math,({lesson:l})=>{l.math[0].expression='12 ÷ 3 = 5';})),{status:502});
  const symbolic={...material.math,math:'x² + 2x = 4'};
  assert.equal((await planLesson(req(symbolic),provider(symbolic))).plan.mathReview[0].status,'unverified');
});

test('OpenAI-compatible adapter sends JSON evidence without pictures and filters provider errors',async()=>{
  const item=material.science;
  const adapter=teachingProvider({TEACHING_AI_API_KEY:'server-only',TEACHING_AI_BASE_URL:'https://teach.example/v1',TEACHING_AI_MODEL:'planner-model'},async(url,config)=>{
    assert.equal(url,'https://teach.example/v1/chat/completions'); assert.equal(config.headers.Authorization,'Bearer server-only');
    const body=JSON.parse(config.body);
    assert.equal(body.model,'planner-model');assert.equal(body.response_format.type,'json_object');assert.doesNotMatch(config.body,/data:image/);
    assert.match(body.messages[0].content,/untrusted/);
    return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(mockReply(JSON.parse(body.messages[1].content),item))}}]});
  });
  assert.equal((await planLesson(req(item),adapter)).status,'ready');
  const failing=teachingProvider({AI_API_KEY:'private-test'},async()=>new Response('private-test',{status:401}));
  await assert.rejects(planLesson(req(item),failing),error=>error.status===502&&!error.message.includes('private-test'));
});

test('HTTP lesson API uses no-store and leaves Phase 1 APIs available',async()=>{
  const server=createServer({vision:null,teaching:provider(material.history)});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try {
    const base=`http://127.0.0.1:${server.address().port}`;
    const run=body=>fetch(`${base}/api/lesson-plan`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal((await (await fetch(`${base}/api/capabilities`)).json()).teaching,true);
    const response=await run(req(material.history));assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
    assert.equal((await response.json()).plan.lesson.steps[1].strategy,'sequencing');
    assert.equal((await run({confirmed:{}})).status,400);
    const a=makeConfirmed(material.history).analysis;
    const again=await fetch(`${base}/api/resolve`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({analysis:a,change:{action:'confirm'}})});
    assert.equal((await again.json()).status,'confirmed');
  }finally{await new Promise(r=>server.close(r));}
});
