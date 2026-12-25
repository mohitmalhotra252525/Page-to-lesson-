import { z } from 'zod';
import { lessonPlan, modelReply, teachingRequest, ID, plain, SCENE_VERSION } from '../teaching/contract.js';

export const EXTENDED_SCENE_VERSION='pagepal.scene.v2';
const o=z.strictObject;
const arr=(t,min,max)=>z.array(t).min(min).max(max);
const unit=z.number().min(0).max(1);
const point=o({x:unit,y:unit});
const rotation=z.number().int().min(-180).max(180).refine(n=>n%15===0);
const scale=z.number().int().min(50).max(150).refine(n=>n%10===0);
const duration=z.number().int().min(150).max(5000);
const addAnimation=z.discriminatedUnion('kind',[
  o({kind:z.literal('fade_out'),object:ID,ms:duration}),
  o({kind:z.literal('rotate_to'),object:ID,degrees:rotation,ms:duration}),
  o({kind:z.literal('scale_to'),object:ID,percent:scale,ms:duration}),
]);
const pose=o({object:ID,anchor:point.optional(),degrees:rotation.optional(),percent:scale.optional(),visible:z.boolean().optional()});
const evidence=o({id:ID,quote:plain(200)});
const activity=z.discriminatedUnion('kind',[
  o({kind:z.literal('transform'),object:ID,goalDegrees:rotation.optional(),goalPercent:scale.optional(),goalAnchor:point.optional()}),
  o({kind:z.literal('assemble'),group:ID,goal:z.enum(['combine','separate'])}),
  o({kind:z.literal('experiment'),control:plain(70),states:arr(o({id:ID,label:plain(55),observation:plain(115),effects:arr(pose,1,8),evidence}),2,6)}),
]);
const enhancement=o({step:ID,placements:arr(o({object:ID,layer:z.enum(['back','main','front'])}),0,12),
  groups:arr(o({id:ID,objects:arr(ID,2,6),combinedAt:point}),0,4),animations:arr(addAnimation,0,6),activity:activity.optional()});
export const enhancements=arr(enhancement,1,7);
export const extendedPlan=lessonPlan.extend({sceneVersion:z.literal(EXTENDED_SCENE_VERSION),enhancements});
export const runtimeRequest=teachingRequest.extend({runtime:z.literal(EXTENDED_SCENE_VERSION).optional()});
export const extendedReply=z.discriminatedUnion('status',modelReply.options.map(option=>option.shape.status.value==='ready'?option.extend({enhancements:enhancements.optional()}):option));

export class PlayerContractError extends Error {
  constructor(code,message){super(message);this.code=code;}
}
const invalid=()=>{throw new PlayerContractError('invalid_plan','Some objects or actions in this lesson do not fit together. Ask for a new plan.');};
const unsupported=()=>{throw new PlayerContractError('unsupported','This lesson asks for a scene or action this player does not support. Ask for a compatible plan.');};
const known=(set,id)=>{if(!set.has(id))invalid();};
const keys=arr=>{const set=new Set(arr);if(set.size!==arr.length)invalid();return set;};
const hasId=(set,ids)=>{keys(ids);ids.forEach(id=>known(set,id));};
const requiredInteraction=new Set(['observe','move','match','sequence','choose']);
const baseAnimations=new Set(['highlight','fade_in','translate_to']);
const supportedShapes=new Set(['label','card','circle','rectangle','arrow','line','polygon','number_line']);
const moreAnimations=new Set(['fade_out','rotate_to','scale_to']);
const extraActivities=new Set(['transform','assemble','experiment']);
const has=(o,key)=>Object.hasOwn(o,key);

