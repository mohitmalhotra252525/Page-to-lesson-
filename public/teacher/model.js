const empty=()=>({hints:0,level:0,assisted:false,independent:false,finished:false,scored:false,correctParts:0,errors:0,ambiguous:0,repeats:0,pattern:null,isolatedRecovery:false,explored:false,repeatedResponse:false,improvedWithSupport:false});
const checks=new Set(['answer_checked','match_attempt','placement_attempt','sequence_attempt']);
const accepted=new Set([...checks,'object_selected','variable_changed','activity_edited','activity_completed','hint_requested','demonstration_used','scaffold_used','scene_observed','observations_completed']);
const counter=n=>Number.isSafeInteger(n)?Math.min(Math.max(n,0),100000):0;
const inc=n=>counter(n+1);
const safePattern=p=>typeof p==='string'&&/^[a-z0-9_:.-]{1,100}$/i.test(p)?p:null;
export const REPORT_VERSION='1.0.0';
export function teacherModel(plan,{lessonId,sessionId,now=Date.now,saved=null}={}){
  const steps=plan.lesson.steps,stepById=new Map(steps.map(step=>[step.id,step]));
  const rules=new Map((plan.enhancements??[]).filter(e=>e.activity).map(e=>[e.step,e.activity.kind]));
  const stepKind=id=>rules.get(id)??stepById.get(id)?.interaction.kind;
  const evidence=new Map(steps.map(step=>[step.id,empty()]));
  let sequence=0,records=[],terminal=null;
  if(saved&&Number.isSafeInteger(saved.sequence)&&saved.sequence>=0&&saved.sequence<1000000&&saved.steps&&typeof saved.steps==='object'){
    sequence=saved.sequence;
    for(const [id,s] of evidence){const from=Object.hasOwn(saved.steps,id)?saved.steps[id]:null;if(!from||typeof from!=='object')continue;
      for(const key of ['hints','correctParts','errors','ambiguous','repeats'])s[key]=counter(from[key]);
      s.level=Math.min(4,counter(from.level));s.pattern=safePattern(from.pattern);
      for(const key of ['assisted','independent','finished','scored','isolatedRecovery','explored','repeatedResponse','improvedWithSupport'])s[key]=from[key]===true;
    }
  }
  function consume(event){
    if(!event||event.lessonId!==lessonId||event.sessionId!==sessionId||event.sequence!==sequence+1||event.eventId!==`${sessionId}:${event.sequence}`||!accepted.has(event.action)||!stepById.has(event.activityId)||event.interactionType!==stepKind(event.activityId))return false;
    const a=evidence.get(event.activityId), rating=event.correctness;
    if(!['correct','incorrect','ambiguous','undetermined'].includes(rating))return false;
    const actual=event.actualOutcome??{},expected=event.expectedOutcome??{};
    if(event.action==='activity_completed'&&(!terminal||terminal.id!==event.activityId||terminal.correctness!==rating))return false;
    if(rating==='correct'&&checks.has(event.action)){
      if(['match_attempt','placement_attempt'].includes(event.action)&&(!actual.target||actual.target!==expected.target))return false;
      if(event.action==='sequence_attempt'&&(!Array.isArray(actual.order)||!Array.isArray(expected.order)||actual.order.length<2||actual.order.length!==expected.order.length||actual.order.some((item,index)=>item!==expected.order[index])))return false;
      if(event.interactionType==='choose'&&(!actual.object||actual.object!==expected.object))return false;
    }
    terminal=actual.completesActivity===true&&((checks.has(event.action)&&rating==='correct')||(['scene_observed','observations_completed'].includes(event.action)&&rating==='undetermined'))?
      {id:event.activityId,correctness:rating}:null;
    sequence=event.sequence;records.push(event);if(records.length>144)records.shift();
    if(event.action==='hint_requested'){a.hints=inc(a.hints);a.level=Math.min(4,a.level+1);a.assisted=true;}
    if(event.action==='demonstration_used'||event.action==='scaffold_used')a.assisted=true;
    if(checks.has(event.action)){
      if(rating==='correct'){a.correctParts=inc(a.correctParts);a.pattern=null;a.repeats=0;}
      if(rating==='ambiguous')a.ambiguous=inc(a.ambiguous);
      if(rating==='incorrect'){
        a.errors=inc(a.errors);
        const key=safePattern(event.actualOutcome?.pattern);
        a.repeats=key?key===a.pattern?inc(a.repeats):1:0;
        a.pattern=key;
        if(a.repeats>=2)a.repeatedResponse=true;
      }
    }
    if(event.action==='observations_completed')a.explored=true;
    if(event.action==='activity_completed'){
      if(!a.finished){
        a.finished=true;a.scored=rating==='correct'&&!['observe','experiment'].includes(stepKind(event.activityId));
        a.independent=a.scored&&!a.assisted;
        // This is a recovery pattern, not a claim that the learner made an accidental slip.
        a.isolatedRecovery=a.independent&&a.errors===1;
        a.improvedWithSupport=a.scored&&a.assisted&&a.errors>0;
      }
      a.pattern=null;a.repeats=0;
    }
    return true;
  }
  function capture(id,items){
    const kind=stepKind(id);if(!kind)return [];
    const emitted=[];
    for(const item of items){
      if(sequence>=999999)break;
      const increment=sequence+1;
      const event={schemaVersion:'1.0.0',lessonId,sessionId,sequence:increment,eventId:`${sessionId}:${increment}`,activityId:id,interactionType:kind,
        action:item.action,expectedOutcome:item.expectedOutcome??{type:'activity_rule'},actualOutcome:item.actualOutcome??{},correctness:item.correctness??'undetermined',timestamp:Math.floor(now()/1000)*1000};
      if(consume(event))emitted.push(event);
    }
    return emitted;
  }
  function report(){
    const assessment=new Set(plan.lesson.finalAssessment.map(x=>x.step));
    const extras=new Map((plan.enhancements??[]).map(e=>[e.step,e.activity]));
    function signature(step){
      const rule=extras.get(step.id)??step.interaction;
      const label=id=>step.scene.objects.find(o=>o.id===id)?.label??'';
      let problem;
      switch(rule.kind){
        case 'match':problem=rule.pairs.map(p=>[label(p.object),label(p.target)].join(':')).sort();break;
        case 'sequence':problem=rule.order.map(label);break;
        case 'choose':problem=[label(rule.answer),rule.options.map(label).sort()];break;
        case 'move':problem=[label(rule.object),label(rule.target)];break;
        case 'transform':problem=[label(rule.object),rule.goalDegrees,rule.goalPercent,rule.goalAnchor];break;
        default:problem=step.scene.objects.map(o=>`${o.shape}:${o.label}`).sort();
      }
      return JSON.stringify([rule.kind,problem]).toLowerCase();
    }
    const objectiveById=new Map(plan.lesson.objectives.map(x=>[x.id,x.concepts]));
    const conceptIds=step=>{
      const mapped=[...plan.lesson.checks,...plan.lesson.finalAssessment].filter(check=>check.step===step.id).flatMap(check=>check.objectives.flatMap(id=>objectiveById.get(id)??[]));
      // A multi-concept scene without explicit check attribution is not proof about each concept.
      return mapped.length||step.phase==='assess'?step.concepts.filter(id=>mapped.includes(id)):step.concepts.length===1?step.concepts:[];
    };
    const concepts=plan.lesson.concepts.map(concept=>{
      const related=steps.filter(step=>conceptIds(step).includes(concept.id));
      const independent=related.filter(step=>evidence.get(step.id).independent);
      const assessmentSuccess=independent.some(step=>assessment.has(step.id));
      const distinct=new Set(independent.map(signature)).size;
      const varied=new Set(independent.map(step=>stepKind(step.id))).size>1;
      const supported=related.filter(step=>{const a=evidence.get(step.id);return a.finished&&a.scored&&!a.independent;}).length;
      const repeated=related.some(step=>{const a=evidence.get(step.id);return a.repeatedResponse&&!a.independent;});
      const hasPartial=related.some(step=>{const a=evidence.get(step.id);return a.scored||a.correctParts>0||a.explored;});
      const status=distinct>=2&&assessmentSuccess&&!repeated?'demonstrated':repeated?'needs_practice':hasPartial?'partial':'insufficient';
      return {id:concept.id,name:concept.name,status,independentActivities:independent.length,distinctIndependentTasks:distinct,assistedActivities:supported,improvedWithSupport:related.some(s=>evidence.get(s.id).improvedWithSupport),independentAssessment:assessmentSuccess,variedTaskTypes:varied,
        supportPattern:repeated?'repeated_response':related.some(s=>evidence.get(s.id).isolatedRecovery)?'recovered_once':related.some(s=>evidence.get(s.id).ambiguous>0)?'ambiguous_response':'none'};
    });
    const activities=steps.filter(step=>evidence.get(step.id).finished).map(step=>{const a=evidence.get(step.id);return{activityId:step.id,phase:step.phase,evidence:a.scored?(a.independent?'independent':'supported'):'participation',hintsUsed:a.hints,highestHintLevel:a.level,improvedWithSupport:a.improvedWithSupport};});
    const strengths=concepts.filter(c=>c.status==='demonstrated').map(c=>({conceptId:c.id,kind:'consistent_independent_work'}));
    const target=concepts.find(c=>c.status==='needs_practice')??concepts.find(c=>c.status==='partial'||c.status==='insufficient');
    const next=target?{kind:target.status==='insufficient'?'try_new_example':'practice_concept',conceptId:target.id}:{kind:'try_new_example',conceptId:concepts[0]?.id??null};
    return {schemaVersion:REPORT_VERSION,lessonId,sessionId,concepts,activitiesCompleted:activities,hintsUsed:[...evidence.values()].reduce((n,s)=>n+s.hints,0),strengths,suggestedNext:next};
  }
  const snapshot=id=>({...evidence.get(id)});
  return {capture,consume,snapshot,report,events:()=>[...records],checkpoint:()=>({sequence,steps:Object.fromEntries([...evidence].map(([id,s])=>[id,{...s}]))})};
}
