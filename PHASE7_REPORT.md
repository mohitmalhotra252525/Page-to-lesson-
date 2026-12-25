# Page to Lesson — Phase 7 validation and controlled pilot decision

**Decision: NO-GO for a real-child pilot.** A restricted adult-only, synthetic rehearsal is the next stage, contingent on a separate staging host and approval. The Phase 7 audit was performed in the workspace. The separate `phase-7-staging` Git branch is only for an authorized, protected Preview; this is not a production release. No DNS change, purchase, charge, or enrollment was performed. Historical architecture and package/compatibility identifiers were preserved.

Status: **PASS** = implemented and tested in the stated scope; **PARTIAL** = implemented but incompletely validated; **BLOCKED** = missing infrastructure, credentials, or approval; **NOT TESTED** = no successful test evidence. These labels do not transfer from fixtures to production.

## 1. Phase 1–6 readiness and pre-change audit

[Pre-change audit](validation/phase7/BASELINE.md) · [Phase 6 report](PHASE6_REPORT.md) · [prior live document evidence](deliverables/Claude-Document-Scan-Evidence.json)

| Phase | Status | Verified scope and boundary |
|---|---|---|
| 1 — Photo understanding | **PARTIAL** | Original and clean baseline suites, actual local OCR, prior real English/Hindi vision images and prior browser touch-size document scan. Direct PDF is unsupported. Prior tests did not cover every layout or document. |
| 2 — Teaching | **PARTIAL** | Evidence-bound planner/contracts and a new fixture-backed gate-to-validated-plan handoff. No successful Phase 7 paid planner call or independent educator review. |
| 3 — Player | **PARTIAL** | Declarative renderer and validation covered by automated regression. General device/input coverage not established. |
| 4 — Adaptation | **PARTIAL** | Deterministic, observation-based adaptation and local checkpoint regressions, no efficacy or real learner testing. No external adaptive AI charges. |
| 5 — Families | **PARTIAL** | Sandboxed ownership, pair/revoke, consent records, deletion/export, retention, quota and fake payment tests. Attestation is not verified guardian consent; existing external function entry has no durable family DB. Imported progress is separate, and authenticated client events are not independent verification of a child’s work. |
| 6 — Prior integration | **PARTIAL** | Historical 63/63 Node, 22 Chromium scenarios, 17 actual local-OCR requests and 8 focused checks. Historical end-to-end planner was simulated. Later vision document success did not validate Phase 7 classification, physical devices, production data handling or instructional quality. |

## 2. Educational intent and integration

| Feature | Status | Implementation and boundary |
|---|---|---|
| Three-way intent | **PARTIAL** | Opt-in `PAGEPAL_PHASE7=1`. The existing image understanding request receives image blocks and bounded learning-goal text, and returns a typed decision, evidence regions, content descriptors, concepts, uncertainty, rating and next action. Context includes diagrams, symbols, charts, tables, maps, objects, relationships and mixed content. No topic lookup and no third provider call. Low, missing or incorrect-page evidence becomes uncertain; quality blocks stay in force. Ratings are evidence-strength heuristics, not calibrated probabilities, and are not displayed to children. Claude output validity and educational correctness are different questions. |
| Clarification / unrelated branch | **PASS (mocked provider + real UI/HTTP)** | The scanner shows one child-friendly question; it retains original images in browser memory and sends those images with the revised goal for new reasoning. A goal is a preference, never proof or an instruction. Unrelated content cannot confirm or plan; the UI invites another photo or an explanation of what to learn. A known unavailable visual provider shows a retry state, not a claim that local OCR assessed the topic. |
| Handoff integrity | **PASS (staging contract)** | Only a signed educational scan, ordinary quality/topic checks, and signed confirmed focus can enter the staged planner. Session-bound short-lived receipts reject modified, missing, expired and other-session payloads; exports omit the receipts. Existing legacy behavior remains behind the original configuration until private qualification. Existing player, adaptation and parent data paths are preserved. |
| Grounded safe generation | **PARTIAL** | Intent instructions treat images, OCR and goals as data; unrelated/uncertain branches suppress their extraction payload, and earlier validated evidence, schema, arithmetic and no-external-asset rules remain. Prompt injection rules and validation are not a guarantee of child-safety or malicious-content detection. Independent review, testing of harmful/non-educational edge cases, provider policy checks and appropriate moderation remain necessary. |

## 3–4. Classification cases and actual clarification tests

