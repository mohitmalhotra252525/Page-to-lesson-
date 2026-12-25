import { educationalDecision } from './contract.js';

const noGoalQuestion='What would you like to learn from this picture?';
export function decideEducational(raw,pages,assessment){
 const parsed=educationalDecision.safeParse(raw);
 const fallback=reason=>educationalDecision.parse({decision:'uncertain',confidence:0,uncertainty:[reason],question:noGoalQuestion,nextAction:'ask_intent'});
 if(!parsed.success)return fallback('There is not enough reliable visual evidence yet.');
 const e=parsed.data;
 if(e.evidence.some(x=>!pages.has(x.region.page))||assessment==='unreadable')return fallback('The relevant area could not be checked.');
 const supported=e.confidence>=75 && e.evidence.length>0 && (e.decision!=='educational'||e.concepts.length>0);
 const decision=supported?e.decision:'uncertain';
 // Use a fixed single clarification prompt: the child's answer goes back into
 // fresh multimodal reasoning and never becomes evidence or overrides safety.
 return {...e,decision,question:decision==='uncertain'?noGoalQuestion:null,nextAction:{educational:'review_topic',uncertain:'ask_intent',unrelated:'offer_new_upload'}[decision]};
}
