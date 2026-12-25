# Page to Lesson — Phase 4: Adaptive AI Teacher

## Try it

- In the Page to Lesson preview, select **Lesson player**, or open `/play` and load a saved plan. A plan generated in Phase 2 opens with **Play lesson**. In an activity, use **Hint** repeatedly to step through the visual support. Finish the lesson to see the learning report and optionally save its JSON.
- **Save progress on this device** is optional. To resume an uploaded lesson after closing the app, keep its exported lesson JSON and reopen that same file. The engine demo can be reopened from the usual entry point. **Forget saved progress** deletes the local record for that lesson.
- [Android debug APK 0.4.0](deliverables/PagePal-Phase4-Android-debug.apk): install on Android 7.0 or newer, then tap **Server** and enter the trusted HTTPS origin of a Page to Lesson backend running Phase 4. The APK reuses the existing Android shell and WebView; it does not bundle the backend. The build and signature passed verification. It was not run on a physical device or emulator.

## Inspection and scope

I first inspected the Phase 1 upload and confirmation APIs, the Phase 2 plan and concept/check schemas, the Phase 3 SVG player/state and pointer system, and the Android wrapper. Phase 3 exposed settled action state and scene progress but did not have a separate evidence or session layer. All **41 baseline automated tests** passed. The existing APIs and v1/v2 lesson schemas are unchanged. No parent dashboard, cross-device account system, or Phase 6 functionality was added.

## Observation architecture

`public/player/player.js` wraps the existing activity dispatch, reads its before/after snapshots, and passes settled changes to `public/teacher/observe.js`. Observations include selections, placements, matches, checked sequences and selections, experiment setting changes, meaningful edits, hints/demonstrations, and completion. A record contains a random session ID, a lesson fingerprint where available, activity ID, interaction type, action, expected and actual outcomes, correctness or uncertainty, a monotonic sequence and a timestamp rounded to seconds. Drag traces, idle clicks, pointer movements, typing, names, and response-time measurements are not collected.

The local evidence reducer rejects duplicate, out-of-order, wrong-session, and malformed completion events. A completion must follow a matching terminal action; a completion record alone does not earn evidence. Raw observations are bounded to 144 in-memory records and are not written to storage, sent to the server, or included in learning reports. The [event schema](deliverables/learning-event.schema.json) describes the observed event shape; processing is in the browser, not an ingestion API.

## Concept-level learning state

- The engine uses the existing plan’s concept IDs, objective-to-activity links, formative checks and assessment links. A multi-concept scene without explicit evidence attribution is not assumed to prove each concept.
- One correct activity gives **partial** evidence only. To report **demonstrated** understanding, the model requires at least two independently completed, structurally distinct tasks, including an independent assessment, without a remaining repeated-error pattern for that concept. Reordered or replayed copies of the same task do not earn distinct evidence. This is evidence of performance in this lesson, not mastery or a standardized assessment.
- One targeted error followed by an independent correction is recorded as **recovered once**. The app does not claim the earlier answer was accidental. A repeated comparable wrong response may suggest more practice; the app describes the pattern rather than guessing its cause. An off-target or unresolved placement can be **ambiguous** and prompts the child to select the object and target explicitly. Time and click count do not enter the assessment.
- Watching a demonstration, requesting a hint, or opening vocabulary help before succeeding marks that success as **supported**. Improvement after a targeted error and subsequent support is tracked, without claiming the support caused it. Observation and experiment completion are participation or partial evidence; a subsequent independent check is needed to support a stronger conclusion. If evidence is missing, the report says there was not enough to tell.

## Adaptive explanation and pacing

| Level | What the teacher does |
| --- | --- |
| 1 · Look here | Marks relevant scene objects without pointing out the correct answer. |
| 2 · Look for a connection | Offers a short, activity-specific prompt, such as comparing the labels or working through one pair at a time. |
| 3 · Watch one step | Offers child-paced cues on the Phase 3 scene. An explicit practice demonstration can show part of a worked example; assessment cues do not identify the correct answer. |
| 4 · Try another view | Selects an alternative explanation for the current concept from the validated Phase 2 plan, where available, and re-presents the supported objects. Matching can focus on one pair and sequencing can show a smaller choice set; the child can restore all choices. |

The teacher can offer a previously completed related or prerequisite step without discarding progress. After consistent independent work it can offer the next related step with fewer prompts. That is a change in scaffolding, not a new unseen assessment item. Existing plan vocabulary can be opened for a short explanation without providing identifying information or typing a question. Feedback is brief and supportive; obvious shaming language and direct answer disclosures in retry text are replaced with a neutral fallback. The learning policy is local and deterministic; it adapts AI-generated plan content using existing validated objects and rules. It does not call another language model, invent educational facts, or inject code.

## Session persistence, privacy and recovery