export function validatePlayable(raw,{evidenceText=null,checkNumbers=null}={}) {
  if(!raw || typeof raw!=='object')invalid();
  if(raw.schemaVersion!=='1.0.0'||![SCENE_VERSION,EXTENDED_SCENE_VERSION].includes(raw.sceneVersion))unsupported();
  const v2=raw.sceneVersion===EXTENDED_SCENE_VERSION;
  // Distinguish unsupported operations from malformed parameters without interpreting either.
  if(Array.isArray(raw.lesson?.steps))for(const step of raw.lesson.steps.slice(0,8)) {
    if(step?.interaction?.kind && !requiredInteraction.has(step.interaction.kind))unsupported();
    if(Array.isArray(step?.scene?.objects) && step.scene.objects.slice(0,13).some(o=>o?.shape&&!supportedShapes.has(o.shape)))unsupported();
    if(Array.isArray(step?.scene?.animations) && step.scene.animations.slice(0,7).some(a=>a?.kind && !baseAnimations.has(a.kind)))unsupported();
  }
  if(v2&&Array.isArray(raw.enhancements))for(const extra of raw.enhancements.slice(0,8)) {
    if(extra?.activity?.kind && !extraActivities.has(extra.activity.kind))unsupported();
    if(Array.isArray(extra?.animations)&&extra.animations.slice(0,7).some(a=>a?.kind&&!moreAnimations.has(a.kind)))unsupported();
  }
  const parsed=(v2?extendedPlan:lessonPlan).safeParse(raw);
  if(!parsed.success)throw new PlayerContractError('invalid_plan','This file is not a valid Page to Lesson lesson plan. Open a saved plan or create a new one.');
  const plan=parsed.data;
  const allEvidence=keys(plan.evidence.map(e=>e.id));
  const steps=keys(plan.lesson.steps.map(s=>s.id));
  const concepts=keys(plan.lesson.concepts.map(c=>c.id));
  const objectives=keys(plan.lesson.objectives.map(x=>x.id));
  const core=plan.lesson.concepts.filter(c=>c.role==='fundamental'&&c.claim==='source');
  if(core.length!==1 || plan.lesson.concepts.filter(c=>c.role==='fundamental').length!==1)invalid();
  plan.lesson.concepts.forEach(c=>c.citations.forEach(e=>known(allEvidence,e.id)));
  plan.lesson.applications.forEach(a=>{known(concepts,a.concept);a.citations.forEach(e=>known(allEvidence,e.id));});
  plan.lesson.objectives.forEach(x=>hasId(concepts,x.concepts));
  plan.lesson.relationships.forEach(x=>{if(x.from===x.to)invalid();hasId(concepts,[x.from,x.to]);});
  [...plan.lesson.math,...plan.mathReview].forEach(x=>known(allEvidence,x.evidenceId));
  const extras=new Map((plan.enhancements??[]).map(e=>[e.step,e]));
  if(extras.size!==(plan.enhancements?.length??0))invalid();
  for(const id of extras.keys())known(steps,id);
  for(const [index,s] of plan.lesson.steps.entries()) {
    if((index===0 && s.phase!=='introduce')||(index===plan.lesson.steps.length-1 && s.phase!=='assess'))invalid();
    hasId(concepts,s.concepts);
    const objectIds=keys(s.scene.objects.map(o=>o.id));
    for(const o of s.scene.objects) {
      if(o.shape==='line'?o.points?.length!==2:o.shape==='polygon'?!(o.points?.length>=3):has(o,'points'))invalid();
    }
    for(const r of s.scene.relations)hasId(objectIds,[r.from,r.to]);
    const a=s.interaction;
    if(a.kind==='observe')known(objectIds,a.object);
    if(a.kind==='move')hasId(objectIds,[a.object,a.target]);
    if(a.kind==='match')hasId(objectIds,a.pairs.flatMap(p=>[p.object,p.target]));
    if(a.kind==='sequence')hasId(objectIds,a.order);
    if(a.kind==='choose'){hasId(objectIds,a.options);known(new Set(a.options),a.answer);}
    const x=extras.get(s.id);
    for(const op of [...s.scene.animations,...(x?.animations??[])]) {
      known(objectIds,op.object);
      if(op.kind==='translate_to')hasId(objectIds,[op.object,op.destination]);
    }
    if(!x)continue;
    hasId(objectIds,x.placements.map(p=>p.object));
    const groupIds=keys(x.groups.map(g=>g.id));
    hasId(objectIds,x.groups.flatMap(g=>g.objects));
    if(x.activity&&s.phase==='assess')invalid();
    if(x.activity?.kind==='transform') {
      known(objectIds,x.activity.object);
      if(!['goalDegrees','goalPercent','goalAnchor'].some(key=>has(x.activity,key)))invalid();
      if(s.scene.objects.find(o=>o.id===x.activity.object).shape==='label' && has(x.activity,'goalPercent'))invalid();
    }
    if(x.activity?.kind==='assemble')known(groupIds,x.activity.group);
    if(x.activity?.kind==='experiment') {
      keys(x.activity.states.map(state=>state.id));
      keys(x.activity.states.map(state=>state.label));
      const fingerprints=new Set();
      for(const state of x.activity.states) {
        known(allEvidence,state.evidence.id);
        const source=evidenceText?.get(state.evidence.id);
        if(evidenceText && (!source || !source.includes(state.evidence.quote.replace(/\s+/gu,' ')) || /\[unreadable\]/i.test(state.evidence.quote)))invalid();
        if(checkNumbers && ![state.label,state.observation,x.activity.control].every(checkNumbers))invalid();
        hasId(objectIds,state.effects.map(e=>e.object));
        for(const e of state.effects)if(!['anchor','degrees','percent','visible'].some(key=>has(e,key)))invalid();
        const changes=new Map(state.effects.map(e=>[e.object,e]));
        // Compare effective poses, not merely different JSON field order or explicit defaults.
        fingerprints.add(JSON.stringify(s.scene.objects.map(object=>{
          const effect=changes.get(object.id);
          if(effect?.visible===false)return [false];
          const {x,y}=effect?.anchor??object.anchor;
          return [true,x,y,effect?.degrees??0,effect?.percent??100];
        })));
      }
      if(fingerprints.size<2)invalid();
    }
  }
  for(const check of [...plan.lesson.checks,...plan.lesson.finalAssessment]) {
    known(steps,check.step);hasId(objectives,check.objectives);
    if(plan.lesson.steps.find(s=>s.id===check.step).interaction.kind==='observe')invalid();
  }
  if(plan.lesson.finalAssessment.some(c=>plan.lesson.steps.find(s=>s.id===c.step).phase!=='assess'))invalid();
  const covered=new Set(plan.lesson.finalAssessment.flatMap(c=>c.objectives));
  if([...objectives].some(id=>!covered.has(id)))invalid();
  return plan;
}