The [case manifest](validation/phase7/corpus.mjs) combines prior public/attributed education materials and new authored synthetic scenes. [Offline results](validation/phase7/offline-results.json) report **15 actual HTTP uploads**, all HTTP 200 and all **uncertain / clarification fallback**, with **no live model calls or lessons**. They measure fail-closed behavior, not classification accuracy. The separate live runner exited **2** before any call: no private Phase 7 Anthropic credential was present. Existing public deployment was not used for the Phase 7 test.

| Case | Pre-labeled expectation (not prediction) | Observed offline |
|---|---|---|
| Math homework; science diagram; geography map | Educational for each | Uncertain fallback for each |
| Historical handwritten study; synthetic historical record | Educational for each; source legibility still matters | Uncertain fallback for each |
| Authored Hindi exercise; unfamiliar diffraction topic | Educational for each | Uncertain fallback for each |
| Cricket depiction, no goal | Uncertain | Uncertain fallback |
| Same cricket depiction, asks about ball seam | Educational if visible evidence supports the goal | Uncertain fallback; intent influence **NOT TESTED live** |
| Synthetic adult portrait | Unrelated without a goal | Uncertain fallback, not an unrelated classification |
| Restaurant menu; machinery depiction | Uncertain for each | Uncertain fallback for each |
| Worksheet plus promotion | Uncertain scope on this reference; educator may accept isolating worksheet | Uncertain fallback |
| Severely blurry educational image | Uncertain | Uncertain fallback |
| Incomplete math crop | Educational relevance can still be present; planning requires a clearer source | Uncertain fallback |

A scripted provider returned uncertain → unrelated → educational with a supported goal. Real HTTP/Chromium proved that a simulated 502 preserves the file, one-question UI rereads it, unrelated shows no lesson control, and an explicit confirmed educational topic reaches a validated fixture lesson. The test did not send the fixture to a live model. Actual cricket, machinery and ordinary personal photographs were **NOT TESTED**; synthetic depictions are not proxies for performance on real photos. **BLOCKED**: a private run with the intended provider and educator scoring, followed by a distinct holdout with properly consented/licensed non-child media. Review a confusion matrix, false educational acceptances, unresolved cases, goal-supported/unsupported pairs, and separate intent relevance from readability and lesson quality. No universal accuracy figure is claimed.

## 5–13. Architecture, safety, operations and verification

