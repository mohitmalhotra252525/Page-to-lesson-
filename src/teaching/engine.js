import { EXTENDED_SCENE_VERSION, extendedReply, runtimeRequest, validatePlayable } from '../player/contract.js';
import { SafeError } from '../images.js';
import { LESSON_VERSION, SCENE_VERSION, modelReply, lessonPlan, plain } from './contract.js';
import { checkArithmetic } from './arithmetic.js';

const short = s => s.normalize('NFC').replace(/\s+/gu,' ').trim();
const languageNames = new Map(Object.entries({english:'en',hindi:'hi','हिंदी':'hi','हिन्दी':'hi',punjabi:'pa','ਪੰਜਾਬੀ':'pa',bengali:'bn',urdu:'ur',tamil:'ta',telugu:'te',marathi:'mr',gujarati:'gu',kannada:'kn',malayalam:'ml',spanish:'es',french:'fr',german:'de',arabic:'ar',chinese:'zh',japanese:'ja',korean:'ko',portuguese:'pt'}));
const resolveLanguage = (selection, detected) => {
  if (selection!=='source') return selection;
  const name=(detected || '').trim().toLowerCase();
  if(languageNames.has(name)) return languageNames.get(name);
  if(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(name)) {
    try { const lang=Intl.getCanonicalLocales(name)[0];
      if(new Intl.DisplayNames(['en'],{type:'language',fallback:'none'}).of(lang)) return lang;
    } catch {}
  }
  return 'en';
};

function collect({ analysis:{ understanding:u, quality }, focus }) {
  const visible = new Set(quality.filter(p=>!p.issues.some(i=>i.severity==='unreadable')).map(p=>p.page));
  const scoped = new Set(focus.regions.map(r=>r.page));
  const pool=[];
  const add=(kind,{region,text})=>{
    if(!visible.has(region.page) || (scoped.size && !scoped.has(region.page))) return;
    const piece=short(text).slice(0,2200).trim();
    if(!piece || !plain(110).safeParse(region.location).success) return;
    const arithmeticConflict = ['math','text'].includes(kind) && text.slice(0,2200).split(/\r?\n/).some(line=>checkArithmetic(line)==='conflict');
    pool.push({kind,page:region.page,location:region.location,text:piece,arithmeticConflict});
  };
  for(const item of u.math) add('math',item);
  for(const item of u.questions) add('exercise',item);
  for(const item of u.recognizedText) add('text',item);
  for(const d of u.diagrams) {
    add('diagram',{region:d.region,text:[d.description,...d.labels].join(' | ')});
    for(const item of d.relatedText) add('caption',item);
  }
  for(const t of u.tables) add('table',{region:t.region,text:[t.caption, ...t.rows.map(row=>row.map(cell=>cell??'[unreadable]').join(' | '))].filter(Boolean).join(' | ')});
  const evidence=[]; let length=0;
  const seen=new Set();
  for(const item of pool) {
    const key=`${item.page}/${item.location}/${item.text}`;
    if(seen.has(key)) continue; seen.add(key);
    if(length+item.text.length>22000 || evidence.length>=96) break;
    evidence.push({id:`s${evidence.length+1}`,...item}); length+=item.text.length;
  }
  return evidence;
}

