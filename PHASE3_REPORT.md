# Page to Lesson — Phase 3: Universal Interactive 2D Engine

## Status and how to try it

- In the Page to Lesson preview select **Lesson player** to try the abstract Shape Studio engine demo. This is a test scene for the controls, not a lesson selected by the AI or a fallback for failed lesson generation.
- After confirming a topic and generating a lesson, choose **Play lesson**. The player opens without discarding your upload, summary, or plan. You can also go to `/play` and use **Open lesson file** to play a saved Page to Lesson JSON plan without an AI key.
- [Android debug APK 0.3.0](deliverables/PagePal-Phase3-Android-debug.apk): install on Android 7.0 or newer, then use **Server** to connect to a trusted HTTPS Page to Lesson backend running this version. The APK is a shell for the same player and UI, not a bundled offline backend. The Android build and signature were verified, but the APK was not run on a physical phone or tablet in this workspace.

The Phase 3 code and browser tests are complete. Acceptance on representative Android hardware and live-model generation remain unverified. **Phases 4, 5, and 6 were not started.**

## Inspection and compatibility

Before implementation I inspected the Phase 1 upload, image quality, OCR, analysis and confirmation paths; the Phase 2 planner, validation, export and versioned schema; the browser tests; and the Android host. All 29 pre-existing automated tests passed. The Phase 1 analysis and confirmation structures, Phase 2 v1 schema, and the existing upload, planning and saving APIs were retained. The original APK and original v1 JSON schema remain in `deliverables/`.

## Rendering architecture

1. `POST /api/player/validate` is the new playback boundary for generated plans and imported files. It revalidates strict Phase 2 shapes plus the scene contract, supported versions and operations, bounds, identifiers, evidence references and activity/animation targets. Invalid plans and unsupported operations are rejected with different user-readable messages. Imports are bounded to 512 KB and the endpoint is `no-store`; opening a plan sends it to the application server, not to an AI provider. The player does not persist lesson progress or send interaction telemetry.
2. `public/player/core.js` implements the reusable activity state and animation timeline. It records attempts and results in session memory, validates actions against declared targets or outcomes, and provides state to the renderer. Scene changes cancel old animation frames and pointer capture and disconnect the resize observer. The lesson player replaces the scene on navigation and restores a visited step’s current activity state; **Reset step** starts that step over.
3. `public/player/scene.js` renders one responsive SVG with normalized anchors, object sizes and tones, labels, geometry, supported connections, and back/main/front layers. It positions objects again on resize. It updates transforms and attributes rather than rebuilding the SVG per animation frame. Relations are represented by lines or dashed lines; the renderer does not interpret arbitrary graph or SVG markup.
4. `public/player/player.js` binds the scene to touch/mouse drag, tap equivalents, keyboard-operable controls, live feedback, hints, replay and step navigation. It uses labeled buttons and non-colour feedback, including selected markers, outlines, links, text, and check marks. It renders source lesson instructions in the plan language, with built-in English and Hindi controls. Reduced-motion preference and the device-memory hint for devices reporting 1 GB or less use the end state rather than playing animation frames.

## Capabilities

| Capability | Implemented and tested behavior |
| --- | --- |
| Scene and objects | Cards, labels, circles, rectangles, arrows, lines, polygons and ungraduated number-line axes. The player uses only supplied positions and labels; it does not invent tick values. Supports scene-local object IDs, markers, links, layers and grouping. |
| Drag and drop | Drag to a declared target or select the same object and target by tapping or using buttons. Off-target placement yields retry feedback. Interrupted touch drags cancel without recording a drop. |
| Matching and sequencing | Match all declared pairs; correct pairs remain visibly linked. Add, remove and reorder a sequence with touch or keyboard controls, then check it. |
| Visual challenge | Select a declared answer object, retry an incorrect selection, and validate the final check. Patterns or comparisons can use selection or sequencing; there is no arbitrary puzzle evaluator. |
| Move, transform and group | Check a declared target location, rotation or size. Keyboard buttons provide movement/rotation/resize alternatives. Combine or separate explicitly grouped objects while preserving object identities. |
| Interactive experiment | Change one declared setting in a scene, see its preset visual effects and observation, and repeat. A practice check requires the child to try at least two settings. There is no physics simulation or inferred causal model. |
| Animation | Supports highlight, fade-in, fade-out, translation, rotation and scale, plus rendering discrete state changes and replacing scenes on navigation. Important animations have play, pause, resume, replay and skip controls. |

All interactions use generic rules. The renderer has no branches for curricula or educational topics. The SVG uses trusted DOM constructors and text nodes for AI content; the lesson cannot supply code, raw HTML/SVG, URLs, CSS, external assets, event handlers, or executable formulas.

## Phase 2 integration and versions