- **Off by default.** The active session works in memory. Opting in saves a compact, versioned device checkpoint keyed by the exact validated plan’s fingerprint. It includes activity state, concept evidence counters and progression, not uploaded material, passages, plan text, raw event history, a child profile, or contact information. It is not tied to an account.
- The checkpoint can restore partial matches, sequence order, experiment settings, a completed step, and the final report. Playback state is checked against the original scene rules when restored. A storage failure or conflict does not stop the lesson. A revision check avoids overwriting a newer local checkpoint in common multi-tab scenarios; it is not cross-tab synchronization.
- A checkpoint expires seven days after its last save and is removed when the app next checks its local records. Up to four checkpoints are retained per origin. A user can forget the current saved lesson immediately. Browser/Android origin storage is not encrypted by Page to Lesson or access-controlled between users sharing a device; only opt in on a suitable device. Android WebView DOM storage is enabled and app backup remains disabled.
- An already open player, its guidance, and report export continue if the network drops. Opening or reloading the app and validating a plan still need access to the Page to Lesson backend. Progress does not sync between devices and cannot recreate a missing lesson file.

## Learning report and future handoff

The report uses plain categories: **You showed it**, **Getting there**, **More practice would help**, and **Still to explore**. It includes the activities completed, hints used, evidence of independent or supported work, observed strengths, and a suggested next step. No percentages, rankings, or mastery claims are shown. The [versioned learning report schema](deliverables/learning-report.schema.json) is the Phase 5 handoff only; no dashboard or sharing endpoint exists. Export is an explicit download, with a native Android document-save path in the APK.

## Actual tests

| Check | Result |
| --- | --- |
| `npm test` | **55 passed, 0 failed:** 41 previous tests plus 14 Phase 4 tests. Cases include one correct response, isolated recovery, repeated errors, ambiguous input, duplicate/forged completion, distinct versus identical assessments, progress after hints, experiment participation, schema outputs, storage expiry/conflicts and exact-plan resume. |
| Phase 1–3 Chromium suites | **9 passed.** Rechecked local OCR, confirmation and correction, plan generation with mocked provider, import, SVG controls, touch and pointer cancellation, and cleanup. On the existing 4× CPU proxy run, the player recorded 68 frames in about 1.15 seconds, p95 16.8 ms, and 121 attached nodes before/after 35 resets. This is not an Android benchmark. |
| `npm run test:teacher-browser` | **4 passed.** Verified the four hint levels, easier choice set, optional review, recovery after hints, choosing to save, resumed partial matching, continuation and report export with the network disabled, terminology help, and a storage-denied fallback. |
| Android build | SDK build, v2/v3 signing verification, and manifest inspection passed (`ai.pagepal.app`, version `0.4.0`, min API 24, target API 35). No Android device or emulator run. |

The adaptive policy was exercised on validated fixture plans involving capillary rise, grammar, unit rates, geometry, maps, a handwritten spring-scale example, and Hindi source text. These are test inputs, not topic-specific production rules. The live provider was not configured in this workspace. Adaptive inference and playback were tested without it; the end-to-end quality of a newly generated real lesson is still unverified.

## Files created or modified

| Change | Files |
| --- | --- |
| Local adaptive teacher | `public/teacher/observe.js`, `model.js`, `coach.js`, `progress.js`, `ui.js` |
| Report/event contracts | `src/teacher/contracts.js`, `deliverables/learning-report.schema.json`, `deliverables/learning-event.schema.json` |
| Existing integration | `public/player/core.js`, `player.js`, `scene.js`, `styles.css`, `launch.js`, `app.js`; `public/app.js`, `src/server.js` |
| Shared download and Android | `public/export.js`, `android/app/src/main/java/ai/pagepal/app/MainActivity.java`, `android/app/build.gradle`, `android/build-debug.sh`, `deliverables/PagePal-Phase4-Android-debug.apk` |
| Tests and documentation | `test/teacher.test.js`, `test/teacher-browser.mjs`, `package.json`, `package-lock.json`, `README.md`, `PHASE4_REPORT.md` |

## Remaining blockers and limitations

- Validate the teaching policy with real learners and reviewed educational material before relying on it for any consequential decision. Scene actions do not reveal a child's intent, misconceptions or all forms of understanding. A structurally distinct task is not proof of transfer to an unfamiliar real-world problem.
- The teacher adapts the plan’s own examples, visuals and scaffolding. It does not synthesize new assessments or test causal explanations from free-form answers. English and Hindi player coaching are provided; other plan languages retain their original instructional text but use English coaching controls.
- Test the Android JSON file picker, local progress between launches, interrupted touch, native report save and performance on actual phones/tablets. Configure a live Phase 2/vision provider separately to test genuine new plan generation. No new AI credential is required to use the adaptive teacher on an already saved plan.

**Phase 5 and Phase 6 have not been started.**