| Area | Status | Evidence, remaining limitations |
|---|---|---|
| Frontend/backend and provider configuration | **PASS (repository + test)** | Existing modules and deployment entry retained. Keys remain server-side; secrets are ignored by Git. Provider abstraction and timeouts retained. Privately reviewed actual AI deployment configuration remains separate. |
| API auth and sessions | **PARTIAL** | Private stage HTTP access gate, digest-based signed cookie/receipts, existing managed guard, `SameSite=Strict`, `HttpOnly`, `Secure` with HTTPS configuration, `no-store` stage, and pause tested on loopback. Not per-family verified enrollment; simple shared access is for adults only. Frontend expiring scan can be reuploaded. No durable replay ledger or account-level end-to-end stage auth rehearsal yet. |
| Dependency audit | **PASS (advisory snapshot)** | `npm audit --omit=dev` returned 0 advisories against the tested dependency tree. This is not a penetration test or proof of secure code. |
| File safety / minimization | **PARTIAL** | Server enforces file count/size/type and decode, image-only formats, original page numbers, stripping metadata from provider rendition, no new persistent image storage, and text-only UI DOM construction. PNG/JPG/WebP only; no direct PDF. Content passes to configured provider; vendor-side logging/deletion/retention and reverse-proxy configuration need auditing. |
| Access, consent, retention, parental control | **PARTIAL / BLOCKED** | Parent/child account isolation, fictional consent, pause, deletion/export and bounded retention remain sandbox features. Verified adult identity/consent and authorized long-term care of records are **BLOCKED**; no legal sign-off. Restrict logs, infrastructure and exports and use fictional profiles only. |
| Database and recovery | **PARTIAL** | Existing SQLite constraints/transactions maintained; no migration needed for memory-only stage metadata. Local synthetic WAL snapshot restored an earlier row and passed SQLite integrity/foreign-key checks. No production DB provision, encrypted backup retention, disaster-recovery drill, custody or data-deletion reconciliation. |
| Error/recovery and duplicate work | **PARTIAL** | Bounded AI calls, fail-closed intent, friendly fallback, retry with same browser-selected photos, signed state expiration, and same-session in-flight duplicate protection (not durable or exactly-once billing). Validated existing saved-lesson workflows persist; no new durable photo or intent resume after tab close, and no real-device network fault run. |
| AI limits and tokens | **PARTIAL** | Per process/UTC day and global minute budgets; session and validated managed child/parent counters. Provider-report input/output and supported cache counters only when returned; malformed results can still incur charges. OCR latency measured, intent shares vision-understanding call and has no independent token attribution; adaptive path is deterministic. There is no cluster-wide/per-user token ledger, persistent replay protection or guaranteed retry cancellation. |
| Spend control | **PARTIAL** | Optional Haiku 5.5 staging guard on provider-measured public list-price accounting, stops subsequent work at budget or unknown usage. Tested with synthetic metering. Not a hard cap: in-flight work can overshoot, process restart/scaling resets local counters, invoice credits/taxes are unknown. Require provider-enforced limits and durable shared metering before children. |
| Monitoring | **PARTIAL** | Allowlisted JSON stage events capture API, upload, OCR, intent, clarification, vision/planner, security and latency. No raw OCR, text, photos, IDs, credentials or arbitrary exception payload fields logged by this monitor. Staging events carry a stage label and remain outside production. No ingestion/alert logs tested on hosted infrastructure; consent, proxy access logs, vendor logs and retention still require review. No new analytics or behavioral tracking. |
| Payment and pricing | **PARTIAL sandbox / BLOCKED real** | Existing backend-owned sandbox entitlements, app-labelled demo, and signed sandbox status; existing plan caps configurable. No real credentials, verified settlement/webhook, charge or final price. Real pending/failed/cancelled/refund lifecycles not qualified. Keep real checkout off. |
| Deployment and stage separation | **PARTIAL** | Node 22 clean dependency install, existing build config and local tests. No public deployment done; real HTTPS/persistent storage, signed release, database/backup environment, guardian policies and rollback rehearsal not done. [Runbook](validation/phase7/PILOT-RUNBOOK.md). |
| Automated verification | **PASS for stated local scope** | 70/70 baseline, 77/77 final Node 22 tests, real loopback Chromium staged flow with test doubles and a synthetic SQLite backup drill. Offline corpus is actual OCR/quality routing; no live inference. |
| Wider browser regression | **PARTIAL** | The two legacy upload/teaching suites timed out waiting for the expected next control; the combined runner then timed out during player, so player/teacher/parent browser suites were not completed in that run. A focused recheck of the same printed fixture worked over direct HTTP and Chromium (200 → `clarify_topic`). Root cause of the earlier timeouts is unresolved. See the [initial log](validation/phase7/evidence/browser-regressions.txt) and [focused OCR probe](validation/phase7/evidence/ocr-browser-probe.txt). |
| Physical devices / child outcomes | **NOT TESTED** | No physical Android camera/gallery/WebView/session/pairing, no iOS device, no supervised learning efficacy or real-child session. Browser touch-sized emulation is not a device trial. |

## 14–17. Blockers, required services, operating estimates, pilot decision

**BLOCKED:** obtain (1) a private staging project/ingress with HTTPS and per-family access plan, (2) a separate provider workspace/secret with approved data terms and hard spending boundary, (3) durable database, identity/consent, atomic rate/budget ledger, encrypted backup and recovery with assigned operators, (4) support and incident process, verified privacy/legal approvals and child-safety review, (5) independent educator scoring and physical-device checks, and (6) verified payment integration only if payments will later be requested and approved. No public invite and no real-child test until these are satisfied.

**Illustrative AI operating estimate, not an invoice or a release budget:** 20 supervised learners × 10 scans/month = 200 scan sessions. Assume each session has two image calls (quality and understanding) totaling 7,000 input / 1,500 output tokens, plus one planner call using 4,000 input / 2,000 output tokens, all individual requests below 100k prompt tokens, no cache/retries/tools. That is 2.2 million input + 0.7 million output tokens or **about USD $0.57/month AI-only** at the official Haiku 5.5 base list rates ($0.10/$0.50 per million). These token counts are hypothetical, not sampled children or actual bills. Clarification reuploads and retries add calls; above-100k prompts use different rates. Hosting, persistent DB, backups, monitoring, consent and support are **not priced** without infrastructure/vendor selection. No claim that a real pilot will cost $0.57. [Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)

**NO-GO for real children.** Next step is secure adult-only staging plus a sampled, educator-reviewed live evaluation and documented privacy/operational sign-off. No participation or payment until explicit approval.

### Reproduce

```sh
# Under Node.js 22 with matching native dependencies:
npm ci
node --test --test-concurrency=1 test/*.test.js
node validation/phase7/browser.mjs             # needs Playwright and Chromium
node validation/phase7/backup-drill.mjs
node validation/phase7/check.mjs                # local OCR/filter fallback
# Only after an approved private staging secret is configured; incurs provider usage:
node --env-file-if-exists=.env validation/phase7/check.mjs --live
```
