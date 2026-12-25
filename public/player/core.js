const wrap = n => ((n+180)%360+360)%360-180;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const nearby=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)<=.075;
export const initialPose=object=>({anchor:{...object.anchor},degrees:0,percent:100,opacity:1,visible:true,highlight:0});

export function makeActivity(step,extra,saved=null) {
  const rule=extra?.activity??step.interaction, kind=rule.kind;
  const groups=new Map((extra?.groups??[]).map(g=>[g.id,g]));
  const objects=new Map(step.scene.objects.map(o=>[o.id,o]));
  const pairs=kind==='match'?rule.pairs:[];
  let selected=null, dropped=new Map(), order=[], verdict='idle', done=false, attempts=0, hintIndex=-1;
  let sample=0, visited=new Set([0]), combined=false;
  const pose=kind==='transform'?initialPose(objects.get(rule.object)):null;
  const outcome=(success)=>{attempts++;verdict=success?'correct':'retry';done=done||success;return success;};
  function isSource(id) { return kind==='move'?id===rule.object:kind==='match'?pairs.some(p=>p.object===id)&&!dropped.has(id):kind==='transform'?id===rule.object&&!!rule.goalAnchor:false; }
  function isTarget(id) { return kind==='move'?id===rule.target:kind==='match'?pairs.some(p=>p.target===id):false; }
  function deposit(from,to) {
    if(!isSource(from))return;
    const expected=kind==='move'?rule.target:pairs.find(p=>p.object===from).target;
    if(to!==expected){outcome(false);selected=null;return;}
    dropped.set(from,to);selected=null;
    if(kind==='move'||dropped.size===pairs.length)outcome(true);else verdict='partial';
  }
  function select(id) {
    if(!objects.has(id)||done)return;
    if(kind==='choose' && rule.options.includes(id)){selected=id;outcome(id===rule.answer);}
    else if(kind==='move'||kind==='match'){
      if(isSource(id)){selected=selected===id?null:id;verdict='idle';}
      else if(isTarget(id)&&selected)deposit(selected,id);
    } else if(kind==='sequence'&&rule.order.includes(id)&&!order.includes(id)){order.push(id);verdict='idle';}
  }
  function dispatch(action) {
    const {type,id,index,by,target}=action;
    if(type==='hint'){hintIndex=(hintIndex+1)%step.feedback.hints.length;return;}
    if(done && !(kind==='experiment'&&type==='sample'))return;
    if(type==='select'){select(id);return;}
    if(type==='drop'&&['move','match'].includes(kind)){deposit(id,target);return;}
    if(type==='reorder'&&kind==='sequence'&&Number.isInteger(index)&&Math.abs(by)===1){
      const to=index+by;
      if(index>=0&&index<order.length&&to>=0&&to<order.length){[order[index],order[to]]=[order[to],order[index]];verdict='idle';}
      return;
    }
    if(type==='remove'&&kind==='sequence'&&Number.isInteger(index)&&index>=0&&index<order.length){order.splice(index,1);verdict='idle';return;}
    if(kind==='transform'){
      if(type==='rotate'&&Object.hasOwn(rule,'goalDegrees')&&Math.abs(by)===15){pose.degrees=wrap(pose.degrees+by);verdict='idle';}
      if(type==='scale'&&Object.hasOwn(rule,'goalPercent')&&Math.abs(by)===10){pose.percent=clamp(pose.percent+by,50,150);verdict='idle';}
      if(type==='position'&&rule.goalAnchor&&Number.isFinite(action.x)&&Number.isFinite(action.y)){
        pose.anchor={x:clamp(action.x,0,1),y:clamp(action.y,0,1)};verdict='idle';
      }
    }
    if(type==='assemble'&&kind==='assemble'&&typeof action.combined==='boolean'){combined=action.combined;verdict='idle';return;}
    if(type==='sample'&&kind==='experiment'&&Number.isInteger(index)&&index>=0&&index<rule.states.length){sample=index;visited.add(index);return;}
    if(type==='check'){
      if(kind==='observe')outcome(true);
      if(kind==='sequence'&&order.length===rule.order.length)outcome(equal(order,rule.order));
      if(kind==='transform')outcome((!Object.hasOwn(rule,'goalDegrees')||wrap(rule.goalDegrees)===pose.degrees)&&
        (!Object.hasOwn(rule,'goalPercent')||rule.goalPercent===pose.percent)&&(!rule.goalAnchor||nearby(rule.goalAnchor,pose.anchor)));
      if(kind==='assemble')outcome(combined===(rule.goal==='combine'));
      if(kind==='experiment'&&visited.size>=2)outcome(true);
    }
  }
  function visuals() {
    const poses=new Map();
    if(kind==='move')for(const [id,to] of dropped)poses.set(id,{anchor:{...objects.get(to).anchor}});
    if(kind==='transform')poses.set(rule.object,{...pose,anchor:{...pose.anchor}});
    if(kind==='assemble'&&combined){
      const group=groups.get(rule.group);
      group.objects.forEach((id,i)=>poses.set(id,{anchor:{x:clamp(group.combinedAt.x+(i-(group.objects.length-1)/2)*.035,0,1),y:group.combinedAt.y}}));
    }
    if(kind==='experiment')for(const e of rule.states[sample].effects){const {object,...update}=e;poses.set(object,update);}
    return poses;
  }
  const validAttempt=(n)=>Number.isSafeInteger(n)&&n>=0&&n<=100000;
  function restore(value) {
    if(!value||typeof value!== 'object'||value.kind!==kind||!validAttempt(value.attempts))return;
    const validOrder=Array.isArray(value.order)&&value.order.length<=8&&new Set(value.order).size===value.order.length&&value.order.every(id=>kind==='sequence'&&rule.order.includes(id));
    if(!validOrder||!Array.isArray(value.dropped)||value.dropped.length>6)return;
    const pairsForKind=kind==='move'?[{object:rule.object,target:rule.target}]:pairs;
    if(value.dropped.some(entry=>!Array.isArray(entry)||entry.length!==2||!pairsForKind.some(p=>p.object===entry[0]&&p.target===entry[1]))||new Set(value.dropped.map(e=>e[0])).size!==value.dropped.length)return;
    let checked=false;
    if(kind==='sequence')checked=equal(value.order,rule.order);
    if(kind==='move'||kind==='match')checked=value.dropped.length===pairsForKind.length;
    if(kind==='choose')checked=value.selected===rule.answer;
    if(kind==='observe')checked=true;
    if(kind==='assemble')checked=typeof value.combined==='boolean'&&value.combined===(rule.goal==='combine');
    if(kind==='transform'){
      const p=value.pose;
      if(!p||!Number.isInteger(p.degrees)||wrap(p.degrees)!==p.degrees||p.degrees%15!==0||!Number.isInteger(p.percent)||p.percent<50||p.percent>150||p.percent%10!==0||![p.anchor?.x,p.anchor?.y].every(x=>Number.isFinite(x)&&x>=0&&x<=1))return;
      pose.anchor={x:p.anchor.x,y:p.anchor.y};pose.degrees=p.degrees;pose.percent=p.percent;
      checked=(!Object.hasOwn(rule,'goalDegrees')||wrap(rule.goalDegrees)===pose.degrees)&&(!Object.hasOwn(rule,'goalPercent')||rule.goalPercent===pose.percent)&&(!rule.goalAnchor||nearby(rule.goalAnchor,pose.anchor));
    }
    if(kind==='experiment'){
      const inRange=x=>Number.isInteger(x)&&x>=0&&x<rule.states.length;
      if(!inRange(value.sample)||!Array.isArray(value.visited)||value.visited.length>6||!value.visited.every(inRange)||!value.visited.includes(value.sample))return;
      sample=value.sample;visited=new Set(value.visited);checked=visited.size>=2;
    }
    attempts=value.attempts;done=checked&&value.done===true&&attempts>0;verdict=done?'correct':'idle';
    order=[...value.order];dropped=new Map(value.dropped);combined=value.combined===true;
    if(kind==='choose'&&objects.has(value.selected))selected=value.selected;
  }
  restore(saved);
  const checkpoint=()=>({kind,attempts:Math.min(attempts,100000),done,order:[...order],dropped:[...dropped],selected:kind==='choose'?selected:null,
    combined,sample,visited:[...visited],pose:pose?{degrees:pose.degrees,percent:pose.percent,anchor:{...pose.anchor}}:null});
  return {kind,rule,step,extra,isSource,isTarget,dispatch,visuals,checkpoint,
    snapshot:()=>({selected,dropped:new Map(dropped),order:[...order],verdict,done,attempts,hintIndex,sample,visited:visited.size,combined,pose:pose?{...pose,anchor:{...pose.anchor}}:null})};
}

