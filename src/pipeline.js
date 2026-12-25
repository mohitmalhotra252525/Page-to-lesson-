import { VERSION, analysis, understanding, draftSchema, resolution, selection } from './contract.js';
import { prepareImage, SafeError } from './images.js';

function nextStep(result, quality, hasReadablePage) {
  const issues = quality.flatMap((p) => p.issues);
  const u = result;
  if (!hasReadablePage || u.assessment === 'unreadable') return { kind:'replace', question:'Could you take a new photo of the page?' };
  const topIssue = u.uncertainSections[0]?.region ?? issues[0]?.region;
  if (issues.length || u.assessment === 'partial' || u.uncertainSections.length) {
    return { kind:'clarify_section', question:topIssue && topIssue.location !== 'whole photo'
      ? `Can you show or tell me more about this part of photo ${topIssue.page}: ${topIssue.location}?`
      : 'Could you add a clearer photo or tell me what the unclear part says?' };
  }
  if (u.assessment === 'multiple' && u.candidateTopics.length > 1) return { kind:'choose_topic', question:'Which topic would you like to explore?' };
  if (u.assessment !== 'clear' || u.confidence !== 'high' || !u.topic || !u.summary) return { kind:'clarify_topic', question:'What would you like to understand about this page?' };
  return { kind:'confirm', question:'Is this what you want to learn?' };
}

export async function analyzeFiles(files, { ocr, vision }) {
  const images = [];
  for (const [i, file] of files.entries()) images.push(await prepareImage(file, i+1, { allowSmallWithVision: !!vision }));
  const eligible = (image) => !image.issues.some((x) => x.severity === 'unreadable');
  const preflight = images.filter(eligible);
  if (vision && preflight.length) {
    const { issues } = await vision.inspect(preflight);
    for (const image of preflight) image.issues.push(...issues.filter((i) => i.region.page === image.page));
  }
  const readable = images.filter(eligible);
  let extracted = [];
  try { extracted = await ocr.read(readable); } catch {
    if (!vision) throw new SafeError(503, 'The text reader needs a moment. Please try your photos again.');
  }
  let result;
  if (!readable.length) result = { assessment:'unreadable' };
  else if (vision) {
    result = await vision.understand(readable, extracted, readable.flatMap((i) => i.issues));
    result.candidateTopics = [...new Map(result.candidateTopics.map((t) => [t.title.toLowerCase(), t])).values()];
  } else {
    const credible = extracted.filter((p) => p.confidence >= 65 && /\p{L}/u.test(p.text));
    result = { assessment:'ambiguous', recognizedText:credible.map(p => ({ text:p.text.slice(0,6000), region:{ page:p.page, location:'detected text' } })) };
  }
  const normalized = understanding.parse(result);
  const quality = images.map(({ buffer, smallImageReview, ...metadata }) => {
    // Drop only our provisional size warning when vision independently found
    // clear, attributable text. Preserve every provider or other local warning.
    const hasClearText = smallImageReview && normalized.assessment === 'clear' && normalized.confidence === 'high' &&
      normalized.recognizedText.some(({ region, text }) => region.page === metadata.page && (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 12);
    if (hasClearText) metadata.issues = metadata.issues.filter((issue, index) => index !== 0 || issue.code !== 'low_resolution' || issue.severity !== 'partial');
    return metadata;
  });
  return analysis.parse({ schemaVersion:VERSION, source:vision?'vision+ocr':'ocr-only', quality,
    // The model-assisted output keeps the transcribed passages, not the raw OCR draft.
    ocr:vision?[]:extracted.map(p => ({...p, text:p.confidence >= 65?p.text:''})), understanding:normalized, next:nextStep(normalized,quality,!!readable.length) });
}

function workflowError() { return new SafeError(400, 'That choice isn’t available yet. Go back to your photo summary and try again.'); }
export function resolveUnderstanding(input, previous, change) {
  const result = analysis.parse(input);
  const cmd = selection.parse(change);
  let draft = previous ? draftSchema.parse(previous) : { status:'awaiting_focus', focus:null, childClarifications:[] };
  if (draft.status === 'confirmed' || result.next.kind === 'replace') throw workflowError();
  const u = result.understanding;
  const focus = (topic, summary, provenance, regions = []) => ({ topic, summary, provenance, regions });
  const ai = () => focus(u.topic, u.summary, 'ai');
  if (cmd.action === 'confirm') {
    if (!draft.focus && !previous && result.next.kind === 'confirm') draft.focus = ai();
    if (!draft.focus) throw workflowError();
    draft.status = 'confirmed';
  } else if (cmd.action === 'correct' && cmd.value && (result.next.kind !== 'clarify_section' || previous)) {
    draft.focus = focus(cmd.value, null, 'child');
    draft.status = 'awaiting_confirmation';
  } else if (cmd.action === 'choose' && cmd.value && (result.next.kind === 'choose_topic' || (result.next.kind === 'clarify_section' && previous))) {
    const candidate = u.candidateTopics.find(({ title }) => title === cmd.value);
    if (!candidate) throw workflowError();
    draft.focus = focus(candidate.title, candidate.summary, 'ai-selected-by-child', candidate.regions);
    draft.status = 'awaiting_confirmation';
  } else if (cmd.action === 'explain' && cmd.value && !previous && result.next.kind === 'clarify_section') {
    draft.childClarifications.push({ text:cmd.value, verified:false });
    if (u.topic && u.summary && u.confidence === 'high' && u.candidateTopics.length < 2) {
      draft.focus = ai(); draft.status = 'awaiting_confirmation';
    }
  } else throw workflowError();
  return resolution.parse({ schemaVersion:VERSION, analysis:result, ...draft });
}
