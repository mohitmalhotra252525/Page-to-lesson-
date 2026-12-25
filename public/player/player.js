import {makeActivity,makeTimeline} from './core.js';
import {makeScene} from './scene.js';
import {strings} from './strings.js';
import {observations} from '../teacher/observe.js';
import {teacherModel} from '../teacher/model.js';
import {newSessionId} from '../teacher/progress.js';
import {coachStrings,teachingDecision,teachingHint,supportive,gentleRetry} from '../teacher/coach.js';
import {alternativeCards,reportCard} from '../teacher/ui.js';

export const h=(tag,cls,...children)=>{
  const e=document.createElement(tag);if(cls)e.className=cls;e.append(...children.filter(x=>x!==null&&x!==undefined));return e;
};
export const button=(text,click,cls='',key=null)=>{
  const b=h('button',`pp-button ${cls}`,text);b.type='button';b.addEventListener('click',click);if(key)b.dataset.key=key;return b;
};
const dot=(side)=>side==='prev'?'←':'→';
const kindNames={observe:'DEMONSTRATION',move:'DRAG & DROP',match:'MATCHING',sequence:'ORDERING',choose:'VISUAL CHALLENGE',transform:'TRANSFORMATION',assemble:'GROUPING',experiment:'EXPERIMENT'};
const hiKinds={observe:'प्रदर्शन',move:'खींचो और छोड़ो',match:'जोड़ी बनाओ',sequence:'क्रम लगाओ',choose:'दृश्य चुनौती',transform:'रूप बदलो',assemble:'समूह',experiment:'प्रयोग'};

