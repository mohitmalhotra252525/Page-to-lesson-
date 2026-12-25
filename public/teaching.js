import {openLesson} from './player/launch.js?v=child-tab-1';

export function teachingPanel({ confirmed, preferences, node, btn, icon, post, download, retake, revise, focusStatus, available }) {
  const root=node('section','planner');
  root.setAttribute('aria-label','Teaching plan');
  const status=node('div','planner-status'); status.setAttribute('aria-live','polite');
  const content=node('div','planner-content');
  const language=node('select');
  const level=node('select');
  const options=(field,values)=>values.forEach(([value,text])=>{const item=node('option',null,text);item.value=value;field.append(item);});
  options(language,[['source','Use page language'],['en','English'],['hi','हिंदी (Hindi)']]);
  options(level,[['','Not specified'],['beginner','Beginner'],['developing','Developing'],['independent','Independent']]);
  if(preferences){language.value=preferences.language;level.value=preferences.level==='unset'?'':preferences.level;}
  const header=node('div','planner-header',node('span','planner-mark',icon('sparkle')),node('div',null,node('p','result-kicker','TEACHING BRAIN'),node('h3',null,'Plan how I’ll learn')),node('span','planner-chip',available===true?'Planner connected':available===false?'Not connected':'Lesson design'));
  const form=node('form','planner-form',node('label',null,'Lesson language',language),node('label',null,'Reading level (optional)',level));
  const submit=node('button','btn primary',icon('sparkle'),'Create lesson plan');submit.type='submit';
  form.append(submit);
  let busy=false;
  const note=available===false?'You can save your page summary now. Lesson generation needs a connected AI provider.':'The planner uses confirmed text and descriptions to plan short, visual steps. It doesn’t receive your photos.';
  root.append(header,node('p','planner-note',note),form,status,content);
  const setDisabled=busy=>[language,level,submit].forEach(el=>{el.disabled=busy;});
  const heading=(text)=>{const h=node('h4','planner-result-title',text);h.tabIndex=-1;return h;};
  const startMessage='Checking the page and planning how to teach it…';
  function show(reply) {
    const hi=reply.language?.split('-')[0]==='hi';
    if(reply.status==='ready') {
      const plan=reply.plan, lesson=plan.lesson;
      const title=heading(lesson.title);
      const steps=node('ol','plan-steps',...lesson.steps.map(s=>node('li',null,node('div','plan-step-type',s.strategy.replaceAll('_',' ')),node('div',null,s.instruction))));
      const objectives=node('ul','plan-objectives',...lesson.objectives.map(o=>node('li',null,o.text)));
      const note=node('p','planner-note',hi?'यह सीखने की योजना है, खेलने वाला पाठ नहीं।':'This is a plan preview, not a playable lesson.');
      content.replaceChildren(title,note,node('h5',null,hi?'सीखने के लक्ष्य':'Learning goals'),objectives,node('h5',null,hi?'सीखने के कदम':'Planned steps'),steps,
        ...(lesson.uncertainty.length?[node('h5',null,hi?'अभी स्पष्ट नहीं':'Still uncertain'),node('ul','plan-objectives',...lesson.uncertainty.map(i=>node('li',null,i.note)))]:[]),
        node('div','button-row',btn(hi?'पाठ खेलें':'Play lesson',()=>openLesson(plan),'primary'),
          btn(hi?'योजना सहेजें':'Save lesson plan',()=>download(plan,'page-to-lesson-lesson-plan.json'),'secondary')));
      title.focus(); return;
    }
    if(reply.status==='unavailable') { content.replaceChildren(node('p','planner-note',reply.message)); return; }
    const notice=reply.notice;
    const title=heading(reply.status==='unsupported'?(hi?'यह दृश्य योजना अभी संभव नहीं है':'A visual plan isn’t available for this topic'):(hi?'पहले एक बात साफ़ करें':'Let’s check one thing first'));
    const action=notice.action==='retake'?btn(hi?'फ़ोटो बदलें':'Change photos',retake,'secondary','camera'):
      notice.action==='adjust_focus'?btn(hi?'विषय बदलें':'Review the topic',revise,'secondary'):
      notice.action==='reading_level'?btn(hi?'पढ़ने का स्तर चुनें':'Choose a reading level',()=>level.focus(),'secondary'):null;
    content.replaceChildren(title,node('p','planner-note',notice.question),...(action?[action]:[])); title.focus();
  }
  form.onsubmit=async event=>{
    event.preventDefault(); if(busy)return; busy=true; setDisabled(true); focusStatus(true);
    content.replaceChildren(); status.replaceChildren(node('span','spinner'),node('span',null,startMessage)); status.classList.add('active');
    try {
      const learner={language:language.value};if(level.value)learner.readingLevel=level.value;
      show(await post('/api/lesson-plan',JSON.stringify({confirmed,learner,runtime:'pagepal.scene.v2'}),{'Content-Type':'application/json'}));
      status.replaceChildren();
    } catch(e) { status.replaceChildren(node('span',null,e.message)); }
    finally { busy=false;setDisabled(false);focusStatus(false);status.classList.remove('active'); }
  };
  return root;
}