const clarify = (reason,action,question,evidenceIds=[]) => ({status:'clarification_required', notice:{reason,action,question,evidenceIds}});
const localized = (lang,en,hi) => lang.toLowerCase().split('-')[0]==='hi'?hi:en;
const invalid = () => { throw new Error('Invalid lesson reference or unsupported claim'); };
const unique = (arr) => { if(new Set(arr).size!==arr.length) invalid(); return new Set(arr); };
const exists = (set,id) => { if(!set.has(id)) invalid(); };
const all = (set,ids) => { unique(ids); ids.forEach(id=>exists(set,id)); };
const numeric = /(?<![\p{L}\p{N}])[+−-]?\p{Nd}+(?:[.,٫]\p{Nd}+)*(?:\s*(?:°\s*[CFK]|%|km\/h|m\/s|km|cm|mm|mg|kg|ml|ms|m|g|l|s|h|°|सेमी|किमी|मिमी|किग्रा|मीटर|ग्राम|सेकंड|घंटे))(?!\p{L})|(?<![\p{L}\p{N}])[+−-]?\p{Nd}+(?:[.,٫]\p{Nd}+)*/giu;
const unitAliases={सेमी:'cm',किमी:'km',मिमी:'mm',किग्रा:'kg',मीटर:'m',ग्राम:'g',सेकंड:'s',घंटे:'h'};
const decimalScripts=['०१२३४५६७८९','੦੧੨੩੪੫੬੭੮੯','٠١٢٣٤٥٦٧٨٩','۰۱۲۳۴۵۶۷۸۹'];
export function quantities(text) {
  return [...text.normalize('NFKC').matchAll(numeric)].map(([value])=>{
    let token=value.toLowerCase().replace(/\s+/g,'').replace(/−/g,'-');
    for(const digits of decimalScripts) token=Array.from(token,ch=>digits.includes(ch)?String(digits.indexOf(ch)):ch).join('');
    for(const [alias,unit] of Object.entries(unitAliases)) if(token.endsWith(alias)) token=token.slice(0,-alias.length)+unit;
    return token;
  });
}
const fit = {
  demonstration:['observe','choose'], manipulation:['move','choose'], matching:['match'], sequencing:['sequence'],
  comparison:['choose','match'], interactive_diagram:['choose','match','move','observe'], visual_experiment:['observe','sequence','choose'],
  spatial_exploration:['move','choose','observe'], visual_problem_solving:['sequence','choose','match','move'],
};

