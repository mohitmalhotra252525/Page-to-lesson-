# Page to Lesson — controlled pilot runbook (draft, not consent or launch approval)

## Current gate

**Adult staff and vetted synthetic/public materials only. Do not invite or enroll children.** The staging password is a shared test perimeter, not proof of guardian identity, consent, participation, or mastery. Do not enable payments. The existing public site is not this pilot; it was not changed or used as an evaluation target for Phase 7.

### Before any actual enrollment

1. A named project/privacy owner documents pilot size, jurisdiction, data flows and responsible contacts. Obtain review of the applicable child/guardian requirements (including India if applicable), approved verifiable consent and revocation, provider agreements/retention and child-safety incident procedures. No legal-compliance claim is made here.
2. Stand up a separate private project/domain, AI workspace/key, logging scope and database with access restricted to approved staff. Use TLS everywhere and a trusted ingress. Replace shared staging admission with authenticated allowlisted families and verified guardian consent. Each family must be able to inspect, export, withdraw and delete their information; rehearse the process and backup-deletion schedule.
3. Start with adult-only rehearsals, frozen builds, a small allowlist size approved by the owner and no payment collection. Review the entire dashboard and child lifecycle with adult test accounts, including limits, revocation, possession of devices and session expiry. Only then consider an approved supervised cohort and documented stop criteria.
4. Choose a feedback/incident channel controlled by the project owner (not yet configured). Give guardians that private contact, a response target, and an instruction not to send child photos or credentials in tickets. Support only needs approximate time, flow, status code and redacted details. During pilot onboarding explain photo processing by the AI provider, limitation of inferred content, opt-out, retention/deletion policy, monitoring limits, and that trial progress is not a grade. The privacy owner must publish and approve actual terms before use.

### Adult-only staging configuration

- Use Node 22 and `npm ci`. Set `PAGEPAL_PHASE7=1`, a new high-entropy `PAGEPAL_STAGE_SECRET`, `PAGEPAL_STAGE_TLS=1` and a strong `PAGEPAL_STAGE_ACCESS`. Wrap `npm start` behind an authenticated, isolated HTTPS ingress. Never give the same key/password to production and staging. Local automated tests bind only to loopback; HTTPS staging access was not exercised.
- Set `PAGEPAL_AI_PROVIDER=anthropic`, optional `ANTHROPIC_MODEL=claude-haiku-5-5`, and new **staging** Anthropic credentials in its secret store if approved. Use only public or authored material; provider and upload retention terms still require review. Set `PAGEPAL_STAGE_MONITOR=1` only with restricted retention/access policies. Confirm no raw content or personal details arrive in application logs or reverse-proxy logs.
- Runtime setting `PAGEPAL_STAGE_PAUSED=1` returns a friendly 503 on stage access; set it through the deployment control plane and roll all instances. In an emergency also restrict routes at the ingress and revoke access at the provider; existing offline/saved copies cannot be remotely erased. A production incident switch, real pilot roster, independent on-call contact and audit retention are still missing.
- If family tools are needed for synthetic rehearsal, use a **persistent private host** with existing family sandbox enabled and a separate `PAGEPAL_PARENT_DB` on a durable volume. Do not enable it on an ephemeral function filesystem or as proof of consent. Use a separate persistent quota/replay ledger before multiple replicas or real children, with calibrated, provider-enforced spending limits.
- First verify `/`, `/api/capabilities`, static assets, happy-path photo upload, a re-upload on uncertain scope, no planning on unrelated uploads, provider fault recovery, and known image-size limits. Inspect Chromium and Android physical gallery/camera/WebView, TLS, provider auth, logs, quotas and budget behavior in the actual environment. Only public and approved materials in qualification.

### Back up, recover and roll back

1. For an approved durable SQLite environment, pause writes as required by the migration; snapshot using SQLite's backup API (not `cp` of a live WAL database). Encrypt and restrict backups off-host. Document owner, key handling, retention, recovery objectives, and deletion/tombstone reconciliation; do not restore deleted families into a live account.
2. Restore to a separate empty instance/path. Verify `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, migration compatibility, consent/account deletion state, and aggregate counts. Rehearse read-only before switching; purge temporary copies afterward. `backup-drill.mjs` proves only a local synthetic WAL fixture snapshot and restore.
3. For rollback, pin the known-good application commit, take a protected pre-change DB snapshot, restore or roll forward migrations if incompatible, verify staged routes, then reopen only under approval. No new DB migration was introduced for Phase 7; stage meters and in-flight queues are memory-only.
4. For a serious issue: close ingress, pause stage, stop AI calls and payments, preserve only redacted incident metadata, inform the appointed privacy owner, review notification duties, verify withdrawal/deletion and fix before reopening. Do not investigate an incident with an actual child’s upload in an external tool.

### Phone Notes smoke check

After privately configuring an approved staging `ANTHROPIC_API_KEY`, run `node --env-file-if-exists=.env validation/phase7/check.mjs --live --notes-smoke` under Node 22. This sends four public/synthetic inputs through the staged vision path, with no planner or real personal Notes content. A matching category is a spot check, not an accuracy claim; inspect the goal/no-goal pair and evidence manually. Running this without the key exits 2 and makes no provider calls. The [offline control](notes-offline-results.json) exercised only safe fallback, not model classification.

### Named Vercel Preview branch

The `phase-7-staging` branch refuses to run outside Vercel Preview or before `PAGEPAL_PHASE7=1`, `PAGEPAL_STAGE_TLS=1`, `PAGEPAL_STAGE_SECRET` (32+ random characters), and `PAGEPAL_STAGE_ACCESS` (24+ different random characters) are configured. Keep Vercel Authentication enabled and scope all these variables, plus Anthropic configuration, to **Preview → Specific branch → phase-7-staging**. Redeploy the branch after adding them. If the app shows a second login after Vercel authentication, use username `pilot` and the chosen staging password. Do not promote this deployment to Production or share the password, secrets, bypass tokens, or any child content. Authenticated browser usability and live Claude decisions in this Preview remain to be verified.
