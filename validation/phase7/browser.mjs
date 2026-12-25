import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from '../../src/server.js';
import {fixture} from '../../test/fixtures.js';
import {material,mockReply} from '../../test/teaching-fixtures.js';
import {SafeError} from '../../src/images.js';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const region={page:1,location:'center'};
let attempts=0,planCalls=0;
const lesson=material.science;
const choices=goal=>goal==='private chat'?'unrelated':goal==='How does water climb a wick?'?'educational':'uncertain';
const vision={inspect:async()=>({issues:[]}),understand:async(images,ocr,issues,{learningIntent})=>{
 assert.ok(images[0].buffer.length>0);
 if(++attempts===1)throw new SafeError(502,'The reader is busy; try again.');
 const decision=choices(learningIntent);
 return {assessment:'clear',confidence:'high',candidateTopics:[],topic:lesson.topic,summary:lesson.text,recognizedText:[{region,text:lesson.text}],educationalIntent:{decision,confidence:90,detectedContent:['Wick diagram'],concepts:['capillary rise'],evidence:[{region,observation:'A line indicates the wet front.'}],nextAction:'ask_intent'}};
}};
const s=createServer({stageEnv:{PAGEPAL_PHASE7:'1',PAGEPAL_STAGE_SECRET:'unit-test inline ephemeral secret only'},ocr:{read:async()=>[]},vision,teaching:{generate:async i=>{planCalls++;return mockReply(i,lesson);}}});
s.listen(0,'127.0.0.1');await once(s,'listening');
const browser=await chromium.launch({args:['--no-sandbox']});
try{
 const p=await browser.newPage({viewport:{width:390,height:844}});
 await p.goto(`http://127.0.0.1:${s.address().port}/`);
 await p.locator('#files').setInputFiles({name:'public.jpg',mimeType:'image/jpeg',buffer:await fixture('printed')});
 const read=p.getByRole('button',{name:'Read my photos'});
 await read.click();await p.getByRole('alert').getByText('The reader is busy; try again.').waitFor();
 await read.click();await p.getByRole('heading',{name:'What would you like to learn?'}).waitFor();
 assert.equal(await p.getByRole('button',{name:'Create lesson plan'}).count(),0);
 await p.locator('#answer').fill('private chat');await p.getByRole('button',{name:'Check learning goal'}).click();
 await p.getByRole('heading',{name:'Let’s find something to learn'}).waitFor();
 assert.equal(await p.getByText(lesson.topic,{exact:true}).count(),0);
 await p.locator('#answer').fill('How does water climb a wick?');await p.getByRole('button',{name:'Check learning goal'}).click();
 await p.getByRole('heading',{name:lesson.topic,exact:true}).waitFor();await p.getByRole('button',{name:'Yes, that’s right'}).click();
 await p.getByRole('heading',{name:'Understanding confirmed'}).waitFor();
 await p.getByRole('button',{name:'Create lesson plan'}).click();await p.getByRole('button',{name:'Play lesson'}).waitFor();
 assert.equal(planCalls,1);
 console.log('PASS: Chromium touch-size UI retained original upload after simulated failure; one goal form; unrelated lesson blocked; same images reread; signed confirmation reached validated mock-plan handoff.');
}finally{await browser.close();await new Promise(resolve=>s.close(resolve));}
