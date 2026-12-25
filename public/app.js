import {previewChildHeaders} from './parent/preview-child.js?v=child-tab-1';
import {describeChildMode,knownManaged} from './parent/managed.js?v=child-tab-1';
import { teachingPanel } from './teaching.js?v=child-tab-1';

import { downloadJson } from './export.js';

const $ = (id) => document.getElementById(id);
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  const use = document.createElementNS(svg.namespaceURI,'use');
  svg.setAttribute('class','icon'); svg.setAttribute('aria-hidden','true'); use.setAttribute('href',`#i-${name}`); svg.append(use); return svg;
};
const node = (tag, cls, ...children) => {
  const el = document.createElement(tag); if (cls) el.className = cls;
  el.append(...children.filter(x=>x != null)); return el;
};
const btn = (label, onClick, cls = 'secondary', glyph) => {
  const el = node('button',`btn ${cls}`,glyph ? icon(glyph) : null,label); el.type = 'button'; el.addEventListener('click',onClick); return el;
};
const state = { photos:[], busy:false, result:null, draft:null, editing:false, replaceIndex:null, vision:null, teaching:null, profile:null, educationalGate:false, learningIntent:'' };
const fileKinds = new Set(['image/jpeg','image/png','image/webp']);
const accept = /\.(jpe?g|png|webp)$/i;
const MAX = 4, BYTES = 8*1024*1024;
const panel = document.querySelector('.main-panel');
const steps = [...document.querySelectorAll('.step')];
function setSteps(step, finished = false) {
  steps.forEach((el,i) => {
    const done = i<step || finished;
    el.classList.toggle('complete',done); el.classList.toggle('current',i===step && !finished);
    if (i===step && !finished) el.setAttribute('aria-current','step'); else el.removeAttribute('aria-current');
    el.firstElementChild.replaceChildren(done?icon('check'):String(i+1));
  });
}
function error(message) {
  $('error').className = 'alert'; $('error').hidden = !message;
  $('error').replaceChildren(...(message?[icon('alert'),node('span',null,message)]:[]));
}
function valid(file) {
  if (!fileKinds.has(file.type) && !(accept.test(file.name) && (!file.type || file.type === 'application/octet-stream'))) return 'Choose a JPG, PNG or WebP photo. Other file types won’t open here.';
  if (!file.size) return 'That photo looks empty. Try choosing another one.';
  if (file.size > BYTES) return 'One photo is over 8 MB. Choose a smaller photo or take a new one.';
  return null;
}
const photo = (file) => ({file,url:URL.createObjectURL(file)});
function addFiles(files, index = null) {
  if (!files.length || state.busy) return;
  let message = '';
  if (index !== null && state.photos[index]) {
    message = valid(files[0]);
    if (!message) { URL.revokeObjectURL(state.photos[index].url); state.photos[index] = photo(files[0]); }
  } else for (const item of files) {
    if (state.photos.length === MAX) { message ||= 'There’s room for four photos. Remove one if you want to add a different page.'; break; }
    const issue = valid(item);
    if (issue) message ||= issue; else state.photos.push(photo(item));
  }
  error(message); renderUpload();
}
function renderUpload() {
  state.result = state.draft = null; state.editing = false;
  const count = state.photos.length;
  $('result').hidden = true; $('result').replaceChildren();
  $('upload-title').textContent = 'Add your photos';
  $('panel-subtitle').textContent = 'Start with one page, or add up to four related photos.';
  $('count').textContent = `${count} / ${MAX}`; $('count').hidden = false;
  $('dropzone').hidden = !!count; $('previews').hidden = !count; $('upload-actions').hidden = !count;
  $('add-more').disabled = count >= MAX; $('add-camera').disabled = count >= MAX;
  $('previews').replaceChildren(...state.photos.map(({url},i) => {
    const img = node('img','preview-img'); img.src=url; img.alt=`Preview of photo ${i+1}`;
    img.onerror = () => { img.alt = `No preview available for photo ${i+1}. Try replacing it.`; };
    const replace = node('button','text-button','Replace'); replace.type='button'; replace.setAttribute('aria-label',`Replace photo ${i+1}`);
    replace.onclick = () => { state.replaceIndex=i; $('replacement').click(); };
    const remove = node('button','text-button',icon('x')); remove.type='button'; remove.setAttribute('aria-label',`Remove photo ${i+1}`); remove.title=`Remove photo ${i+1}`;
    remove.onclick = () => { URL.revokeObjectURL(state.photos[i].url); state.photos.splice(i,1); error(); renderUpload(); };
    return node('figure','preview',img,node('figcaption',null,`Photo ${i+1}`,node('span','preview-edits',replace,remove)));
  }));
  setSteps(state.busy?1:0);
}
for (const [button,input] of [['browse','files'],['camera','capture'],['add-more','files'],['add-camera','capture']]) $(button).onclick=()=>$(input).click();
for (const id of ['files','capture','replacement']) $(id).onchange = (event) => {
  addFiles([...event.target.files],id==='replacement'?state.replaceIndex:null); event.target.value=''; state.replaceIndex=null;
};
let dragDepth=0;
function stopDrag() { dragDepth = 0; panel.classList.remove('edit-dragging'); $('dropzone').classList.remove('dragging'); }
panel.addEventListener('dragenter',event=>{
  if (!event.dataTransfer.types.includes('Files') || state.busy || state.result) return;
  event.preventDefault(); dragDepth++;
  (state.photos.length?panel:$('dropzone')).classList.add(state.photos.length?'edit-dragging':'dragging');
});
panel.addEventListener('dragover',event=>{ if (event.dataTransfer.types.includes('Files')) {event.preventDefault();event.dataTransfer.dropEffect=state.busy||state.result?'none':'copy';} });
panel.addEventListener('dragleave',()=>{ if (--dragDepth <= 0) stopDrag(); });
panel.addEventListener('drop',event=>{ event.preventDefault(); stopDrag(); if (!state.busy && !state.result) addFiles([...event.dataTransfer.files]); });
window.addEventListener('dragover',event=>{if (event.dataTransfer.types.includes('Files')) event.preventDefault();});
window.addEventListener('drop',event=>{if (event.dataTransfer.types.includes('Files')) event.preventDefault();});

