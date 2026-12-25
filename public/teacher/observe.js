// Only settled activity state crosses this boundary; never capture pointer paths, free text, or time-to-answer.
const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b);
const result=(action,actualOutcome={},correctness='undetermined',expectedOutcome={})=>({action,expectedOutcome:{type:'activity_rule',...expectedOutcome},actualOutcome,correctness});
export function observations(activity,action,before,after){
  const {kind,rule}=activity;
  if(action.type==='hint')return [result('hint_requested')];
  const list=[];
  if(action.type==='select'&&(before.selected!==after.selected||before.order.length!==after.order.length||after.attempts>before.attempts||after.dropped.size>before.dropped.size))list.push(result('object_selected',{object:action.id}));
  if(action.type==='sample'&&kind==='experiment'&&before.sample!==after.sample)list.push(result('variable_changed',{state:rule.states[after.sample].id,observedStates:after.visited}));
  if(['position','rotate','scale','assemble','remove','reorder'].includes(action.type)&&changed([before.pose,before.order,before.combined],[after.pose,after.order,after.combined]))list.push(result('activity_edited',{operation:action.type}));
  const placed=after.dropped.size>before.dropped.size;
  if(after.attempts>before.attempts||placed){
    const right=placed||after.verdict==='correct';
    let expected={},actual={},pattern=null,name='answer_checked',rating=right?'correct':'incorrect';
    if(kind==='match'||kind==='move'){
      const source=action.type==='drop'?action.id:before.selected;
      const target=action.type==='drop'?action.target:action.id;
      const expectedTarget=kind==='move'?rule.target:rule.pairs.find(pair=>pair.object===source)?.target;
      name=kind==='match'?'match_attempt':'placement_attempt';expected={target:expectedTarget};actual={source,target:target??null,method:action.type==='drop'?'drag':'selection'};
      if(!target)rating='ambiguous';else if(!right)pattern=`${source}:${target}`;
    }else if(kind==='choose'){
      expected={object:rule.answer};actual={object:action.id};if(!right)pattern=`choice:${action.id}`;
    }else if(kind==='sequence'){
      name='sequence_attempt';expected={order:[...rule.order]};actual={order:[...after.order]};
      const i=rule.order.findIndex((item,i)=>item!==after.order[i]);if(i>=0)pattern=`order:${i}:${after.order[i]}`;
    }else if(kind==='experiment'||kind==='observe'){
      name=kind==='experiment'?'observations_completed':'scene_observed';rating='undetermined';
      actual=kind==='experiment'?{observedStates:after.visited}:{};
    }else if(kind==='transform'){
      expected={checks:['goalDegrees','goalPercent','goalAnchor'].filter(key=>Object.hasOwn(rule,key))};
      actual={rotation:after.pose.degrees,size:after.pose.percent};
      if(!right)pattern=`pose:${after.pose.degrees}:${after.pose.percent}`;if(rule.goalAnchor&&!right)rating='ambiguous';
    }else if(kind==='assemble'){
      expected={combined:rule.goal==='combine'};actual={combined:after.combined};if(!right)pattern=`group:${after.combined}`;
    }
    list.push(result(name,{...actual,pattern,completesActivity:!before.done&&after.done},rating,expected));
  }
  if(!before.done&&after.done)list.push(result('activity_completed',{},kind==='observe'||kind==='experiment'?'undetermined':'correct'));
  return list;
}
