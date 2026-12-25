import {z} from 'zod';
import {plain} from '../teaching/contract.js';
import {learningReport} from '../teacher/contracts.js';
const o=z.strictObject;
const email=z.string().trim().toLowerCase().email().max(200);
export const password=z.string().min(12).max(128).refine(s=>Buffer.byteLength(s,'utf8')<=256);
const nickname=plain(36);
const key=z.string().regex(/^session_[a-f0-9]{32}$/);
const fingerprint=z.string().regex(/^lesson_[a-f0-9]{64}$/).nullable();
const metadata={title:plain(120),subject:plain(100).nullable().default(null),topic:plain(280).nullable().default(null)};
export const register=o({email,name:plain(50),password,adult:z.literal(true),accept:z.literal(true)});
export const login=o({email,password:z.string().min(1).max(128).refine(s=>Buffer.byteLength(s,'utf8')<=256)});
export const recover=o({email,code:z.string().trim().toLowerCase().regex(/^[a-f0-9]{32}$/),password});
export const settings=o({name:plain(50),retention:z.union([z.literal(30),z.literal(90),z.literal(180)]),notifications:o({lesson:z.boolean(),limit:z.boolean(),plan:z.boolean()})});
const profile={nickname,ageBand:z.enum(['unset','5-7','8-10','11-13','14-17']).default('unset'),level:z.enum(['unset','beginner','developing','independent']).default('unset'),language:z.enum(['source','en','hi']).default('source'),avatar:z.enum(['star','leaf','planet','kite']).default('star')};
export const childCreate=o({...profile,consent:z.literal(true)});
export const childEdit=o(profile);
export const controls=o({dailyLimit:z.number().int().min(1).max(30),sessionMinutes:z.number().int().min(5).max(90),paused:z.boolean()});
export const consent=o({share:z.boolean()});
export const deleting=o({password:login.shape.password});
export const checkout=o({plan:z.enum(['plus','premium'])});
export const simulate=o({orderId:z.string().uuid(),outcome:z.enum(['paid','failed'])});
export const sessionStart=o({playerKey:key,fingerprint,...metadata});
export const sessionState=o({playerKey:key});
const unique=items=>new Set(items).size===items.length;
export const report=learningReport.superRefine((r,ctx)=>{
 const conceptIds=r.concepts.map(c=>c.id);
 const invalid=!unique(conceptIds)||!unique(r.activitiesCompleted.map(a=>a.activityId))||!unique(r.strengths.map(s=>s.conceptId))||
  r.activitiesCompleted.reduce((n,a)=>n+a.hintsUsed,0)>r.hintsUsed||
  r.concepts.some(c=>c.distinctIndependentTasks>c.independentActivities||c.independentActivities+c.assistedActivities>r.activitiesCompleted.length||
    c.status==='demonstrated'&&(!c.independentAssessment||c.distinctIndependentTasks<2))||
  r.strengths.some(s=>!r.concepts.some(c=>c.id===s.conceptId&&c.status==='demonstrated'))||r.suggestedNext.conceptId!==null&&!conceptIds.includes(r.suggestedNext.conceptId);
 if(invalid)ctx.addIssue({code:'custom',message:'Report evidence does not agree with its summary.'});
});
export const imported=o({...metadata,report});
export const empty=o({});
export const pairClaim=childCreate.extend({
 childId:z.string().trim().toUpperCase().regex(/^PP-[A-F0-9]{12}$/),
 code:z.string().trim().toUpperCase().regex(/^[A-F0-9]{12}$/),
});
export const pairReconnect=pairClaim.pick({childId:true,code:true});