async function post(path, body, headers) {
  let response;
  try { response = await fetch(path,{method:'POST',body,headers:{...headers,'X-PagePal-Intent':'1',...previewChildHeaders(),...(knownManaged()?{'X-PagePal-Managed':'1'}:{})},signal:AbortSignal.timeout(90000)}); }
  catch { throw new Error('The connection was interrupted. Your photos are still here; please try again.'); }
  const payload = await response.json().catch(()=>null);
  if (!response.ok || !payload) throw new Error(payload?.error || 'Something went wrong. Please try again.');
  return payload;
}
function setBusy(title, description) {
  state.busy = Boolean(title); $('activity').hidden = !title;
  $('activity').className = 'busy';
  $('activity').replaceChildren(...(title?[node('span','spinner'),node('div',null,node('strong',null,title),node('p',null,description))]:[]));
  for (const el of $('upload-actions').querySelectorAll('button')) el.disabled = Boolean(title) || (el.id !== 'process' && state.photos.length >= MAX);
  for (const el of $('previews').querySelectorAll('button')) el.disabled = Boolean(title);
}
async function readPhotos(intent='') {
  if (state.busy || !state.photos.length) return;
  const data = new FormData(); state.photos.forEach(({file},i)=>data.append('photos',file,`photo-${i+1}`));
  if(state.educationalGate) data.append('learningIntent',intent);
  state.learningIntent=intent;
  const fields=[...$('result').querySelectorAll('button,textarea')];fields.forEach(el=>el.disabled=true);
  let updated=false;
  error(); setSteps(1); setBusy('Reading your photos…','I’m checking what’s clear and what might need a closer look.');
  try { state.result = await post('/api/analyze',data); state.draft=null;state.editing=false;updated=true; }
  catch (e) { error(e.message); setSteps(0); }
  finally { setBusy();fields.forEach(el=>el.disabled=false); }
  if (updated) renderResult(true);
}
$('process').onclick=()=>readPhotos($('learning-goal').value.trim());