const lerp=(a,b,t)=>a+(b-a)*t;
export function frameOf(objects,ops,elapsed) {
  const values=new Map(objects.map(o=>[o.id,initialPose(o)]));
  let time=elapsed;
  for(const op of ops){
    if(time<0)break;
    const t=clamp(time/op.ms,0,1),e=t*t*(3-2*t), p=values.get(op.object);
    switch(op.kind){
      case 'highlight':p.highlight=Math.sin(Math.PI*t);break;
      case 'fade_in':p.opacity=e;p.visible=true;break;
      case 'fade_out':p.opacity=1-e;p.visible=t<1;break;
      case 'rotate_to':p.degrees=lerp(p.degrees,op.degrees,e);break;
      case 'scale_to':p.percent=lerp(p.percent,op.percent,e);break;
      case 'translate_to':{const d=values.get(op.destination).anchor;p.anchor={x:lerp(p.anchor.x,d.x,e),y:lerp(p.anchor.y,d.y,e)};break;}
    }
    if(t<1)break;
    time-=op.ms;
  }
  return values;
}

export function makeTimeline({objects,ops,schedule,cancel,now,render,change=()=>{},reduced=false}) {
  const total=ops.reduce((n,op)=>n+op.ms,0);
  let state='idle',elapsed=0,last=0,job=null;
  const emit=()=>change(state);
  function cancelJob(){if(job!==null){cancel(job);job=null;}}
  function next(){
    job=null;if(state!=='running')return;
    const present=now();elapsed=clamp(elapsed+Math.max(0,present-last),0,total);last=present;
    render(frameOf(objects,ops,elapsed));
    if(elapsed>=total){state='finished';emit();}else job=schedule(next);
  }
  function play(){
    if(!ops.length||state==='running')return;
    if(state!=='paused')elapsed=0;
    if(reduced){elapsed=total;render(frameOf(objects,ops,elapsed));state='finished';emit();return;}
    state='running';last=now();render(frameOf(objects,ops,elapsed));emit();job=schedule(next);
  }
  function pause(){if(state!=='running')return;cancelJob();state='paused';emit();}
  function reset(){cancelJob();elapsed=0;state='idle';emit();}
  return {play,pause,reset,finish(){if(!total)return;cancelJob();elapsed=total;render(frameOf(objects,ops,elapsed));state='finished';emit();},destroy(){cancelJob();state='idle';},state:()=>state};
}
