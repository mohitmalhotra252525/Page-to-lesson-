import {z} from 'zod';
import {ID,plain} from '../teaching/contract.js';
const shortId=z.string().regex(/^session_[a-f0-9]{32}$/);
const lessonId=z.string().regex(/^lesson_[a-f0-9]{64}$/).nullable();
const count=z.number().int().nonnegative().max(700000);
const o=z.strictObject;
export const learningReport=o({schemaVersion:z.literal('1.0.0'),lessonId,sessionId:shortId,
  concepts:z.array(o({id:ID,name:plain(90),status:z.enum(['demonstrated','partial','needs_practice','insufficient']),independentActivities:count,distinctIndependentTasks:count,assistedActivities:count,
    improvedWithSupport:z.boolean(),independentAssessment:z.boolean(),variedTaskTypes:z.boolean(),supportPattern:z.enum(['none','repeated_response','recovered_once','ambiguous_response'])})).max(10),
  activitiesCompleted:z.array(o({activityId:ID,phase:z.enum(['introduce','practice','assess']),evidence:z.enum(['independent','supported','participation']),hintsUsed:count,highestHintLevel:z.number().int().min(0).max(4),improvedWithSupport:z.boolean()})).max(7),
  hintsUsed:count,strengths:z.array(o({conceptId:ID,kind:z.literal('consistent_independent_work')})).max(10),
  suggestedNext:o({kind:z.enum(['try_new_example','practice_concept']),conceptId:ID.nullable()}),
});
export const learningEvent=o({schemaVersion:z.literal('1.0.0'),lessonId,sessionId:shortId,sequence:z.number().int().positive().max(999999),
  eventId:z.string().regex(/^session_[a-f0-9]{32}:\d{1,6}$/),activityId:ID,interactionType:z.enum(['observe','move','match','sequence','choose','transform','assemble','experiment']),
  action:z.enum(['object_selected','placement_attempt','match_attempt','sequence_attempt','answer_checked','variable_changed','activity_edited','activity_completed','hint_requested','demonstration_used','scaffold_used','scene_observed','observations_completed']),
  expectedOutcome:o({type:z.literal('activity_rule'),target:ID.optional(),object:ID.optional(),order:z.array(ID).max(8).optional(),checks:z.array(z.enum(['goalDegrees','goalPercent','goalAnchor'])).max(3).optional(),combined:z.boolean().optional()}),
  actualOutcome:o({object:ID.optional(),state:ID.optional(),observedStates:z.number().int().min(0).max(6).optional(),source:ID.nullable().optional(),target:ID.nullable().optional(),method:z.enum(['drag','selection']).optional(),
    order:z.array(ID).max(8).optional(),operation:z.enum(['position','rotate','scale','assemble','remove','reorder']).optional(),completesActivity:z.boolean().optional(),rotation:z.number().int().min(-180).max(180).optional(),size:z.number().int().min(50).max(150).optional(),combined:z.boolean().optional(),pattern:z.string().max(100).nullable().optional()}),
  correctness:z.enum(['correct','incorrect','ambiguous','undetermined']),timestamp:z.number().int().nonnegative(),
});
