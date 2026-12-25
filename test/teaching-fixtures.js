import { VERSION, analysis } from '../src/contract.js';
import { resolveUnderstanding } from '../src/pipeline.js';
const region={page:1,location:'center of the page'};
export const material={
  science:{topic:'Capillary rise in a wick',text:'Water moves through a narrow wick. In the diagram the wet front first appears low, then climbs up the wick.',strategy:'sequencing',labels:['Wet front low','Wet front higher'],kind:'sequence'},
  math:{topic:'Unit rate for identical bundles',text:'Equal bundles have equal prices. Divide the total price by the number of bundles to find the price for one bundle.',math:'12 ÷ 3 = 4',strategy:'visual_problem_solving',labels:['Total price','Price for one bundle'],kind:'sequence'},
  geometry:{topic:'Perpendicular bisector',text:'The perpendicular bisector crosses the segment at its midpoint and makes a right angle.',strategy:'interactive_diagram',labels:['Midpoint','Endpoint'],kind:'choose'},
  history:{topic:'Early ink printing timeline',text:'This exhibit shows woodblock printing before movable type. Books from the exhibit are placed in that order.',strategy:'sequencing',labels:['Woodblock printing','Movable type'],kind:'sequence'},
  grammar:{topic:'Adverbs of frequency',text:'Often and never tell how frequently an action happens. Never means it does not happen.',strategy:'matching',labels:['Often','Never','Happens many times','Does not happen'],kind:'match'},
  map:{topic:'Reading contour spacing',text:'On this map, contour lines close together show the steeper slope. Widely spaced lines show a gentler slope.',strategy:'comparison',labels:['Close lines','Wide lines'],kind:'choose'},
  handwritten:{topic:'A handheld spring scale',text:'Pulling the hook makes the pointer move down. The handwritten labels mark the hanging hook and the pointer.',strategy:'interactive_diagram',labels:['Hook','Pointer'],kind:'choose'},
  hindi:{topic:'मानचित्र की समोच्च रेखाएँ',text:'पास-पास बनी समोच्च रेखाएँ तीखी ढलान दिखाती हैं। दूर-दूर बनी रेखाएँ हल्की ढलान दिखाती हैं।',strategy:'comparison',labels:['पास की रेखाएँ','दूर की रेखाएँ'],kind:'choose',language:'Hindi',hi:true},
};
export function makeConfirmed(item, {update={}, quality=[], next='confirm', focus=null}={}) {
  const text={text:item.text,region};
  const a=analysis.parse({schemaVersion:VERSION,source:'vision+ocr',quality:[{page:1,width:1200,height:900,exifNormalized:false,issues:quality}],understanding:{
    topic:item.topic,summary:item.text.slice(0,360),confidence:'high',assessment:'clear',language:item.language??'English',recognizedText:[text],
    math:item.math?[{text:item.math,region}]:[], ...update,
  },next:{kind:next,question:'Is this what you want to learn?'}});
  if(next==='replace') return {status:'confirmed',focus:{topic:item.topic,summary:null,provenance:'child',regions:[]},schemaVersion:VERSION,analysis:a,childClarifications:[]};
  let draft=null;
  if(next==='clarify_section') draft=resolveUnderstanding(a,null,{action:'explain',value:'The rest says four.'});
  if(focus) draft=resolveUnderstanding(a,draft,{action:'correct',value:focus});
  return resolveUnderstanding(a,draft,{action:'confirm'});
}
export function mockReply(input,item) {
  // Only a test double. The production endpoint never loads these fixtures or strategy labels.
  const ref=input.evidence.find(e=>e.text.includes(item.text)) || input.evidence.find(e=>e.kind==='text');
  const ids=item.labels.map((_,i)=>`object_${i}`);
  const objects=ids.map((id,i)=>({id,shape:'card',label:item.labels[i],anchor:{x:(i+1)/(ids.length+1),y:.5},size:'medium',tone:i%2?'teal':'violet'}));
  const task=item.kind==='sequence'?{kind:'sequence',order:ids}:item.kind==='match'?{kind:'match',pairs:[{object:ids[0],target:ids[2]},{object:ids[1],target:ids[3]}]}:{kind:'choose',options:ids,answer:ids[0]};
  const lang=(en,hi)=>item.hi?hi:en;
  const explanation=lang('Notice what changes and compare the labels.','देखो क्या बदलता है और नामों की तुलना करो।');
  const expectation=lang('Use the labels to show what the page says.','नामों की मदद से दिखाओ कि पेज क्या कहता है।');
  const feedback={success:lang('That matches the page.','यह पेज से मेल खाता है।'),retry:lang('Try looking at both labels.','दोनों नामों को फिर देखो।'),hints:[lang('Look closely at the highlighted card.','रंगीन कार्ड को ध्यान से देखो।')],commonMistakes:[lang('Mixing up the labeled parts.','नामों की जगह बदल देना।')]};
  const steps=[{id:'look',phase:'introduce',strategy:'demonstration',rationale:explanation,concepts:['core'],instruction:lang('Start by looking at the first label.','पहला नाम देखो।'),expectedAction:lang('Watch the highlighted card.','रंगीन कार्ड देखो।'),outcome:expectation,
    scene:{objects,relations:[],animations:[{kind:'highlight',object:ids[0],ms:400}]},interaction:{kind:'observe',object:ids[0]},feedback},
  ...['try','show'].map((id,i)=>({id,phase:i?'assess':'practice',strategy:item.strategy,rationale:explanation,concepts:['core'],instruction:expectation,expectedAction:expectation,outcome:expectation,
    scene:{objects,relations:[],animations:[]},interaction:task,feedback}))];
  return {status:'ready',lesson:{title:item.topic,learner:{level:input.learner.readingLevel??'beginner',adaptation:explanation,pace:'self_paced'},
    objectives:[{id:'goal',text:expectation,concepts:['core']}],concepts:[{id:'core',role:'fundamental',name:item.topic,claim:'source',explanation:ref.text.slice(0,200),citations:[{id:ref.id,quote:ref.text.slice(0,140)}]}],relationships:[],vocabulary:[],applications:[],
    alternatives:[{concept:'core',trigger:'needs_slower_pace',strategy:'demonstration',explanation}],steps,checks:[{step:'try',objectives:['goal'],criterion:expectation}],finalAssessment:[{step:'show',objectives:['goal'],criterion:expectation}],math:input.evidence.filter(e=>e.kind==='math').map(e=>({evidenceId:e.id,expression:e.text})),confidence:'high',uncertainty:[]}};
}
