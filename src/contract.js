import { z } from 'zod';

export const VERSION = '1.0.0';
export const LIMITS = Object.freeze({ pages: 4, bytes: 8 * 1024 * 1024, pixels: 32_000_000 });
const text = (max) => z.string().trim().min(1).max(max);
const list = (schema, max) => z.array(schema).max(max).default([]);
const page = z.number().int().min(1).max(LIMITS.pages);
export const region = z.object({ page, location: text(110) });
const located = { region };
export const issue = z.object({
  ...located,
  code: z.enum(['low_resolution','blur','dark','glare','low_contrast','cropped','tiny_text','rotated','overlap','obscured','unreadable']),
  severity: z.enum(['partial','unreadable']),
  detail: text(200),
});
export const inspection = z.object({ issues: list(issue, 20) });
const passage = z.object({ ...located, text: text(6000) });
const topic = z.object({ title: text(100), summary: text(360).nullable().default(null), regions: list(region, 8) });
export const understanding = z.object({
  recognizedText: list(passage, 32),
  language: text(80).nullable().default(null),
  subject: text(100).nullable().default(null),
  topic: text(100).nullable().default(null),
  summary: text(420).nullable().default(null),
  concepts: list(text(140), 20),
  subtopics: list(text(140), 20),
  questions: list(passage, 20),
  diagrams: list(z.object({ ...located, kind: z.enum(['diagram','chart','map','illustration']), description: text(600), labels: list(text(120), 20), relatedText: list(passage, 8) }), 16),
  tables: list(z.object({ ...located, caption: text(180).nullable().default(null), rows: z.array(z.array(text(200).nullable()).max(20)).max(30) }), 12),
  math: list(passage, 24),
  uncertainSections: list(z.object({ ...located, detail: text(200) }), 24),
  candidateTopics: list(topic, 8),
  confidence: z.enum(['low','medium','high']).default('low'),
  assessment: z.enum(['clear','partial','ambiguous','multiple','unreadable']),
});
export const learningIntent = z.string().trim().max(240).default('');
export const educationalDecision = z.object({
  decision:z.enum(['educational','uncertain','unrelated']), confidence:z.number().int().min(0).max(100),
  detectedContent:list(text(120),8), concepts:list(text(100),8),
  evidence:list(z.object({...located, observation:text(160)}),10),
  uncertainty:list(text(160),8), question:text(140).nullable().default(null),
  nextAction:z.enum(['review_topic','ask_intent','offer_new_upload']),
});
const receipt = z.string().max(160).optional();
export const ocrPage = z.object({ page, text: z.string().max(18000), confidence: z.number().min(0).max(100) });
export const analysis = z.object({
  schemaVersion: z.literal(VERSION),
  source: z.enum(['vision+ocr','ocr-only']),
  quality: z.array(z.object({ page, width: z.number().int().positive(), height: z.number().int().positive(), exifNormalized: z.boolean(), issues: list(issue, 24) })).min(1).max(LIMITS.pages),
  ocr: list(ocrPage, LIMITS.pages),
  understanding,
  educationalIntent:educationalDecision.optional(), receipt,
  next: z.object({ kind: z.enum(['confirm','replace','clarify_section','clarify_topic','choose_topic','clarify_intent','unrelated']), question: text(200) }),
});
export const selection = z.object({
  action: z.enum(['choose','correct','explain','confirm']),
  value: z.string().trim().max(280).optional(),
});
export const draftSchema = z.object({
  status: z.enum(['awaiting_focus','awaiting_confirmation','confirmed']),
  focus: z.object({ topic: text(280), summary: text(420).nullable(), provenance: z.enum(['ai','ai-selected-by-child','child']), regions: list(region, 8) }).nullable(),
  childClarifications: list(z.object({ text: text(280), verified: z.literal(false) }), 12),
}).refine((draft) => draft.status === 'awaiting_focus' ? draft.focus === null : draft.focus !== null, { message:'A review or confirmation needs a focus.' });
export const resolution = draftSchema.safeExtend({ schemaVersion: z.literal(VERSION), analysis, receipt });
