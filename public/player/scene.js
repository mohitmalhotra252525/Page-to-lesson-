import {initialPose} from './core.js';
const ns='http://www.w3.org/2000/svg';
const el=(tag,attrs={},...children)=>{
  const node=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
  node.append(...children);return node;
};
const attr=(node,attrs)=>{for(const [k,v] of Object.entries(attrs)){const next=String(v);if(node.getAttribute(k)!==next)node.setAttribute(k,next);}};
const styleToken={
  neutral:['#f2edf6','#796984','#352b43'],violet:['#e9ddff','#8354d8','#4c2689'],teal:['#d9f5ed','#388778','#17594f'],amber:['#fff0c8','#b07926','#70470c'],blue:['#dceafa','#427ec3','#23466e'],
};
function lines(text,cap){
  const chunks=[];
  for(const word of text.split(/\s+/gu)){
    const chars=Array.from(word);
    if(chars.length>cap){for(let i=0;i<chars.length;i+=cap)chunks.push(chars.slice(i,i+cap).join(''));}
    else if(chunks.length&&Array.from(chunks.at(-1)).length+chars.length+1<=cap)chunks[chunks.length-1]+=' '+word;
    else chunks.push(word);
  }
  if(chunks.length>3){chunks.length=3;chunks[2]=chunks[2].slice(0,cap-1)+'…';} return chunks;
}
const layers=['back','main','front'];
export function makeScene(holder,activity,t,send) {
  const {step,extra}=activity;
  const data=step.scene.objects;
  const objects=new Map(data.map(x=>[x.id,x]));
  const animatedIds=new Set([...step.scene.animations,...(extra?.animations??[])].map(a=>a.object));
  const layerById=new Map((extra?.placements??[]).map(x=>[x.object,x.layer]));
  const svg=el('svg',{class:'pp-svg',role:'img','aria-label':t.visual,dir:'auto'});
  const decor=el('g',{'aria-hidden':'true'}), relations=el('g',{'aria-hidden':'true'}), links=el('g',{'aria-hidden':'true'});
  const groups=Object.fromEntries(layers.map(key=>[key,el('g',{'data-layer':key})]));
  const dragged=el('g',{'data-layer':'pointer'});
  svg.append(decor,relations,...layers.map(l=>groups[l]),links,dragged);holder.replaceChildren(svg);
  const nodes=new Map(), positions=new Map();
  const edgeNodes=step.scene.relations.map(r=>{
    const line=el('line',{class:`pp-relation pp-rel-${r.kind}`});relations.append(line);return{line,...r};
  });
  const matchedLines=new Map();
  let coachIds=new Set(),coachDim=false;
  let animation=null, dragging=null, ghost=null, width=0,height=0,mx=34,my=32,isAnimating=false,disposed=false,handledObject=null,stopClick=0;
  const rectFor=o=>({w:Math.min(width*.42,({small:106,medium:140,large:174})[o.size]),h:({small:51,medium:61,large:72})[o.size]});
  const screen=({x,y})=>({x:mx+x*(width-2*mx), y:my+y*(height-2*my)});
  const unproject=({x,y})=>({x:(x-mx)/(width-2*mx),y:(y-my)/(height-2*my)});
  const point=e=>{const r=svg.getBoundingClientRect();return {x:(e.clientX-r.left)*width/r.width,y:(e.clientY-r.top)*height/r.height};};
  const groupFor=o=>groups[layerById.get(o.id)??'main'];
  const activityPoses=()=>activity.visuals();
  let compiledGoal=null;
  function drawObjects(){
    for(const layer of layers)groups[layer].replaceChildren(); nodes.clear(); decor.replaceChildren();
    if(activity.kind==='transform' && activity.rule.goalAnchor){
      compiledGoal=el('g',{class:'pp-goal',role:'presentation'},el('circle',{r:24}),el('path',{d:'M-8 0h16m-8-8v16'}),el('title',{},t.goalSpot));decor.append(compiledGoal);
    }
    for(const o of data){
      const {w,h}=rectFor(o),[fill,stroke,ink]=styleToken[o.tone];
      const g=el('g',{class:'pp-object','data-object':o.id,'data-tone':o.tone,'aria-label':o.label});
      const hit=el('rect',{x:-w/2,y:-Math.max(h,48)/2,width:w,height:Math.max(h,48),rx:12,class:'pp-hit'});
      const border=el('rect',{x:-w/2-4,y:-h/2-4,width:w+8,height:h+8,rx:15,class:'pp-object-focus'});
      const target=el('rect',{x:-w/2-2,y:-h/2-2,width:w+4,height:h+4,rx:16,class:'pp-object-target'});
      const graphic=el('g',{class:'pp-shape'});
      let shape, textY=0;
      const base={fill,stroke,'stroke-width':2,'vector-effect':'non-scaling-stroke'};
      switch(o.shape){
        case 'card': case 'rectangle':shape=el('rect',{...base,x:-w/2,y:-h/2,width:w,height:h,rx:o.shape==='card'?14:5});break;
        case 'circle':shape=el('circle',{...base,r:Math.min(w,h)/2});break;
        case 'arrow':shape=el('path',{...base,d:`M${-w*.4} -9 H${w*.13} V-20 L${w*.45} 0 L${w*.13} 20 V9 H${-w*.4}Z`});textY=29;break;
        case 'line': case 'polygon':{
          const center=screen(o.anchor);
          const pts=o.points.map(p=>screen(p)).map(p=>`${p.x-center.x},${p.y-center.y}`).join(' ');
          shape=el(o.shape==='line'?'polyline':'polygon',{...base,points:pts,fill:o.shape==='line'?'none':fill,'stroke-linejoin':'round'});textY=Math.min(h*.57,35);break;
        }
        case 'number_line':{
          shape=el('g',{fill:'none',stroke,'stroke-width':2});
          shape.append(el('path',{d:`M${-w*.46} 0H${w*.46}m-5-5 5 5-5 5m${-w*.92+10}-10 -5 5 5 5`}));
          textY=20;break;
        }
        case 'label':shape=el('rect',{x:-w/2,y:-h/2,width:w,height:h,rx:9,fill:'#fff',stroke:'#e3d9ed'});break;
      }
      if(shape)graphic.append(shape);
      const cap=Math.max(9,Math.floor((w-12)/7.2));const parts=lines(o.label,cap);
      if(o.shape==='circle' && parts.some(p=>Array.from(p).length>7))textY=h/2+9;
      const label=el('text',{class:'pp-object-label','text-anchor':'middle',fill:ink,dir:'auto'});
      parts.forEach((part,i)=>label.append(el('tspan',{x:0,y:textY+4+(i-(parts.length-1)/2)*14},part)));
      g.append(el('title',{},o.label),target,border,graphic,label,hit);
      groupFor(o).append(g);nodes.set(o.id,{g,graphic,label,w,h});
    }
  }
  function paint(){
    if(!width||disposed)return;
    const snap=activity.snapshot(), poses=activityPoses();
    const hover=dragging?.hover;
    for(const o of data){
      const {g,graphic,label}=nodes.get(o.id);
      const model={...initialPose(o),...(poses.get(o.id)??{}),...(animatedIds.has(o.id)?animation?.get(o.id)??{}:{})};
      const p=(ghost?.id===o.id)?ghost.point:screen(model.anchor);
      positions.set(o.id,p);
      attr(g,{transform:`translate(${p.x} ${p.y})`,opacity:model.visible?model.opacity:0});
      attr(graphic,{transform:`rotate(${model.degrees}) scale(${model.percent/100})`});
      const selected=snap.selected===o.id;
      g.classList.toggle('is-selected',selected);g.classList.toggle('is-target',activity.isTarget(o.id)&&!snap.done);
      g.classList.toggle('is-coached',coachIds.has(o.id));g.classList.toggle('is-muted-coach',coachDim&&!coachIds.has(o.id)&&coachIds.size>0);
      g.classList.toggle('is-hover',hover===o.id);g.classList.toggle('is-glow',model.highlight>.12);
      g.classList.toggle('is-done',snap.dropped.has(o.id)||[...snap.dropped.values()].includes(o.id));
      g.classList.toggle('is-concealed',!model.visible||model.opacity<.08);
      g.classList.toggle('is-action',!snap.done&&!isAnimating&&(activity.isSource(o.id)||activity.isTarget(o.id)||activity.kind==='sequence'||activity.kind==='choose'));
      g.classList.toggle('is-draggable',!snap.done&&!isAnimating&&activity.isSource(o.id));
      const docked=activity.kind==='move'&&snap.dropped.has(o.id);
      label.setAttribute('visibility',docked?'hidden':'visible');
    }
    for(const r of edgeNodes){const a=positions.get(r.from),b=positions.get(r.to);attr(r.line,{x1:a.x,y1:a.y,x2:b.x,y2:b.y});}
    if(compiledGoal){const p=screen(activity.rule.goalAnchor);attr(compiledGoal,{transform:`translate(${p.x} ${p.y})`});}
    for(const [id,line] of matchedLines)if(!snap.dropped.has(id)){line.remove();matchedLines.delete(id);}
    if(activity.kind==='match')for(const [a,b] of snap.dropped){
      let line=matchedLines.get(a);
      if(!line){line=el('line',{class:'pp-match-link'});links.append(line);matchedLines.set(a,line);}
      const from=positions.get(a),to=positions.get(b);attr(line,{x1:from.x,y1:from.y,x2:to.x,y2:to.y});
    }
  }
  function clearPointer(repaint=true){
    if(!dragging)return;
    const state=dragging; dragging=null;ghost=null;
    if(nodes.has(state.id))groupFor(objects.get(state.id)).append(nodes.get(state.id).g);
    if(svg.hasPointerCapture(state.pointer))svg.releasePointerCapture(state.pointer);
    if(repaint)paint();
  }
  function resize(){
    const r=holder.getBoundingClientRect();
    const w=Math.round(r.width),h=Math.round(r.height);
    if(w<20||h<20||w===width&&h===height)return;
    clearPointer(false);width=w;height=h;mx=Math.min(82,Math.max(40,width*.13));my=Math.min(54,height*.18);
    svg.setAttribute('viewBox',`0 0 ${width} ${height}`);drawObjects();paint();
  }
  const observer=new ResizeObserver(resize);observer.observe(holder);resize();
  function targetAt(p){
    let candidate=null,distance=Infinity;
    for(const [id,pos] of positions){
      if(!activity.isTarget(id))continue;
      const r=nodes.get(id);
      if(Math.abs(p.x-pos.x)<=r.w/2+12&&Math.abs(p.y-pos.y)<=r.h/2+12){
        const d=Math.hypot(p.x-pos.x,p.y-pos.y);if(d<distance){candidate=id;distance=d;}
      }
    }return candidate;
  }
  svg.addEventListener('pointerdown',e=>{
    const id=e.target.closest('[data-object]')?.dataset.object;
    if(!e.isPrimary||e.button!==0||isAnimating||activity.snapshot().done||!id||!activity.isSource(id)||dragging)return;
    const p=point(e);dragging={id,pointer:e.pointerId,start:p,hover:null,active:false};svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove',e=>{
    if(dragging?.pointer!==e.pointerId)return;
    const p=point(e);
    if(!dragging.active && Math.hypot(p.x-dragging.start.x,p.y-dragging.start.y)>7){dragging.active=true;dragged.append(nodes.get(dragging.id).g);}
    if(!dragging.active)return;
    ghost={id:dragging.id,point:p};dragging.hover=targetAt(p);paint();
  });
  svg.addEventListener('pointerup',e=>{
    if(dragging?.pointer!==e.pointerId)return;
    const {id,active}=dragging,p=point(e),target=targetAt(p);
    handledObject=id;stopClick=performance.now()+100;clearPointer(false);
    if(!active)send({type:'select',id});
    else if(activity.kind==='transform')send({type:'position',...unproject(p)});
    else send({type:'drop',id,target});
  });
  svg.addEventListener('pointercancel',()=>clearPointer());svg.addEventListener('lostpointercapture',()=>clearPointer());
  svg.addEventListener('click',e=>{
    if(isAnimating)return;
    const id=e.target.closest('[data-object]')?.dataset.object;if(id && !(id===handledObject&&performance.now()<stopClick))send({type:'select',id});
  });
  return {paint,coachFocus(ids,dim=false){const key=ids.join(' ');if(key===Array.from(coachIds).join(' ')&&coachDim===dim)return;coachIds=new Set(ids);coachDim=dim;paint();},animate(frame){animation=frame;paint();},clearAnim(){animation=null;},lock(value){isAnimating=value;if(value)clearPointer();paint();},
    destroy(){disposed=true;clearPointer(false);observer.disconnect();holder.replaceChildren();}};
}
