# Page to Lesson Phase 5 — Parent Dashboard

**Status:** Implemented and tested as a fictional-profile sandbox. Phase 6 was not started. The dashboard is available at `/parents` on the Phase 5 preview. The debug APK is `deliverables/PagePal-Phase5-Android-debug.apk`.

## Open the sandbox

1. Open the preview directly in a browser and choose **Parents**, or navigate to `/parents`. The Arena HTTPS sandbox opts into browser-partitioned cookies so supported browsers can sign in inside the embedded preview. Without that mode, the embedded parent page explains how to use a top-level tab. The raw sandbox URL may require Arena authorization.
2. Create an account with fictional details and keep the one-time recovery code somewhere private. Add a fictional child nickname. The dashboard starts empty.
3. Choose **Start child learning**. This signs the parent out of that browser and opens managed learning. Use a validated lesson plan from the photo-to-lesson flow or open a saved plan in the player. The built-in sample is not accepted as managed progress. In the preview, English OCR is available without credentials; generating a new plan requires a configured teaching provider.
4. Complete a lesson, then sign in again to view its report. Or import a prior Phase 4 learning-report JSON from **Learning history**. Imports are identified separately and do not count as managed starts or completions. Do not use real child uploads or profiles here.

The APK reuses the trusted-HTTPS Android WebView shell. Install the debug APK and enter the HTTPS origin of a running Page to Lesson backend under **Server**. The APK does not bundle a server or AI provider. Existing Android file picker and document export paths are reused for lesson/report JSON.

## Architecture and changed files

Before Phase 5, Page to Lesson had a Node HTTP app with explicit static routes, validated lesson/report contracts, an Android WebView shell and opt-in device-only Phase 4 checkpoints. There was no account system or family database. The Phase 4 baseline was 55 Node checks. Phase 5 adds to these layers; it does not replace the OCR pipeline, planner, scene contracts, teaching engine, lesson player or existing report schema.

| Files | What changed |
| --- | --- |
| `src/parent/schema.sql`, `service.js` | Private SQLite tables, ownership, consent, retention, audit, profiles, reports/history, managed session leases and plan entitlements. |
| `src/parent/router.js`, `auth.js`, `contracts.js`, `billing.js` | Family API, request validation, session credentials, recovery, rate limiting, verified simulated receipts and provider interface. |
| `src/server.js`, `package.json`, `package-lock.json`, `.env.example`, `.gitignore` | Additive routing and managed upload gate, SQLite dependency, configuration and database exclusions. |
| `public/parent/{index.html,styles.css,app.js,api.js,managed.js}` | Responsive parent dashboard, client requests and managed child session integration. |
| `public/{index.html,app.js,teaching.js}`, `public/player/{index.html,app.js,launch.js,player.js,styles.css}`, `public/teacher/progress.js` | Entry points, optional managed defaults, access gating and Phase 4 report handoff. Anonymous checkpoints and exports remain available where previously supported. |
| `test/parent.test.js`, `test/parent-browser.mjs` | HTTP/database and Chromium regression coverage using fictional accounts and a test-only lesson. |
| `android/app/build.gradle`, `android/build-debug.sh`, `deliverables/PagePal-Phase5-Android-debug.apk` | Version 0.5.0, code 4; original WebView shell and app ID retained. |

## Accounts, sessions and ownership

Adult declaration and explicit sandbox agreement are required at registration. Sign-in uses email and a salted scrypt password hash; email ownership is **not** verified. Session identifiers and offline recovery codes are stored as hashes. The recovery code is displayed once, rotated on use, and resets existing parent and managed-child credentials. Accounts support name/privacy edits, current-session logout, global sign-out and password-confirmed deletion. Mutating family requests require JSON, a custom intent header and a same-origin check when an Origin header is sent. Session cookies are HttpOnly and SameSite Strict; the HTTPS preview forces Secure cookies. Credential attempts are rate limited in the server process.

Every parent child/report route checks parent ownership; cross-account and cross-child report identifiers return not found. A child grant exposes only its nickname, language/reading defaults and its session allowance, with no family dashboard or cross-child access. Parent and child credentials expire after 12 and 8 hours respectively. Opening child mode replaces the parent credential in that browser; recovery or global sign-out revokes all outstanding parent sessions and child grants for that account. Profile records use a nickname, optional age band and reading level, language preference and preset avatar. Age bands are not sent to the planner, and language/reading defaults remain editable on the lesson form.

## Learning reports and managed controls

