# Page to Lesson — Phase 2: AI Teaching Brain

## Status

Phase 2 code is implemented and the browser preview is running. A signed **Android debug APK** was built. The planner’s live-model acceptance test is still blocked on an AI provider key, and the Android app has not been tested on a physical device or emulator. **No Phase 3 runtime, AI Teacher, or parent dashboard was started.**

### What was inspected first

The existing app was a responsive browser frontend with a Node HTTP backend, Sharp quality checks, Tesseract.js English OCR, optional OpenAI-compatible image understanding, and Zod contracts. Phase 1’s `/api/analyze` and `/api/resolve` produce versioned analysis and confirmation; the confirmation records the child's focus separately from the extracted evidence. There was no native Android project, database, or authentication. The 14 baseline tests passed before any changes. The upload, OCR, quality, confirmation, and export code paths were retained.

## Use it

**Browser:** Run `npm ci` and `npm start`, or open the Page to Lesson live preview. Upload photos, confirm the topic, then use **Create lesson plan**. The planner preview describes planned interactions without running them. **Save lesson plan** exports the validated JSON. You can still save the Phase 1 summary independently.

**Android:** Install [`PagePal-Android-debug.apk`](deliverables/PagePal-Android-debug.apk) on Android 7.0 or newer. Open **Server** and enter the HTTPS origin of a trusted, reachable Page to Lesson backend (no extra path). For ongoing use, host the backend on a stable HTTPS origin; a workspace preview address may be temporary or access-restricted. The APK is a native Android shell for the shared Page to Lesson UI, not an offline implementation. AI credentials never go in the APK. Camera capture uses an app-private temporary file and a limited URI grant; image browsing uses the Android document picker. JSON export uses the Android save dialog via an origin-bound WebView message port. These native behaviors were compiled, not verified on a phone.

```sh
# Rebuild the debug APK with JDK, Android SDK API 35 and build-tools 35.0.0.
ANDROID_HOME=/path/to/android-sdk \
  android/build-debug.sh "$PWD/deliverables/PagePal-Android-debug.apk"
```

The Android Studio project is in `android/`. The verified build used the SDK-only Bash build script, not Gradle. The APK is debug-signed for testing; it is not a Play Store release or app bundle.

## Provider configuration

Copy `.env.example` to `.env` and restart after updating it. Keep the keys on the server.

| Variable | Purpose |
| --- | --- |
| `TEACHING_AI_API_KEY` | Optional planner-specific key. Falls back to `AI_API_KEY`. At least one is needed to generate plans. |
| `TEACHING_AI_MODEL` | Optional planner model. Falls back to `AI_MODEL`, then `gpt-4.1-mini`. The planner uses text messages and JSON-object mode. |
| `TEACHING_AI_BASE_URL` | Optional planner provider base ending in `/v1` or the provider’s equivalent. Falls back to `AI_BASE_URL`, then `https://api.openai.com/v1`. The adapter calls `POST /chat/completions`. |

Phase 1 remains independently configurable: a teaching-only key lets the planner work from eligible Phase 1 local OCR and a child-confirmed topic, but does not enable Phase 1 vision. A shared `AI_API_KEY` enables both adapters. Without either key, the app accurately says the planner is not connected. The planner sends bounded text and descriptions to the configured provider, **not uploaded photos**. It does not store plans. Treat the text as private too, and review your provider’s handling policies before production use.

## Architecture and contract

1. `POST /api/lesson-plan` accepts `{ confirmed, learner? }`. It revalidates Phase 1's `resolution`, requires `status: confirmed`, and validates optional age, grade, reading level and a choice of detected language, English or Hindi. Without learner information it uses a beginner-friendly default and plans for self-paced learning. The API is stateless; a resolution is not an authenticated or signed record.
2. The evidence gate rejects unavailable or unreliable source material before contacting the provider. This version is deliberately conservative: any declared Phase 1 source-quality issue or partially unreadable material requests a clearer photo even if the affected part might be unrelated. Recognized text, math, exercises, figures, captions and tables receive evidence IDs and keep their original photo numbers and locations. Confirmed focus and child notes are sent separately and are not used as citations. A narrow exact arithmetic checker flags a contradictory unitless binary equation instead of teaching it.
3. The replaceable Teaching Brain adapter asks for concept analysis, a learning sequence, an appropriate visual strategy, and a different approach for when the child struggles. It can instead return a single clarification question or identify an unsupported visual requirement. The same Phase 1 photo replacement and topic correction controls handle follow-up; there is no second upload pipeline. The API returns `ready`, `clarification_required`, `unsupported`, or `unavailable` for completed requests and safe HTTP errors for invalid input or a provider failure.
4. On `ready`, the server validates the plan before returning it. It checks strict object shapes, evidence quotes, value/unit preservation for supported numeric forms, equation fidelity, typed interaction parameters, scene references, prerequisite order/cycles, and formative/final assessment coverage. Plans distinguish source-grounded claims from inference and real-world analogies, and only nonessential uncertainty may remain in a ready plan.