function verify(lesson, evidence, language) {
  const sources = new Map(evidence.map(e=>[e.id,e]));
  const sourceIds=new Set(sources.keys());
  const numbers=new Set(evidence.flatMap(e=>quantities(e.text)));
  const safe = text => { if(checkArithmetic(text)==='conflict' || quantities(text).some(value=>!numbers.has(value))) invalid(); };
  const cites = (refs) => refs.forEach(({id,quote})=>{
    exists(sourceIds,id);
    if(!sources.get(id).text.includes(short(quote)) || /\[unreadable\]/i.test(quote)) invalid();
  });
  const concepts=unique(lesson.concepts.map(c=>c.id));
  const objectives=unique(lesson.objectives.map(o=>o.id));
  const steps=unique(lesson.steps.map(s=>s.id));
  const core=lesson.concepts.filter(c=>c.role==='fundamental');
  if(core.length!==1 || core[0].claim!=='source' || !lesson.objectives.some(o=>o.concepts.includes(core[0].id))) invalid();
  safe(lesson.title); safe(lesson.learner.adaptation);
  lesson.concepts.forEach(x=>{safe(x.name); safe(x.explanation); cites(x.citations);});
  lesson.objectives.forEach(x=>{safe(x.text); all(concepts,x.concepts);});
  const link=(set,links)=>links.forEach(({from,to})=>{exists(set,from);exists(set,to);if(from===to)invalid();});
  link(concepts,lesson.relationships);
  lesson.vocabulary.forEach(x=>{exists(concepts,x.concept);safe(x.term);safe(x.meaning);});
  lesson.applications.forEach(x=>{exists(concepts,x.concept);safe(x.explanation);cites(x.citations);});
  lesson.alternatives.forEach(x=>{exists(concepts,x.concept);safe(x.explanation);});
  if(lesson.steps[0].phase!=='introduce' || lesson.steps.at(-1).phase!=='assess') invalid();
  const phases=['introduce','practice','assess'];
  for(const [i,s] of lesson.steps.entries()) {
    if(i && phases.indexOf(s.phase)<phases.indexOf(lesson.steps[i-1].phase)) invalid();
    all(concepts,s.concepts);
    [s.rationale,s.instruction,s.expectedAction,s.outcome,s.feedback.success,s.feedback.retry,...s.feedback.hints,...s.feedback.commonMistakes].forEach(safe);
    const objects=unique(s.scene.objects.map(x=>x.id));
    s.scene.objects.forEach(p=>{safe(p.label); if(p.shape==='line' && p.points?.length!==2 || p.shape==='polygon' && !(p.points?.length>=3) || !['line','polygon'].includes(p.shape) && p.points) invalid();});
    link(objects,s.scene.relations);
    s.scene.animations.forEach(a=>{ exists(objects,a.object);if(a.kind==='translate_to'){exists(objects,a.destination);if(a.object===a.destination)invalid();} });
    if(language.split('-')[0]==='hi' && !/\p{Script=Devanagari}/u.test(s.instruction)) invalid();
    const task=s.interaction;
    if(!fit[s.strategy].includes(task.kind)) invalid();
    switch(task.kind) {
      case 'observe': exists(objects,task.object); break;
      case 'move': all(objects,[task.object,task.target]); break;
      case 'match': all(objects,task.pairs.flatMap(p=>[p.object,p.target])); break;
      case 'sequence': all(objects,task.order); break;
      case 'choose': all(objects,task.options); exists(new Set(task.options),task.answer); break;
    }
  }
  // A listed prerequisite cannot first appear after a step that explicitly depends on it.
  const firstUse=(id)=>lesson.steps.findIndex(s=>s.concepts.includes(id));
  const prerequisiteLinks=lesson.relationships.filter(x=>x.kind==='requires');
  function visit(id,path=new Set()) {
    if(path.has(id)) invalid();
    const trail=new Set([...path,id]);
    prerequisiteLinks.filter(link=>link.from===id).forEach(link=>visit(link.to,trail));
  }
  concepts.forEach(id=>visit(id));
  for(const x of prerequisiteLinks) {
    if(firstUse(x.from)>=0 && (firstUse(x.to)<0 || firstUse(x.to)>firstUse(x.from))) invalid();
  }
  for(const check of [...lesson.checks,...lesson.finalAssessment]) {
    exists(steps,check.step); all(objectives,check.objectives); safe(check.criterion);
    const linked=lesson.steps.find(s=>s.id===check.step);
    if(linked.interaction.kind==='observe' || check.objectives.some(id=>!lesson.objectives.find(o=>o.id===id).concepts.some(c=>linked.concepts.includes(c)))) invalid();
  }
  if(lesson.checks.some(c=>lesson.steps.find(s=>s.id===c.step).phase!=='practice')) invalid();
  const assessed=new Set(lesson.finalAssessment.flatMap(c=>c.objectives));
  if([...objectives].some(id=>!assessed.has(id)) || lesson.finalAssessment.some(c=>lesson.steps.find(s=>s.id===c.step).phase!=='assess')) invalid();
  lesson.uncertainty.forEach(x=>{all(sourceIds,x.evidenceIds);safe(x.note);});
  return lesson.math.map(x=>{
    // For math, require a whole source expression, not a substring of a number or unit.
    const source=sources.get(x.evidenceId);
    if(!source || source.kind!=='math' || source.text!==short(x.expression)) invalid();
    const status=checkArithmetic(x.expression);
    if(status==='conflict') invalid();
    return {...x,status};
  });
}