- **`pagepal.scene.v1`:** all existing valid Phase 2 lesson plans still use their original structure. The player reads `observe`, `move`, `match`, `sequence`, and `choose`, with the existing animation types. The Phase 2 `/api/lesson-plan` default remains v1.
- **`pagepal.scene.v2`:** the UI opts in by passing `runtime: "pagepal.scene.v2"` to the existing planner endpoint. The original lesson and final assessment remain intact. The provider may return bounded enhancements for layers, groups, transform controls, additional animations and finite experiment states; it can still return a v1 plan if enhancements are not appropriate. The server checks experiment citations against the original source text during generation. Imports enforce schema, reference and display constraints, but cannot independently recheck educational claims without the original source. See the [v2 JSON Schema](deliverables/lesson-plan.v2.schema.json); referential and evidence checks live in code, not just in JSON Schema.
- The app does not fake a multimedia lesson if the provider is disconnected. The independent engine demo and saved-file playback work without credentials. To validate live generation, configure the server’s existing `AI_API_KEY` or `TEACHING_AI_API_KEY` and follow the [Phase 2 setup](PHASE2_REPORT.md).

## Actual tests and performance

- **`npm test`: 41 passed, 0 failed.** All 29 Phase 1 and Phase 2 tests and 12 new Phase 3 tests passed. The new tests cover v1/v2 compatibility, negotiation and evidence gates, invalid or unsupported actions and resources, core interactions, deterministic animation and cancellation, and the HTTP validation endpoint.
- **Browser regressions: 4 checks passed.** The three existing Phase 1 checks and one Phase 2 browser check still passed, including real local OCR, confirmation, corrections, and JSON download.
- **`npm run test:player-browser`: 5 Chromium checks passed.** They cover desktop mouse drag and keyboard reordering, matching, transform controls, grouping, a repeatable experiment, final assessment, actual synthetic touch events including cancellation, portrait and landscape, a 320 px phone layout, a 768 px tablet layout, reduced motion, safe failed imports, Hindi v1 playback, and the real OCR → mocked planner → player path. The plan remains accessible after closing the player.
- **Performance proxy, not a device benchmark:** at 390 px in Chromium with 4× CPU throttling, the short demo run recorded **69 frames in about 1.15 s** with a **16.7 ms p95 frame interval**. **35 synchronous scene resets took 382.2 ms total**, with **118 attached DOM nodes before and after** and one SVG remaining. Closing the player removed its SVG and dialog; this is evidence of cleanup, not a heap-leak or real-device benchmark.
- **Android APK:** SDK compilation, signing verification (APK Signature Scheme v2 and v3), and manifest inspection passed. Package `ai.pagepal.app`, version `0.3.0`, minimum API 24, target API 35. Gallery/camera regressions, native JSON picker behavior, rendering, thermals and frame performance still need a device run.

Educational test handoffs covered capillary rise, unit rates, a perpendicular bisector, an early printing timeline, adverbs, contour maps, a handwritten spring-scale question and Hindi source text. Tests used validated fixtures and mocked model replies; they do not establish live AI planning quality across unfamiliar material. The Shape Studio is isolated as a dedicated engine test artifact and is never returned by the planner.

## Limitations and remaining acceptance checks

- Install and profile the APK on representative low- and mid-range Android phones and a tablet. Verify touch, file opening, rotation, time-to-interaction and memory on those devices. Browser emulation and APK signature checking do not satisfy this acceptance criterion.
- Repeat the lesson workflow with a live provider on real, non-identifying pages. Check both that suitable v2 activities are selected and that unsupported or weakly grounded ideas are not forced into an activity.
- **Unsupported:** continuous physics or equation solving, arbitrary variables or expressions, external images/HTML/SVG assets, free drawing, arbitrary code, and custom interaction types. An experiment is a sequence of bounded, authored observations, not a simulation of the real world. Very dense scenes can still need a better plan; the equivalent button controls provide an alternative when canvas objects are close together.
- Progress is local to the open player. It is not saved across reloads, reported to a parent, or used to adapt a later lesson. English and Hindi control strings are included; other supported plan languages retain their source instructions but use English player chrome.

## Files created and modified

| Change | Files |
| --- | --- |
| New validation contract | `src/player/contract.js` |
| New player | `public/player/core.js`, `scene.js`, `player.js`, `strings.js`, `launch.js`, `index.html`, `app.js`, `styles.css`, `demo.json` |
| Existing app integration | `src/server.js`, `src/teaching/engine.js`, `src/teaching/provider.js`, `public/index.html`, `public/teaching.js` |
| Android extension | `android/app/src/main/java/ai/pagepal/app/MainActivity.java`, `android/app/build.gradle`, `android/build-debug.sh` |
| New tests | `test/player-demo.js`, `test/player.test.js`, `test/player-browser.mjs` |
| Setup, schemas and artifacts | `package.json`, `package-lock.json`, `README.md`, `PHASE3_REPORT.md`, `deliverables/lesson-plan.v2.schema.json`, `deliverables/PagePal-Phase3-Android-debug.apk` |

Browser tests use the optional Playwright installation documented in the Phase 2 report. To rebuild the Android artifact, run `ANDROID_HOME=/path/to/sdk android/build-debug.sh "$PWD/deliverables/PagePal-Phase3-Android-debug.apk"` with SDK API 35, build-tools 35.0.0, and a JDK installed.