function back() { error(); renderUpload(); $('process').focus(); }
function startOver() {
  state.photos.forEach(({url}) => URL.revokeObjectURL(url)); state.photos=[];state.learningIntent='';$('learning-goal').value=''; error(); renderUpload(); $('browse').focus();
}
function download(data, filename = 'page-to-lesson-understanding.json') { downloadJson(JSON.parse(JSON.stringify(data,(key,value)=>key==='receipt'?undefined:value)),filename); }
async function resolve(change) {
  if (state.busy) return;
  const inputs=[...$('result').querySelectorAll('button,textarea')];
  inputs.forEach(el=>el.disabled=true); state.busy=true; error();
  try {
    const draft=state.draft?{status:state.draft.status,focus:state.draft.focus,childClarifications:state.draft.childClarifications,receipt:state.draft.receipt}:null;
    state.draft=await post('/api/resolve',JSON.stringify({analysis:state.result,draft,change}),{'Content-Type':'application/json'});
    state.editing=false; renderResult(true);
  } catch (e) { error(e.message); }
  finally { state.busy=false; inputs.forEach(el=>el.disabled=false); }
}
const where = ({page,location}) => `Photo ${page} · ${location}`;
function evidence(result) {
  const u=result.understanding;
  const items = node('details','evidence',node('summary',null,'See what Page to Lesson found'));
  const tags=[u.subject,u.language,...(result.educationalIntent?[]:[`Topic confidence: ${u.confidence}`])].filter(Boolean);
  items.append(node('div','tag-row',...tags.map(tag=>node('span','tag',tag))));
  function section(label, list, render) { if(list.length) items.append(node('h4',null,label),...list.map(render)); }
  const snippet=({region,text})=>node('div',null,node('p',null,where(region)),node('pre',null,text));
  section('Recognized text',u.recognizedText,snippet);
  section('Important ideas',[...u.concepts,...u.subtopics],(i)=>node('p',null,i));
  section('Questions and exercises',u.questions,snippet);
  section('Mathematical expressions',u.math,snippet);
  section('Diagrams, maps and charts',u.diagrams,(i)=>node('div',null,node('p',null,`${where(i.region)}: ${i.description}`),i.labels.length?node('p',null,`Labels: ${i.labels.join(', ')}`):null,...i.relatedText.map(snippet)));
  section('Tables',u.tables,(i)=>node('div',null,node('p',null,`${where(i.region)}${i.caption?`: ${i.caption}`:''}`),node('table',null,node('tbody',null,...i.rows.map(row=>node('tr',null,...row.map(cell=>node('td',null,cell??'Unreadable'))))))));
  section('Uncertain sections',u.uncertainSections,(i)=>node('p',null,`${where(i.region)}: ${i.detail}`));
  return items;
}
function questionForm(question, action, label='Continue') {
  const prompt=node('label','result-question',question); prompt.htmlFor='answer';
  const form=node('form',null);
  const area=node('textarea'); area.id='answer'; area.rows=2; area.maxLength=280; area.required=true; area.placeholder='Type a short answer…';
  const submit=node('button','btn primary',label,icon('arrow')); submit.type='submit';
  form.append(prompt,area,node('div','button-row',submit));
  form.onsubmit=(e)=>{e.preventDefault(); if (area.value.trim()) { if(action==='learning_goal')readPhotos(area.value.trim());else resolve({action,value:area.value.trim()}); } else area.focus();}; return form;
}
function renderResult(focus = false) {
  const result=state.result, draft=state.draft, u=result.understanding;
  const confirmed=draft?.status==='confirmed';
  const waiting=draft?.status==='awaiting_confirmation';
  const focusNeeded=draft?.status==='awaiting_focus';
  const kind=result.next.kind;
  const correction=state.editing;
  setSteps(confirmed || waiting || kind==='confirm'?2:1,confirmed);
  $('upload-title').textContent=confirmed?'Understanding confirmed':'What I understood';
  $('panel-subtitle').textContent=confirmed?'Your page summary is ready.':'Let’s check that I’m looking at the right thing.';
  $('count').hidden=true; $('dropzone').hidden=true; $('previews').hidden=true; $('upload-actions').hidden=true;
  const card=node('section',`result-card ${confirmed?'k-success':!draft && ['replace','clarify_section'].includes(kind)?'k-warning':''}`);
  const actions=(...buttons)=>card.append(node('div','button-row',...buttons));
  const heading=(kicker,title)=>{const h=node('h3','result-title',title);h.tabIndex=-1;card.append(node('p','result-kicker',kicker),h);};
  const edit=()=>{state.editing=true;renderResult();$('answer').focus();};
  if (['clarify_intent','unrelated'].includes(kind)) {
    heading('Find a learning goal',result.source==='ocr-only'?'Picture reader unavailable':kind==='unrelated'?'Let’s find something to learn':'What would you like to learn?');
    if(result.source==='ocr-only') {
      card.append(node('p','result-summary',result.next.question));actions(btn('Try reading again',()=>readPhotos(state.learningIntent),'primary'),btn('Choose different photos',back));
    } else {
      if(kind==='unrelated')card.append(node('p','result-summary',result.next.question));
      const goal=questionForm(kind==='unrelated'?'Is there something in this picture you want to learn about?':result.next.question,'learning_goal','Check learning goal');
      goal.querySelector('textarea').maxLength=240;
      card.append(goal);actions(btn('Choose different photos',back,'secondary','camera'));
    }
  } else if (confirmed) {
    heading('All set',draft.focus.topic);
    if (draft.focus.summary) card.append(node('p','result-summary',draft.focus.summary));
    card.append(node('p','result-note','Thanks for checking! You can save your page summary or start with another page.'));
    actions(btn('Save summary',()=>download(draft),'primary'),btn('Start over',startOver));
  } else if (waiting || kind==='confirm') {
    const current=draft?.focus ?? { topic:u.topic,summary:u.summary };
    heading('Check my understanding',current.topic);
    if (current.summary) card.append(node('p','result-summary',current.summary));
    if (correction) {
      card.append(questionForm('What should the topic be instead?','correct','Review my correction'));
      actions(btn('Cancel',()=>{state.editing=false;renderResult(true);}));
    } else {
      card.append(node('p','result-question','Is this what you want to learn?'));
      actions(btn('Yes, that’s right',()=>resolve({action:'confirm'}),'primary','check'),btn('Not quite',edit));
    }
  } else if (!draft && (kind==='replace' || kind==='clarify_section')) {
    const snippets=[...u.recognizedText,...u.math,...u.questions];
    const firstText=snippets[0]?.text ?? u.diagrams[0]?.description ?? null;
    const canShowRead=kind==='clarify_section' && Boolean(firstText || u.tables.length);
    heading('Photo check',kind==='replace'?'Let’s try another photo':canShowRead?'Here’s what I could read':'One part is hard to read');
    if (canShowRead) {
      if (u.topic) card.append(node('p','result-summary',node('strong',null,'Detected topic: '),u.topic));
      if (u.summary) card.append(node('p','result-summary',u.summary));
      if (firstText) card.append(node('p','result-note',node('strong',null,u.recognizedText.length?'Read from your photo: ':'Visible detail: '),firstText.length>360?`${firstText.slice(0,360).trimEnd()}…`:firstText));
      card.append(node('p','result-note','This is a partial read. I haven’t filled in details I couldn’t see.'));
    }
    const issues=result.quality.flatMap(p=>p.issues);
    const notes=issues.length?issues:u.uncertainSections;
    if (notes.length) card.append(node('ul','issue-list',...notes.slice(0,3).map(i=>node('li',null,`${where(i.region)}: ${i.detail}`))));
    if (correction) card.append(questionForm(result.next.question,'explain'));
    else card.append(node('p','result-question',canShowRead?'Want me to check the missing details? Add a clearer photo.':result.next.question));
    actions(canShowRead&&!correction?btn('Save partial scan',()=>download(result),'primary'):null,
      btn('Change photos',back,canShowRead?'secondary':'primary','camera'),kind==='clarify_section'&&!correction?btn(canShowRead?'Add an optional note':'Tell Page to Lesson what it says',edit):null);
  } else if ((kind==='choose_topic' || focusNeeded) && u.candidateTopics.length>1 && !correction) {
    heading('Pick a focus','There’s more than one topic');
    card.append(node('p','result-question','Which topic would you like to explore?'),node('div','topic-options',...u.candidateTopics.map((t)=>btn(t.title,()=>resolve({action:'choose',value:t.title}),'secondary','arrow'))));
    actions(btn('Something else',edit));
  } else {
    heading('A little help','Help me pick a topic');
    if(result.source==='ocr-only') card.append(node('p','result-note','Only English text reading is available right now, so I’ll let you tell me the topic.'));
    card.append(questionForm('What would you like to understand about this page?','correct','Review my topic'));
  }
  if (draft?.childClarifications.length) card.append(node('p','result-note draft-note','Your note is included as your clarification, not as text read from the photo.'));
  const summary=evidence(result);
  const isReadable=!['replace','clarify_intent','unrelated'].includes(kind);
  $('result').replaceChildren(card,...(isReadable?[summary]:[]),...(!confirmed && isReadable && kind!=='clarify_section'?[node('div','result-bottom',btn('Back to photos',back))]:[]));
  if (confirmed) {
    const clarifyFocus = () => {
      state.draft = { status:'awaiting_focus', focus:null, childClarifications:draft.childClarifications };
      state.editing=true; renderResult(); $('answer')?.focus();
    };
    const freezeSummary = (busy) => card.querySelectorAll('button').forEach(button=>{button.disabled=busy;});
    $('result').append(teachingPanel({confirmed:draft,preferences:state.profile,node,btn,icon,post,download,retake:back,revise:clarifyFocus,focusStatus:freezeSummary,available:state.teaching}));
  }
  $('result').hidden=false;
  if (focus) card.querySelector('h3').focus({preventScroll:false});
}
async function capabilities() {
  try {
    const response=await fetch('/api/capabilities');
    if(response.ok) { const caps=await response.json(); state.vision=caps.vision; state.teaching=caps.teaching; state.educationalGate=caps.educationalGate===true; $('learning-intent-field').hidden=!state.educationalGate; }
  } catch {}
  $('privacy-provider').hidden=state.vision!==true;
  $('guide-reader').textContent=state.vision===true?'Photos go to the configured AI provider for reading. Please keep names and other personal details out of the picture.':state.vision===false?'This workspace currently uses local English text reading. You can still choose and confirm your own topic.':'Only upload learning material without personal details.';
}
$('help').onclick=()=>$('guide').showModal();
$('close-guide').onclick=$('done-guide').onclick=()=>$('guide').close();
capabilities();

describeChildMode(profile=>{state.profile=profile;});