export function mountPlayer(root,plan,{demo=false,onClose=null,progressData=null,managed=null}={}) {
  const t=strings(plan.language), guidance=coachStrings(plan.language);
  const locale=plan.language?.split('-')[0];const kinds=locale==='hi'?hiKinds:kindNames;
  const lesson=plan.lesson,steps=lesson.steps,extras=new Map((plan.enhancements??[]).map(x=>[x.step,x]));
  let index=0,timeline=null,completed=false,disposed=false,current=null;
  const restored=progressData?.saved?.activities?.length===steps.length?progressData.saved:null;
  const lessonId=progressData?.lessonId??null;
  let sessionId=managed?.sessionId??restored?.sessionId??newSessionId(), saving=Boolean(restored), savedCopy=Boolean(progressData?.saved);
  let coach=teacherModel(plan,{lessonId,sessionId,saved:restored?.coach});
  let sessions=steps.map((step,i)=>makeActivity(step,extras.get(step.id),restored?.activities[i]));
  let cleanupStep=()=>{};
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const slowDevice=typeof navigator.deviceMemory==='number'&&navigator.deviceMemory<=1;
  const wrap=h('section','pp-player');wrap.lang=plan.language;wrap.dir=['ur','ar','fa','he'].includes(locale)?'rtl':'ltr';
  const mount=h('div','pp-step-slot');
  const progress=h('ol','pp-progress');progress.setAttribute('aria-label',t.step);
  const title=h('h1','pp-lesson-title',lesson.title);title.tabIndex=-1;
  const close=onClose?button(`✕`,onClose,'pp-icon-button','close'):null;
  if(close)close.setAttribute('aria-label',t.close);
  const top=h('header','pp-top',h('div','pp-top-title',h('div','pp-eyebrow',h('span','pp-badge-dot'),demo?t.preview:t.live),title),close);
  const saveStatus=h('p','pt-storage-status',restored?guidance.restored:guidance.localNote);saveStatus.setAttribute('role','status');
  const saveControl=button('',()=>{
    if(savedCopy||saving){
      const erased=progressData?.store.forget();saving=false;
      if(erased){savedCopy=false;saveStatus.textContent=guidance.forgotten;}
      else saveStatus.textContent=guidance.eraseFailed;
      syncSaveButton();return;
    }
    saving=true;persist(true);syncSaveButton();
  },'pp-text','local-progress');
  function syncSaveButton(){saveControl.textContent=`${savedCopy?'✓ ':'◇ '}${savedCopy?guidance.forget:guidance.local}`;}
  function persist(showMessage=false){
    if(!saving)return;
    const result=progressData?.store.write({sessionId,index,finished:completed,activities:sessions.map(a=>a.checkpoint()),coach:coach.checkpoint()})??'unavailable';
    if(result==='saved') {savedCopy=true;if(showMessage)saveStatus.textContent=guidance.saved;}
    else {saving=false;if(result==='conflict')savedCopy=true;saveStatus.textContent=result==='conflict'?guidance.conflict:guidance.unavailable;}
    syncSaveButton();
  }
  syncSaveButton();
  const barrier=h('section','pp-instruction-row pp-family-gate');barrier.hidden=true;barrier.setAttribute('role','status');
  let timer=null, checking=false;
  function pause(message){
    if(!managed||disposed||completed)return;
    barrier.hidden=!message;mount.hidden=!!message;progress.hidden=!!message;
    if(message){timeline?.pause();barrier.replaceChildren(h('h2',null,'Let’s pause here'),h('p',null,message),button('Check again',checkAccess,'pp-secondary'));}
    else barrier.replaceChildren();
  }
  async function checkAccess(){if(!managed||checking||completed||disposed)return;checking=true;try{pause(await managed.check());}finally{checking=false;}}
  const onFamilyVisible=()=>{if(!document.hidden)void checkAccess();};
  if(managed){timer=setInterval(checkAccess,10000);document.addEventListener('visibilitychange',onFamilyVisible);}
  wrap.append(top,progress,managed?h('p','pp-managed-label','Managed learning · ',managed.nickname):h('div','pt-storage',saveControl,saveStatus),barrier,mount);root.replaceChildren(wrap);
  function showProgress(){
    progress.replaceChildren(...steps.map((s,i)=>{
      const done=sessions[i].snapshot().done;
      const enabled=sessions.slice(0,i).every(a=>a.snapshot().done);
      const b=button(done&&i!==index?'✓':String(i+1),()=>show(i),'pp-progress-button');
      b.setAttribute('aria-label',`${t.step} ${i+1}: ${t[s.phase]}${done?`, ${t.completed}`:''}`);
      b.disabled=!enabled||Boolean(managed&&completed);b.title=enabled?t[s.phase]:t.laterStep;
      if(i===index&&!completed)b.setAttribute('aria-current','step');
      const item=h('li',done?'is-complete':null,b);return item;
    }));
  }
  function doneScreen(){
    cleanupStep();timeline=null;completed=true;showProgress();persist();
    const heading=h('h2','pp-finish-title',t.finished);heading.tabIndex=-1;
    const sharing=h('p','pp-managed-label');sharing.setAttribute('role','status');
    const report=coach.report();
    if(managed){
      sharing.textContent='Saving this report to your family account…';
      const sendReport=async()=>{
        try{await managed.complete(report);sharing.textContent='Report saved for your parent.';}
        catch(e){sharing.replaceChildren(e.message,' Your report can still be downloaded. ',button('Try saving again',sendReport,'pp-secondary'));}
      };void sendReport();
    }
    mount.replaceChildren(h('section','pp-finished',h('div','pp-finished-icon','✓'),heading,
      h('p',null,lesson.title),reportCard(report,guidance,h,button),managed?sharing:null,h('div','pp-action-row',button(t.again,async event=>{
        const retry=event.currentTarget;retry.disabled=true;
        const id=newSessionId();
        if(managed){try{await managed.begin(id);}catch(e){sharing.textContent=e.message;retry.disabled=false;return;}}
        sessions=steps.map(s=>makeActivity(s,extras.get(s.id)));sessionId=id;coach=teacherModel(plan,{lessonId,sessionId});show(0);
      },'primary'),onClose?button(t.close,onClose):null)));
    heading.focus();
  }
  function show(i,{quiet=false}={}){
    if(disposed||i<0||i>=steps.length||!sessions.slice(0,i).every(a=>a.snapshot().done))return;
    cleanupStep();index=i;completed=false;current=sessions[i];showProgress();persist();
    const s=current.step,kind=current.kind;
    const convert=plan.language.split('-')[0]==='hi'?(unit)=>new Intl.NumberFormat('hi').format(unit):String;
    const label=id=>s.scene.objects.find(o=>o.id===id)?.label??id;
    const eyebrow=h('div','pp-step-kicker',`${t.step} ${convert(i+1)} / ${convert(steps.length)}`,' ',h('span',null,kinds[kind]));
    const instruction=h('h2','pp-instruction',s.instruction);instruction.tabIndex=-1;
    const board=h('div','pp-board',h('span','pp-board-tag','⊡ ',t.scene));
    const holder=h('div',`pp-viewport ${['move','match','transform'].includes(kind)?'pp-touch-drag':''}`);
    board.append(holder);
    const feedback=h('div','pp-feedback');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');feedback.setAttribute('aria-atomic','true');
    const note=h('div','pt-coach');note.setAttribute('aria-label',guidance.coach);
    let cue=-1, useScaffold=true;
    const actionBox=h('div','pp-actions');
    const observeLine=h('p','pp-mini');
    const animationTools=h('div','pp-action-row pp-animation');
    const footer=h('footer','pp-footer');
    const back=button(`${dot('prev')} ${t.previous}`,()=>show(index-1),'pp-secondary');back.disabled=index===0;
    const resetting=button(`↻ ${t.reset}`,()=>{sessions[index]=makeActivity(s,extras.get(s.id));show(index);},'pp-text');
    const next=button(`${index===steps.length-1?t.finish:t.next} ${dot('next')}`,()=>{
      if(index===steps.length-1&&sessions.every(a=>a.snapshot().done))doneScreen();else show(index+1);
    },'primary','next');
    footer.append(back,resetting,next);
    const ops=[...s.scene.animations,...(current.extra?.animations??[])];
    function demoControls(){
      if(!ops.length)return;
      const state=timeline.state();const playText=state==='running'?t.pause:state==='paused'?t.resume:state==='finished'?t.replay:t.play;
      const before=document.activeElement?.dataset.key;
      const controls=[button(`${state==='running'?'Ⅱ':state==='finished'?'↻':'▶'} ${playText}`,()=>{if(state==='running')timeline.pause();else{if(state!=='paused'){coach.capture(s.id,[{action:'demonstration_used'}]);persist();}timeline.play();}},'pp-secondary','animate')];
      if(['running','paused'].includes(state))controls.push(button(t.skip,()=>timeline.finish(),'pp-text','skip'));
      animationTools.replaceChildren(...controls);
      if(before==='animate'||before==='skip')animationTools.querySelector('[data-key="animate"]')?.focus({preventScroll:true});
    }
    const helpText={observe:t.lookHelp,move:t.tapHelp,match:t.tapHelp,choose:t.selectHelp,sequence:t.sequenceHelp,transform:t.transformHelp,assemble:t.assembleHelp,experiment:t.experimentHelp};
    const words=lesson.vocabulary.filter(word=>s.concepts.includes(word.concept));
    const dictionary=words.length?h('details','pt-words',h('summary',null,guidance.words),h('dl',null,...words.flatMap(word=>[h('dt',null,word.term),h('dd',null,supportive(word.meaning,guidance.generic))]))):null;
    dictionary?.addEventListener('toggle',()=>{if(dictionary.open&&current.step.id===s.id&&!current.snapshot().done){coach.capture(s.id,[{action:'scaffold_used'}]);persist();}});
    const sidebar=h('aside',`pp-controls${quiet?' pt-quiet':''}`,h('div','pp-control-title',h('span','pp-control-icon','✦'),h('h3',null,t[s.phase])),h('p','pp-help',quiet?guidance.less:helpText[kind]),actionBox,observeLine,animationTools,feedback,
      h('div','pp-action-row pp-help-row',button(`◇ ${t.help}`,()=>send({type:'hint'}),'pp-text','hint')),note,dictionary);
    mount.replaceChildren(h('div','pp-instruction-row',eyebrow,instruction),h('div','pp-grid',board,sidebar),footer);
    const scene=makeScene(holder,current,t,send);
    timeline=makeTimeline({objects:s.scene.objects,ops,schedule:requestAnimationFrame,cancel:cancelAnimationFrame,now:()=>performance.now(),
      render:frame=>scene.animate(frame),change:state=>{scene.lock(['running','paused'].includes(state));demoControls();controls();},reduced:motion.matches||slowDevice});
    const onVisible=()=>{if(document.hidden)timeline.pause();};
    document.addEventListener('visibilitychange',onVisible);
    cleanupStep=()=>{document.removeEventListener('visibilitychange',onVisible);timeline?.destroy();scene.destroy();};
    function send(action){
      if(disposed)return;
      if(managed?.status()){pause(managed.status());return;}
      if(action.type!=='hint'&&['running','paused'].includes(timeline.state()))return;
      if(action.type!=='hint'&&(action.type!=='check'||kind!=='observe'))scene.clearAnim();
      const before=current.snapshot();current.dispatch(action);const after=current.snapshot();
      const changes=observations(current,action,before,after);
      if(changes.length){coach.capture(s.id,changes);persist();}
      if(action.type==='hint')cue=-1;
      scene.paint();controls();
    }
    const makeOption=(id,snap,disabled=false)=>{
      const selected=snap.selected===id, placed=snap.dropped.has(id)||[...snap.dropped.values()].includes(id), ordered=snap.order.includes(id);
      const b=button(`${placed?'✓ ':''}${label(id)}`,()=>send({type:'select',id}),'pp-choice',`object-${id}`);
      b.disabled=disabled||placed||ordered;b.setAttribute('aria-pressed',String(selected));return b;
    };
    const check=(text,key='check')=>button(text,()=>send({type:'check'}),'primary',key);
    function updateCoaching(snap){
      const teacherState=coach.snapshot(s.id),decision=teachingDecision(plan,coach,index);
      const hint=teachingHint(plan,current,teacherState.level,decision);
      const prior=note.contains(document.activeElement)?document.activeElement.dataset.key:null;
      const pieces=[];
      if(snap.verdict==='retry'){
        const message=decision.style==='alternate'?guidance.same:decision.style==='clarify'?guidance.ambiguous:guidance.tryClue;
        const prompt=h('p','pt-gentle',message);prompt.setAttribute('role','status');pieces.push(prompt);
      }
      if(hint){
        const group=h('section','pt-hint',h('div','pt-hint-title',h('span','pt-level',String(hint.level)),h('strong',null,hint.title)),h('p',null,hint.text));
        let focus=hint.focus;
        if(hint.cues){
          if(cue>=0){
            focus=hint.cues[cue];
            const marker=h('p','pt-example-step',`${cue+1} / ${hint.cues.length} · ${focus.map(label).join(' · ')}`);marker.setAttribute('role','status');group.append(marker);
          }
          group.append(button(cue<0?guidance.showSteps:cue+1<hint.cues.length?guidance.nextCue:guidance.hideCue,()=>{
            if(cue<0){coach.capture(s.id,[{action:'scaffold_used'}]);persist();}
            cue=cue+1>=hint.cues.length?-1:cue+1;updateCoaching(current.snapshot());
          },'pp-choice','coach-example'));
        }
        if(hint.compare?.length)group.append(alternativeCards(hint.compare,h));
        if(hint.scaffold&&!snap.done)group.append(button(useScaffold?guidance.allChoices:guidance.fewerChoices,()=>{useScaffold=!useScaffold;controls();},'pp-choice','coach-workload'));
        scene.coachFocus(focus,cue>=0||hint.scaffold===true&&useScaffold);pieces.push(group);
      }else scene.coachFocus([]);
      if((teacherState.level>=4||decision.style==='alternate')&&decision.review!==null)pieces.push(button(guidance.practice,()=>show(decision.review),'pp-secondary','coach-review'));
      if(decision.style==='stretch'&&snap.done)pieces.push(h('div','pt-stretch',h('p',null,guidance.stretchNote),button(guidance.stretch,()=>show(index+1,{quiet:true}),'pp-secondary','coach-stretch')));
      const summary=pieces.map(section=>section.textContent).join('|');
      if(summary!==note.dataset.content){
        note.dataset.content=summary;note.replaceChildren(...pieces);
        if(prior)Array.from(note.querySelectorAll('button')).find(b=>b.dataset.key===prior)?.focus({preventScroll:true});
      }
    }
    function controls(){
      const snap=current.snapshot(), rule=current.rule, playing=['running','paused'].includes(timeline?.state());
      const active=document.activeElement;
      const lastFocus=actionBox.contains(active)?active.dataset.key:null;
      const locked=snap.done||playing;
      const limited=useScaffold&&s.phase!=='assess'&&coach.snapshot(s.id).level>=4&&!snap.done;
      actionBox.classList.toggle('pt-scaffold',limited&&['match','sequence'].includes(kind));
      let elements=[];
      if(kind==='observe')elements=[check(t.observe)];
      if(kind==='move'||kind==='match'){
        let sources=kind==='move'?[rule.object]:rule.pairs.map(p=>p.object);
        const targets=kind==='move'?[rule.target]:rule.pairs.map(p=>p.target);
        if(limited&&kind==='match'){
          const focusSource=snap.selected??sources.find(id=>!snap.dropped.has(id));
          sources=sources.filter(id=>id===focusSource||snap.dropped.has(id));
        }
        elements=[h('p','pp-control-label',t.sources),h('div','pp-picks',...sources.map(id=>makeOption(id,snap,locked))),
          h('p','pp-control-label',t.targets),h('div','pp-picks',...targets.map(id=>makeOption(id,snap,locked||!snap.selected)))];
      }
      if(kind==='choose')elements=[h('p','pp-control-label',t.choose),h('div','pp-picks',...rule.options.map(id=>makeOption(id,snap,locked)))];
      if(kind==='sequence'){
        // A stable scene-derived ordering, independent of the solution array.
        let available=s.scene.objects.filter(o=>rule.order.includes(o.id)).sort((a,b)=>b.anchor.x-a.anchor.x||b.anchor.y-a.anchor.y).map(o=>o.id);
        if(limited&&snap.order.every((id,i)=>id===rule.order[i])&&snap.order.length<rule.order.length){
          const possible=available.filter(id=>!snap.order.includes(id)), cueId=rule.order[snap.order.length];
          const options=new Set([cueId,possible.find(id=>id!==cueId)]);available=available.filter(id=>options.has(id));
        }
        const move=(at,by)=>send({type:'reorder',index:at,by});
        const order=h('ol','pp-order',...snap.order.map((id,at)=>{
          const earlier=button('↑',()=>move(at,-1),'pp-small',`earlier-${id}`),later=button('↓',()=>move(at,1),'pp-small',`later-${id}`),remove=button('×',()=>send({type:'remove',index:at}),'pp-small',`remove-${id}`);
          earlier.setAttribute('aria-label',`${t.earlier}: ${label(id)}`);later.setAttribute('aria-label',`${t.later}: ${label(id)}`);remove.setAttribute('aria-label',`${t.remove}: ${label(id)}`);
          earlier.disabled=at===0;later.disabled=at===snap.order.length-1;
          return h('li',null,h('span',null,`${at+1}. ${label(id)}`),h('div',null,earlier,later,remove));
        }));
        const submit=check(t.check);submit.disabled=snap.order.length!==rule.order.length;
        elements=[h('div','pp-picks',...available.map(id=>makeOption(id,snap,locked))),h('p','pp-control-label',t.order),snap.order.length?order:h('p','pp-mini',t.orderEmpty),submit];
      }
      if(kind==='transform'){
        const buttons=[];
        const op=(text,type,by,key)=>button(text,()=>send({type,by}),'pp-choice',key);
        const pos=(text,x,y,key)=>button(text,()=>send({type:'position',x:snap.pose.anchor.x+x,y:snap.pose.anchor.y+y}),'pp-choice',key);
        if(Object.hasOwn(rule,'goalDegrees'))buttons.push(op(`↶ ${t.rotateLeft}`,'rotate',-15,'left-rotation'),op(`↷ ${t.rotateRight}`,'rotate',15,'right-rotation'));
        if(Object.hasOwn(rule,'goalPercent'))buttons.push(op(`− ${t.smaller}`,'scale',-10,'smaller'),op(`＋ ${t.larger}`,'scale',10,'larger'));
        if(rule.goalAnchor)buttons.push(pos(`← ${t.left}`,-.05,0,'move-left'),pos(`→ ${t.right}`,.05,0,'move-right'),pos(`↑ ${t.up}`,0,-.05,'move-up'),pos(`↓ ${t.down}`,0,.05,'move-down'));
        elements=[h('div','pp-picks',...buttons),check(t.check)];
      }
      if(kind==='assemble')elements=[h('div','pp-picks',button(t.combine,()=>send({type:'assemble',combined:true}),'pp-choice','combine'),button(t.separate,()=>send({type:'assemble',combined:false}),'pp-choice','separate')),check(t.check)];
      if(kind==='experiment'){
        const samples=rule.states.map((state,at)=>{
          const b=button(state.label,()=>send({type:'sample',index:at}),'pp-choice',`sample-${at}`);b.setAttribute('aria-pressed',String(snap.sample===at));return b;
        });
        const checkSeen=check(t.confirmSeen);checkSeen.disabled=snap.visited<2||snap.done;
        elements=[h('p','pp-control-label',rule.control),h('div','pp-picks',...samples),h('div','pp-observation',h('strong',null,t.changes),h('p',null,rule.states[snap.sample].observation)),checkSeen];
      }
      actionBox.replaceChildren(...elements);
      if(playing||(snap.done&&kind!=='experiment'))actionBox.querySelectorAll('button').forEach(b=>{b.disabled=true;});
      if(lastFocus){const replacement=Array.from(actionBox.querySelectorAll('button')).find(el=>el.dataset.key===lastFocus&&!el.disabled);if(replacement)replacement.focus({preventScroll:true});else if(snap.done)next.focus({preventScroll:true});}
      const message=snap.verdict==='correct'?`✓ ${supportive(s.feedback.success,guidance.neutralOK)}`:snap.verdict==='retry'?`↻ ${gentleRetry(current,guidance.neutralRetry)}`:snap.verdict==='partial'?`✓ ${t.paired}`:'';
      if(feedback.textContent!==message)feedback.textContent=message;
      feedback.className=`pp-feedback pp-${snap.verdict}`;
      if(kind==='match')observeLine.textContent=`${snap.dropped.size} / ${rule.pairs.length} ${t.matchCount}`;
      else if(kind==='transform')observeLine.textContent=[Object.hasOwn(rule,'goalDegrees')?`${snap.pose.degrees}°`:null,Object.hasOwn(rule,'goalPercent')?`${snap.pose.percent}%`:null].filter(Boolean).join(' · ');
      else if(kind==='experiment'&&snap.visited<2)observeLine.textContent=t.needTwo;
      else observeLine.textContent='';
      updateCoaching(snap);
      const currentDone=snap.done;
      if(next.disabled===currentDone){next.disabled=!currentDone;showProgress();}
      if(lastFocus&&snap.done&&!next.disabled&&document.activeElement===document.body)next.focus({preventScroll:true});
      next.title=currentDone?'':t.blocked;
    }
    demoControls();controls();instruction.focus({preventScroll:true});
  }
  const firstUnfinished=sessions.findIndex(a=>!a.snapshot().done);
  const furthest=firstUnfinished===-1?steps.length-1:firstUnfinished;
  index=restored?Math.min(furthest,Math.max(0,restored.index)):0;
  if(restored?.finished===true&&firstUnfinished===-1)doneScreen();else show(index);
  return {report:()=>coach.report(),observedEvents:()=>coach.events(),destroy(){if(disposed)return;disposed=true;clearInterval(timer);document.removeEventListener('visibilitychange',onFamilyVisible);cleanupStep();timeline=null;root.replaceChildren();},
    summary(){return sessions.map((s,i)=>({id:steps[i].id,done:s.snapshot().done,attempts:s.snapshot().attempts}));}};
}
