import assert from 'node:assert/strict';
import { teachingProvider } from '../src/teaching/provider.js';
import { planLesson } from '../src/teaching/engine.js';
import { makeConfirmed, material } from './teaching-fixtures.js';
const provider=teachingProvider();
if(!provider){console.error('Live evaluation not run: set AI_API_KEY or TEACHING_AI_API_KEY on the server.');process.exit(2);}
for(const name of process.argv.slice(2).length?process.argv.slice(2):Object.keys(material)) {
  const input=material[name];assert.ok(input,`Unknown fixture ${name}`);
  const result=await planLesson({confirmed:makeConfirmed(input)},provider);
  if(result.status!=='ready') {console.log(`${name}: ${result.status} — ${result.notice?.question || result.message}`);continue;}
  const {plan}=result;
  console.log(JSON.stringify({name,result:'ready',topic:plan.topic,language:plan.language,objectives:plan.lesson.objectives.map(x=>x.text),strategies:plan.lesson.steps.map(x=>x.strategy),math:plan.mathReview,review:'Check teaching accuracy, visual fit and age appropriateness manually.'}));
}