The player sends its existing `1.0.0` Phase 4 report at completion. The server validates the schema and internal summary consistency and binds submissions to the managed session and lesson fingerprint. This is not independent verification of client learning events. A parent-imported report is also schema-validated but is not authenticated as a device record. The dashboard reads stored reports rather than prefilled statistics; it does not infer mastery from time or clicks. It shows managed starts/completions, report-scoped independent/assisted and partial/practice evidence, recent lessons and suggested next activities. History supports subject/topic search, India-local date range, status, chronological sorting and report detail. Export preserves the existing versioned JSON fields and values; it does not promise identical whitespace. If the report records level-four support, details identify that an alternate view was offered. The source schema does not record the exact explanation text or full hint history; the dashboard does not reconstruct either.

The server enforces the lower of the parent’s daily allowance and the plan allowance, with midnight rollover in `Asia/Kolkata`. An allowed start consumes an allowance. Session leases respect time limits and child grants; the client checks roughly every ten seconds and on return to the active tab. Pausing or withdrawing consent rejects managed requests, and withdrawal removes the affected managed/imported history and revokes child grants. The managed player fails closed when access cannot be checked; it does not store managed checkpoints locally. The anonymous Phase 1–4 path is intentionally retained. These controls are **not** device-wide parental controls and do not apply to a separate anonymous browser, offline copy or downloaded file.

## Privacy and India readiness

The family database does not store page images, OCR text, raw player events, card details, full child names, birthdays, child emails or school identifiers. Managed photo requests require a valid, unpaused, consented browser grant. The original upload pipeline remains in place: OCR is local in this preview; if enabled separately, the AI vision provider receives the image for reading as disclosed at upload. Avoid personal details even in lesson titles and imported metadata. Parent-controlled report retention is 30, 90 or 180 days (90 by default). Records are removed by request-triggered and background cleanup. Optional in-app notices are off by default, not promotional, and limited to lesson completion, limit and sandbox plan changes. Consent events include time, action, version and sandbox method; audit entries track actions, not lesson behavior. Deleting a child cascades to associated family records; deleting the parent removes its family data and audit entries from the live database. Downloaded files and storage-level backups are outside that cleanup.

**No real child data is authorized.** The declaration does not verify age, identity, or guardianship. India's notified Rule 10 sets out how verifiable parent consent must be obtained and adult/identity due diligence performed [3](https://www.dpdpa.in/dpdpa_rules_2025/Rule_10.htm). A deployment review must confirm applicable commencement and requirements, whether learning observations fall under restrictions on tracking/behavioural monitoring, the required notice and rights/grievance process, incident handling, processor practices and deletion from backups. Do not assume an exemption. The sandbox is not a legal compliance certification or a production security assessment.

## Subscription / entitlements

| Tier | Default daily managed starts per child | Default child profiles |
| --- | ---: | ---: |
| Free | 2 | 3 |
| Plus | 8 | 6 |
| Premium | 20 | 10 |

Allowances are configurable. Simulated approval verifies a server-issued receipt against its checkout, account and plan before changing entitlements; a decline leaves the prior plan unchanged. Switching between paid tiers is simulated immediately; cancelling retains the current simulated tier through the term, then falls back to Free. A simulated term lasts 30 days. After downgrade or expiry, existing profiles and reports remain readable but the lower allowance and future profile-creation cap apply. There are no prices, card fields, charges, auto-renewal, provider webhook or live provider credentials. The adapter interface separates checkout/receipt verification from entitlements; no production adapter is enabled.

## How to run and verify

```sh
npm ci
PAGEPAL_FAMILY_MODE=sandbox npm start
npm test
npm run test:parent-browser
```

Family routes are disabled when `PAGEPAL_FAMILY_MODE` is unset or not `sandbox`. Development SQLite defaults to `.local/pagepal/parents.sqlite`, outside served paths and excluded from workspace snapshots; configure `PAGEPAL_PARENT_DB` for a persistent private disk on a suitable single-instance host. A public HTTPS deployment should require `PAGEPAL_SECURE_COOKIES=1` and only enable `PAGEPAL_TRUST_PROXY=1` behind an ingress that overwrites forwarded host/protocol headers. The preview storage is sandbox-scoped. SQLite is not a shared or durable database on stateless/serverless deployments. No Vercel or Supabase deployment was performed.

