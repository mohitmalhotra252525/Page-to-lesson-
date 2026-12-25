import { z } from 'zod';
import { resolution } from '../contract.js';

export const LESSON_VERSION = '1.0.0';
export const SCENE_VERSION = 'pagepal.scene.v1';
export const ID = z.string().regex(/^[a-z][a-z0-9_-]{0,31}$/);
export const plain = (max) => z.string().trim().min(1).max(max).refine(s => !/[<>]\/?\s*[a-z][^<>]*>|<!|&(?:lt|gt|#\d+|#x[\da-f]+);|\b(?:javascript|data|vbscript)\s*:|https?:\/\/|```|[\u0000-\u001f\u007f]/iu.test(s), 'Plain instructional text only');
const list = (item,min,max) => z.array(item).min(min).max(max);
const ids = list(ID,1,8);
const o = z.strictObject;
export const learnerProfile = o({ language:z.enum(['source','en','hi']).default('source'), age:z.number().int().min(4).max(18).optional(), grade:z.number().int().min(1).max(12).optional(), readingLevel:z.enum(['beginner','developing','independent']).optional() });
export const teachingRequest = o({ confirmed:resolution, learner:learnerProfile.default({ language:'source' }) });
const strategy = z.enum(['demonstration','manipulation','matching','sequencing','comparison','interactive_diagram','visual_experiment','spatial_exploration','visual_problem_solving']);
const point = o({ x:z.number().min(0).max(1), y:z.number().min(0).max(1) });
const prop = o({ id:ID, shape:z.enum(['label','card','circle','rectangle','arrow','line','polygon','number_line']), label:plain(72), anchor:point, size:z.enum(['small','medium','large']), tone:z.enum(['neutral','violet','teal','amber','blue']), points:list(point,2,12).optional() });
const animation = z.discriminatedUnion('kind',[
  o({ kind:z.literal('highlight'), object:ID, ms:z.number().int().min(150).max(5000) }),
  o({ kind:z.literal('fade_in'), object:ID, ms:z.number().int().min(150).max(5000) }),
  o({ kind:z.literal('translate_to'), object:ID, destination:ID, ms:z.number().int().min(150).max(5000) }),
]);
const interaction = z.discriminatedUnion('kind',[
  o({ kind:z.literal('observe'), object:ID }),
  o({ kind:z.literal('move'), object:ID, target:ID }),
  o({ kind:z.literal('match'), pairs:list(o({ object:ID, target:ID }),2,6) }),
  o({ kind:z.literal('sequence'), order:list(ID,2,8) }),
  o({ kind:z.literal('choose'), options:list(ID,2,8), answer:ID }),
]);
const citation = o({ id:ID, quote:plain(240) });
export const content = o({
  title:plain(120),
  learner:o({ level:z.enum(['beginner','developing','independent']), adaptation:plain(230), pace:z.enum(['self_paced','one_step_at_a_time']) }),
  objectives:list(o({ id:ID, text:plain(140), concepts:ids }),1,4),
  concepts:list(o({ id:ID, role:z.enum(['fundamental','supporting','prerequisite']), name:plain(90), explanation:plain(210), claim:z.enum(['source','inference']), citations:list(citation,1,4) }),1,10),
  relationships:list(o({ from:ID, to:ID, kind:z.enum(['supports','requires','part_of','leads_to','contrasts_with']) }),0,14),
  vocabulary:list(o({ term:plain(65), meaning:plain(120), concept:ID }),0,6),
  applications:list(o({ concept:ID, kind:z.enum(['source','analogy']), explanation:plain(145), citations:list(citation,1,3) }),0,4),
  alternatives:list(o({ concept:ID, trigger:z.enum(['needs_concrete_example','tries_again','needs_slower_pace','needs_visual_comparison']), strategy, explanation:plain(175) }),1,5),
  steps:list(o({ id:ID, phase:z.enum(['introduce','practice','assess']), strategy, rationale:plain(155), concepts:ids,
    instruction:plain(120), expectedAction:plain(120), outcome:plain(145),
    scene:o({ objects:list(prop,1,12), relations:list(o({ from:ID, to:ID, kind:z.enum(['connects','contains','precedes','aligned_with','contrasts']) }),0,12), animations:list(animation,0,6) }),
    interaction, feedback:o({ success:plain(100), retry:plain(100), hints:list(plain(120),1,3), commonMistakes:list(plain(125),0,4) }),
  }),3,7),
  checks:list(o({ step:ID, objectives:ids, criterion:plain(135) }),1,8),
  finalAssessment:list(o({ step:ID, objectives:ids, criterion:plain(135) }),1,5),
  math:list(o({ evidenceId:ID, expression:plain(180) }),0,12),
  confidence:z.enum(['medium','high']),
  uncertainty:list(o({ impact:z.literal('nonessential'), note:plain(140), evidenceIds:list(ID,0,8) }),0,6),
});
export const reason = z.enum(['missing_source','unclear_source','source_conflict','focus_mismatch','learner_needs','unsupported_visual']);
export const action = z.enum(['retake','adjust_focus','reading_level','none']);
export const notice = o({ reason, action, question:plain(150), evidenceIds:list(ID,0,8) });
export const modelReply = z.discriminatedUnion('status',[
  o({ status:z.literal('ready'), lesson:content }),
  o({ status:z.literal('clarification_required'), notice }),
  o({ status:z.literal('unsupported'), notice }),
]);
export const lessonPlan = o({ schemaVersion:z.literal(LESSON_VERSION), sceneVersion:z.literal(SCENE_VERSION),
  topic:plain(280), subject:plain(100).nullable(), language:z.string().regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/), sourceLanguage:plain(80).nullable(),
  evidence:list(o({ id:ID, kind:z.enum(['text','exercise','math','diagram','caption','table']), page:z.number().int().min(1).max(4), location:plain(110) }),1,160),
  lesson:content,
  mathReview:list(o({ evidenceId:ID, expression:plain(180), status:z.enum(['verified_arithmetic','unverified']) }),0,12),
});