export async function planLesson(raw, provider) {
  const {confirmed,learner,runtime}=runtimeRequest.parse(raw);
  const {analysis:a,focus}=confirmed;
  const u=a.understanding;
  const language=resolveLanguage(learner.language,u.language);
  const msg=(en,hi)=>localized(language,en,hi);
  const result=(value)=>({schemaVersion:LESSON_VERSION,language,...value});
  if(confirmed.status!=='confirmed'||!focus) throw new SafeError(409,'Confirm the page topic before planning a lesson.');
  if(a.educationalIntent && a.educationalIntent.decision!=='educational') return result(clarify('focus_mismatch','adjust_focus',msg('What would you like to learn from this picture?','इस तस्वीर से तुम क्या सीखना चाहते हो?')));
  if(!plain(280).safeParse(focus.topic).success) return result(clarify('focus_mismatch','adjust_focus',msg('What topic from the page should we use?','पेज का कौन-सा विषय लें?')));
  if(a.next.kind==='replace' || a.next.kind==='clarify_section' || ['partial','unreadable'].includes(u.assessment) || u.uncertainSections.length || a.quality.some(p=>p.issues.length)) {
    return result(clarify('unclear_source','retake',msg('Could you add a clearer photo of the part you want to learn?','जिस हिस्से को सीखना है, क्या उसकी साफ़ फ़ोटो भेज सकते हो?')));
  }
  const evidence=collect(confirmed);
  if(!evidence.some(e=>e.kind==='math' || e.kind==='diagram' || e.text.match(/[\p{L}\p{N}]+/gu)?.length>=3)) {
    return result(clarify('missing_source','retake',msg('Can you add a photo showing the question, diagram, or explanation?','क्या सवाल, चित्र या समझाने वाला हिस्सा दिखाने वाली फ़ोटो भेज सकते हो?')));
  }
  const conflicts=evidence.filter(x=>x.arithmeticConflict);
  if(conflicts.length) return result(clarify('source_conflict','retake',msg('One equation looks inconsistent. Can you check it and show that part again?','एक समीकरण मेल नहीं खाता। क्या उसे जाँचकर वह हिस्सा फिर दिखा सकते हो?'),conflicts.map(x=>x.id).slice(0,8)));
  if(!provider) return result({status:'unavailable',message:msg('The teaching planner isn’t connected yet. You can still save your page summary.','पढ़ाने की योजना बनाने वाली सेवा अभी जुड़ी नहीं है। तुम पेज का सार सहेज सकते हो।')});
  const payload={focus, learner:{...learner,language,defaultReadingLevel:'beginner'},sourceLanguage:u.language,subject:u.subject, detectedTopic:u.topic, detectedConcepts:u.concepts, subtopics:u.subtopics, detectedConfidence:u.confidence, childClarifications:confirmed.childClarifications, evidence:evidence.map(({arithmeticConflict,...entry})=>entry)};
  if(runtime)payload.runtime=runtime;
  const candidate=await provider.generate(payload);
  try {
    const reply=(runtime?extendedReply:modelReply).parse(candidate);
    if(reply.status!=='ready') {
      all(new Set(evidence.map(x=>x.id)),reply.notice.evidenceIds);
      const expected={missing_source:'retake',unclear_source:'retake',source_conflict:'retake',focus_mismatch:'adjust_focus',learner_needs:'reading_level',unsupported_visual:'none'};
      if(expected[reply.notice.reason]!==reply.notice.action || (reply.status==='unsupported')!==(reply.notice.action==='none')) invalid();
      return result(reply);
    }
    if(!learner.age && !learner.grade && !learner.readingLevel && reply.lesson.learner.level!=='beginner') invalid();
    const mathReview=verify(reply.lesson,evidence,language);
    const subject=plain(100).safeParse(u.subject).success?u.subject:null;
    const sourceLanguage=plain(80).safeParse(u.language).success?u.language:null;
    const base=lessonPlan.parse({schemaVersion:LESSON_VERSION,sceneVersion:SCENE_VERSION,topic:focus.topic,subject,sourceLanguage,language,evidence:evidence.map(({text,arithmeticConflict,...entry})=>entry),lesson:reply.lesson,mathReview});
    if(!reply.enhancements)return result({status:'ready',plan:base});
    const supportedNumbers=new Set(evidence.flatMap(e=>quantities(e.text)));
    const plan=validatePlayable({...base,sceneVersion:EXTENDED_SCENE_VERSION,enhancements:reply.enhancements},{
      evidenceText:new Map(evidence.map(e=>[e.id,e.text])),checkNumbers:text=>quantities(text).every(n=>supportedNumbers.has(n)),
    });
    return result({status:'ready',plan});
  } catch {
    const error=new SafeError(502,'The teaching planner’s result couldn’t be verified. Please try again or check the source page.');
    error.code='grounding_or_scene_validation';
    throw error;
  }
}