| Verification | Actual result |
| --- | --- |
| `npm test` | **60/60 passed**, including the previous 55 and 5 new family suites: CSRF/auth/expiry/recovery/revocation, ownership, report validation/import/filtering, midnight and session limits, pause/withdrawal/upload gating, billing/expiry/retention/deletion, and disable mode. |
| Browser commands | **16 Chromium scenarios passed**: 3 upload checks, 1 planner flow (mock provider), 5 player checks, 4 adaptive teacher checks, and 3 new family scenarios. The new scenarios include Pixel 5 emulation, tablet/320px layout, an actual played Phase 4 lesson with matching child/parent JSON exports, and pause/cookie-loss propagation. |
| Android artifact | SDK build and signature verification passed (v2 and v3). Package `ai.pagepal.app`, min API 24, target API 35, version 0.5.0/code 4. **Not installed or exercised on a physical Android device or emulator.** |
| Runtime and dependencies | Live preview bound to port 3000 and served sandbox routes; a forwarded-host request returned `Secure; HttpOnly; SameSite=Strict` cookie attributes. `npm audit --omit=dev` reported zero known vulnerabilities at the time of checking. |

## Remaining blockers for real deployment

Verifiable adult/guardian consent, legal review of child data and learning observations, an independent application security review and durable storage/backups remain required. No live AI provider or payment processor was exercised; password recovery requires possession of the offline code, no email is sent. Native camera/picker/JSON save, WebView accessibility and device performance require physical testing. The scripted lesson scenarios verify software behavior, not educational efficacy or learner mastery.

### Preview sign-in follow-up

The HTTPS sandbox can opt into `PAGEPAL_EMBEDDED_COOKIES=1` for `Secure; HttpOnly; SameSite=None; Partitioned` session cookies. The default standalone mode remains SameSite Strict. The sandbox still enforces same-origin mutation checks and rejects cross-site family requests. The UI shows a pending state and reports sign-in when the browser does not keep the cookie. Six parent browser scenarios passed, including actual cross-site HTTPS iframe registration, sign-out, sign-in, saved Usage controls and isolated top-level cookies; the other cases cover standalone fallback and simulated missing cookies. All 60 Node tests passed. The local tests model an Arena-like frame; an authenticated request through the private Arena proxy was not tested from the sandbox. The preview server restarted using the existing SQLite file.

When sandbox cookies are fully blocked, `PAGEPAL_PREVIEW_MEMORY_SESSION=1` allows a parent-only, HTTPS preview credential to remain in the current page's memory for up to one hour. It is not stored in browser storage, the URL, or rendered UI. Refreshing the page requires signing in again, but saved changes persist in SQLite. Opening managed child mode still requires cookies. This fallback was tested by suppressing every `Set-Cookie` response in a cross-site HTTPS preview, saving Usage controls, reloading and signing in again. The expanded suite passed **61 Node checks and 7 parent Chromium scenarios**. The Arena preview was restarted against the existing sandbox database with the fallback enabled.

### Child-generated IDs and device pairing

The child device opens `/join` and requests a `PP-` Child ID and a one-time, 15-minute pairing code; no name, email or learning data is collected at that point. The authenticated parent uses **Connect a child**, supplies both values and a fictional nickname, and records the sandbox declaration. The parent can then manage reports and limits using the existing ownership checks. The child uses **Check if my parent connected** and **Continue to learning** to activate the normal managed grant. The code is stored as a hash, claims are rate-limited and transactional, and claiming does not work with the ID alone. Parent-created profiles and existing profiles have stable Child IDs too; existing records were not reset. The active device link lasts up to 30 days, with managed grants lasting up to eight hours. One device can be linked per profile. Unlink/reconnect through **Child profiles** retains the permanent Child ID and history. Withdrawal, deletion, recovery and signing out everywhere end linked device access as appropriate. Reconnect requires a fresh code on the replacement device and renews the device link. The child device still needs browser cookies; the sandbox parent-only tab fallback can submit the parent side of a claim. Use two separate browser sessions or devices pointed at the same authorized Page to Lesson backend. Production guardian verification and native-device runtime testing remain out of scope.

Verification: **62 Node checks and 8 parent Chromium scenarios** passed, including expired/rotated/replayed pairing proof, cross-parent ownership, managed pause and withdrawal, and two separate browser sessions with link/unlink/reconnect on the same stable ID.

For browsers where the sandbox proxy or iframe discards child cookies entirely, the HTTPS-only `PAGEPAL_PREVIEW_CHILD_SESSION=1` opt-in allows a short-lived, child-scoped fallback stored only in the preview tab’s session storage. No parent credential is stored there. The preview can generate a Child ID, link through a separate parent session, start a managed lesson after same-tab navigation, and receive normal limits/pause/unlink enforcement. The fallback requires tab storage support; use **Reconnect device** to restore the same profile after temporary access expires or the tab is closed. The child grant lasts up to one hour in fallback mode. Browser tests deliberately removed all child `Set-Cookie` response headers and verified the complete flow through lesson start and parent unlink. **62 Node checks and 9 parent Chromium scenarios passed.** The live Arena preview advertises the child fallback; authenticated tests were performed against a controlled HTTPS preview frame, not the user’s browser.