The exported [`lesson-plan.schema.json`](deliverables/lesson-plan.schema.json) is **lesson version `1.0.0`** and **scene vocabulary `pagepal.scene.v1`**. It describes goals, a fundamental concept and supporting/prerequisite nodes, vocabulary, relationships, applications, alternative strategies, short child-facing instructions, feedback/hints, checks, final assessment and confidence. The JSON Schema describes the structure. Zod and the Teaching Brain validator enforce additional cross-reference, provenance and numeric checks that JSON Schema does not express.

### Phase 3 handoff — no renderer implemented

- A step contains one scene, with local object IDs, primitive shapes, labels, normalized coordinates (`0–1`), optional line or polygon points, and typed relationships. It asks for a declared action: observe, move to a target, match object/target pairs, sequence objects, or choose an object. Ordered steps are `introduce → practice → assess`.
- Animation is limited to `highlight`, `fade_in` or `translate_to`, using the given object IDs and bounded durations. There are no scripts, formulas to execute, external assets, HTML, or URLs in the plan. Treat every label and hint as text. A runtime should allowlist these operations, use the interaction’s typed answer for feedback, and reject unknown schema versions. No physics simulation, drawing engine, or interactive player was added.

## Tests and actual results

| Check | Result |
| --- | --- |
| `npm test` | **29 passed, 0 failed:** 14 unchanged Phase 1 regression tests plus 15 Phase 2 tests. |
| `npm run test:browser` | **3 Chromium checks passed:** desktop upload/OCR and correction/export, mobile viewport picker wiring and retake, and a narrow viewport without horizontal overflow. |
| `npm run test:teaching-browser` | **1 Chromium check passed:** actual local OCR and confirmation, mocked planner clarification, existing topic correction, then plan preview and JSON download. |
| Android build | SDK compile and APK signing verification passed (v2/v3 signatures). Manifest inspection confirmed `ai.pagepal.app`, minimum API 24 and target API 35. No Android device or emulator run. |
| `npm run test:teaching-live` | Reported missing server credentials and did not call a live model. Run it after configuration; inspect the resulting plans for correctness and visual fit. |

Phase 2 synthetic inputs covered **capillary rise in a wick, unit rates, perpendicular bisectors, an early printing timeline, adverbs of frequency, contour-map spacing, and a handwritten spring-scale question**, plus a Hindi map input. The tests exercised different visual strategies, grounding, math and unit checks, unfamiliar input routing, malformed/executable plans, confidence gates, and unsupported capabilities. Model replies were mocked for these tests; fixture plans do not ship in the production code. The tests do **not** establish independent model reasoning or universal teaching capability. To run the browser tests locally, install optional Playwright with `npm install --no-save --package-lock=false playwright` and `npx playwright install chromium`; keep an OCR-only backend running for the Phase 1 browser checks.

## Known limitations and remaining blockers

- **Live AI and device checks remain.** Approve and configure a provider, run live evaluations over unfamiliar material and real non-identifying pages, and review the generated strategies for factual and pedagogical quality. Install the debug APK on an Android device to test the gallery, camera, export, and reconnect flows. The browser test did not exercise Android native code.
- **Validation is not a fact-checker.** Verbatim quotations and arithmetic/quantity guards can catch some fabrication, but do not prove that a claim follows from the cited text, detect every source contradiction, or verify symbolic math, conversions, or every localized unit. Symbolic math is retained verbatim when represented in the plan and marked unverified. Other detected languages depend on provider support and their language names or tags being recognized; the offline reader still only handles printed English.
- **Visual scope is limited to planning supported primitives.** If those primitives cannot faithfully represent a topic, the model is directed to flag that limitation. Production hosting, access controls, child-privacy review, and a release-signed Play Store build are separate from this debug deliverable.

## Files created or modified

| Change | Files |
| --- | --- |
| New server planner | `src/teaching/contract.js`, `src/teaching/engine.js`, `src/teaching/arithmetic.js`, `src/teaching/provider.js` |
| New frontend planner | `public/teaching.js` |
| New Android shell and build | `android/settings.gradle`, `android/build.gradle`, `android/gradle.properties`, `android/app/build.gradle`, `android/build-debug.sh`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/java/ai/pagepal/app/MainActivity.java`, `android/app/src/main/java/ai/pagepal/app/CaptureProvider.java`, `android/app/src/main/res/values/styles.xml`, `android/app/src/main/res/drawable/pagepal_icon.xml` |
| New tests | `test/teaching-fixtures.js`, `test/teaching.test.js`, `test/teaching-browser.mjs`, `test/teaching-live.mjs` |
| New artifacts/report | `deliverables/PagePal-Android-debug.apk`, `deliverables/lesson-plan.schema.json`, `PHASE2_REPORT.md` |
| Existing files extended | `src/server.js`, `public/app.js`, `public/styles.css`, `.env.example`, `.gitignore`, `package.json`, `package-lock.json`, `README.md` |

**Phase 3 has not started.**
