# Page to Lesson

**Current status:** [Phase 6 validation report](PHASE6_REPORT.md) — not ready for a real-child pilot. [Android debug APK 0.5.1](deliverables/Page-to-Lesson-debug.apk) · [Google Play listing draft](deliverables/Play-Store-Listing.md) · [Phase 6 evidence bundle](deliverables/PagePal-Phase6-Validation-Evidence.zip) · [Phase 5 Parent Dashboard](PHASE5_REPORT.md) · [Learning report schema](deliverables/learning-report.schema.json)

**Phase 7:** [Staging validation and pilot decision](PHASE7_REPORT.md) · [Controlled pilot runbook draft](validation/phase7/PILOT-RUNBOOK.md). Phase 7 is private staging-only and is not approved for real-child enrollment.

For the optional Claude Haiku 5.5 transport and live validation commands, see the [Phase 6 Claude rerun notes](PHASE6_CLAUDE_RERUN.md).

Open **Parents** or `/parents` in the live preview. For local development, opt in with `PAGEPAL_FAMILY_MODE=sandbox npm start`. Use **fictional profiles only**: parent identity verification and payments are not live. To exercise reporting, complete a managed lesson from a validated plan or import a Phase 4 report. For the Android APK, enter the HTTPS origin of a running backend under **Server**. See the Phase 5 report for configuration and limitations.

Open **Lesson player** in the preview or use `/play` to open a saved lesson. Use **Hint** for progressive visual assistance and **Save progress on this device** only if you want to resume the same lesson later. Finish the lesson to see its learning report.

Earlier work: [Phase 4 Adaptive Teacher](PHASE4_REPORT.md) · [Phase 3 2D Engine report](PHASE3_REPORT.md) · [Phase 2 Teaching Brain and provider setup](PHASE2_REPORT.md) · [v1 scene schema](deliverables/lesson-plan.schema.json) · [v2 scene schema](deliverables/lesson-plan.v2.schema.json)

## Phase 1: Universal Upload & Understanding (original report)

Page to Lesson reads uploaded educational pages, shows what it understood and where it is unsure, and asks the child to confirm or correct the study focus. Topics come from the uploaded evidence and the child’s choices, not a fixed curriculum or a prepared lesson library. This section records the Phase 1 implementation; the linked report explains what Phase 2 subsequently added.

## Workspace inspection

The initial `/home/user` workspace was empty, including hidden project files. There was no Git repository, source tree, package manifest, framework, backend, database, authentication, AI integration, or existing functionality. All files below are new; no pre-existing files were overwritten. Nothing was deployed.

## Run locally

Use Node.js 20.19 or newer and npm. Tesseract.js and its English recognition data are installed with the project dependencies; OCR does not download language data at runtime.

```sh
npm ci
npm start
```

Open the Page to Lesson preview or `http://localhost:3000`. Without provider credentials the app runs in English OCR mode. It shows sufficiently confident text and lets the child supply and confirm a topic; it does not pretend to infer topics or understand diagrams in that mode.

To enable the multimodal reader, copy `.env.example` to `.env`, set `AI_API_KEY`, and restart. Never commit the `.env` file.

| Variable | Required? | Default / role |
| --- | --- | --- |
| `AI_API_KEY` | For multimodal reading only | Server-side credential for the configured provider. Unset for local-only OCR. |
| `AI_MODEL` | No | `gpt-4.1-mini`. Use a model that accepts supplied images and JSON-object mode if you change it. |
| `AI_BASE_URL` | No | `https://api.openai.com/v1`. The adapter calls the OpenAI-compatible `POST /chat/completions` interface. |
| `PORT` | No | `3000`. The Node server binds to `0.0.0.0` for the live preview. |

## What Phase 1 implements

- **Upload:** gallery/file picker, mobile camera capture hint, desktop drag-and-drop, previews, replacement/removal, upload and processing feedback, and client plus server validation. Accepts up to four still JPG, PNG or WebP images, each no larger than 8 MB or 32 megapixels. Unsupported formats, invalid content, oversized files and busy/error states return friendly messages.
- **Quality first:** Sharp validates and decodes the image, applies EXIF orientation, strips metadata by re-encoding, then checks resolution, lighting, contrast and blur. When configured, a separate vision preflight checks issues that depend on the content: cropped material, sideways content, tiny labels, overlapping sheets, glare and obscured details. Issues carry the original photo number and a location where available. Pages judged completely unreadable are not sent to OCR or the interpretation pass.
- **Understanding:** Tesseract.js provides local English printed-text OCR. The optional multimodal adapter interprets the photos and uses OCR as supporting evidence, not as the source of truth. The structured contract holds text, language, subject, topic, concepts, subtopics, exercises, figures and associated captions/labels, tables, math, uncertainty and topic candidates. Missing values can stay null and page regions are validated. The adapter is prompted to transcribe only visible material and ignore instructions embedded in uploads.
- **Clarification and confirmation:** A clear, high-confidence topic can go to confirmation. The app asks for a retake when content is unreadable, clarification or a clearer photo when a section is unclear, a child-supplied topic when it is ambiguous, or a selection when several topics are present. It asks one question at a time. The child can correct the focus and review that correction before confirming. Child-provided clarifications are marked unverified and are not merged into recognized source text.

## Architecture and data handoff

```text
Browser → Node HTTP upload → Sharp validation and local quality checks
  → optional vision quality preflight → Tesseract.js OCR
  → optional vision interpretation → validated analysis + next question
  → child correction / confirmation → validated versioned JSON download
```

The `vision` adapter exposes `inspect(images)` and `understand(images, ocr, issues)`; the OCR adapter exposes `read(images)`. The pipeline and client do not depend on a provider’s native response schema. `src/contract.js` is the source of truth for schema version `1.0.0`.

- `GET /api/capabilities` reports active reader mode and upload limits, never credentials.
- `POST /api/analyze` accepts multipart `photos` fields, returning the quality report, OCR or interpretation, and the next clarification/confirmation action.
- `POST /api/resolve` accepts the analysis, optional draft, and a child action. It returns a validated review/confirmation object with the original analysis, selected focus, its provenance and separate child notes. The UI downloads this result after confirmation. It is session data, not a signed record or a substitute for authentication.

## Privacy and deployment boundaries

The app does not persist uploaded files, filenames, analysis or notes to a database or disk. Browser previews are temporary object URLs; no public file-serving route exists for user uploads. API results use `Cache-Control: no-store`. The server bounds request size and active analysis work, rejects browser-designated cross-site submissions, and uses generic messages for internal/provider errors. No login or tracking was added, and nothing should be uploaded that identifies a child. In multimodal mode the configured provider receives re-encoded images and may receive OCR text. Page to Lesson does not control provider retention or access policies. Review those policies, put rate limits and appropriate access controls in front of the endpoint, and validate your child-privacy requirements before production deployment.

## Tests and actual results

`npm test`: **14 passed, 0 failed.** Includes real English OCR on a synthetic printed textbook page, local blur/darkness/resolution and EXIF handling, HTTP file validation, no-store responses, and safe provider failures. Synthetic handwritten, equation, pulley, estuary map/chart, multiple-topic, cropped and unfamiliar-topic fixtures exercise the configured adapter with **mocked provider responses**. These tests check response validation, photo references, preservation of unknowns, and the clarification/confirmation workflow. They do not measure a live model’s recognition accuracy.

Chromium smoke checks: **3 passed.** Actual browser-to-server checks covered desktop help, invalid file feedback, add/replace/remove, real OCR, correction, confirmation, JSON download and reset; a 390 px mobile viewport with native capture picker wiring, a low-light retake and successful replacement; and a 320 px viewport without horizontal overflow. The mobile check simulated selection in Chromium, not a physical phone camera.

To rerun the browser smoke checks against an OCR-only server:

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
# Run npm start in one terminal (AI_API_KEY unset), then in another:
npm run test:browser
```

Set `PAGEPAL_TEST_URL` to target a different local preview. `PLAYWRIGHT_MODULE` can point to a separately installed Playwright module.

## Limitations and remaining blocker

- **Live multimodal testing is blocked on provider credentials.** The adapter is implemented and tested with simulated responses, but no live interpretation of handwriting, mathematical notation, figures, charts, maps or multilingual material was verified in this workspace. To close the Phase 1 acceptance criteria, configure an approved provider and repeat those checks with real, non-identifying photographs. Verify how often the model misses uncertainty or reports it incorrectly.
- Local OCR primarily supports printed English. Quality checks are heuristics; visual preflight and topic confidence are model-dependent and do not guarantee correctness. JPEG/PNG/WebP are supported; HEIC, PDFs and other formats are not. Native capture availability is device-dependent.
- The session clears when the page is reloaded. A downloaded JSON summary may contain recognized text and should be treated as private. The app does not attempt to teach or solve exercises.

## Files created

| Files | Purpose |
| --- | --- |
| `public/index.html`, `public/styles.css`, `public/app.js` | Responsive upload, review and confirmation UI |
| `public/art/pagepal.svg`, `public/art/upload.webp`, `public/fonts/jakarta.woff2`, `public/fonts/LICENSE` | Local icon, illustration and font assets |
| `src/server.js`, `src/images.js` | HTTP API, file validation, privacy controls and quality checks |
| `src/providers.js`, `src/pipeline.js`, `src/contract.js` | Replaceable OCR/vision adapters, workflow and versioned validation |
| `test/fixtures.js`, `test/phase1.test.js`, `test/browser-smoke.mjs` | Synthetic materials and automated tests |
| `package.json`, `package-lock.json`, `.env.example`, `.gitignore`, `README.md` | Setup, environment template and report |

Phase 1 did not include teaching, a runtime, or later-phase features. For current status see [the Phase 2 report](PHASE2_REPORT.md).
