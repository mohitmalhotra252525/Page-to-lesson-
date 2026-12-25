# Phase 6 follow-up — Claude Haiku 5.5

**Live status: BLOCKED pending a fresh credential supplied privately.** The key pasted in chat was not used, copied into a file, or included in a tool call. Revoke it in the Anthropic Console and create a replacement. Do not paste the replacement into chat or put it in frontend code, an APK, Git, a screenshot, or a public preview.

## What changed and what passed

- Added an opt-in native Claude Messages transport (`src/anthropic.js`) for the existing vision and teaching adapters. The adapter uses the fixed Anthropic HTTPS origin, does not follow redirects, and maintains the existing timeout and response-validation boundaries. OpenAI-compatible mode remains the default and was not replaced.
- The configured native model default is `claude-haiku-5-5` [3](https://platform.claude.com/docs/en/models/haiku-5-5/migration-guide). The previous OpenAI-compatible request sends `response_format: {type:'json_object'}`, which the Anthropic compatibility layer documents as rejected; the native Messages transport avoids that incompatibility [1](https://platform.claude.com/docs/en/api/openai-sdk).
- **66/66 Node tests passed**, including mocked native requests, image blocks, planner schema validation, and rejection of malformed or incomplete output. Four targeted Chromium regression scenarios passed (upload, correction and mocked planner handoff). The non-cloud three-case OCR smoke was also run; it is not a Claude result. The opt-in Claude live invocation exited **2**, with no outbound provider calls, because no private credential was configured.

## Run the live corpus from a private shell

Run in the project directory from a Bash terminal you control. This input is hidden; the value of the new key is never part of the command text. The runner sends the public/synthetic Phase 6 corpus to Anthropic and may incur charges. It does not use a sandbox family database or read the user's uploads directory.

```bash
read -rsp 'New Anthropic API key: ' ANTHROPIC_API_KEY; printf '\n'
export ANTHROPIC_API_KEY
export PAGEPAL_AI_PROVIDER=anthropic PAGEPAL_TEACHING_PROVIDER=anthropic
export ANTHROPIC_MODEL=claude-haiku-5-5
# Start with three selected uploads: textbook excerpt, printed equations, Hindi.
node validation/phase6/upload-audit.mjs --live --smoke
# Then the complete 17-request corpus, including handwriting, visuals, and degraded photos.
node validation/phase6/upload-audit.mjs --live
unset ANTHROPIC_API_KEY
```

On a suitable host, use its private server-side secret settings instead of the terminal prompt. If the Anthropic key requires a workspace selection header, configure `ANTHROPIC_WORKSPACE_ID` server-side too. Optional env configuration is described in `.env.example`; never commit a populated `.env`. No credential is required for running tests or local OCR.

### What a completed run would and would not establish

The live runner stores separate files under `validation/phase6/evidence/`: `holdout-live-smoke.json` or `holdout-live-results.json`. It captures upload/clarification outputs, original OCR anchor checks, HTTP status and latency, plans that pass the server contract, and authentication/rate-limit failures without printing provider headers or error bodies. It does not overwrite the original Phase 6 OCR evidence. A valid plan still needs a human review for factual accuracy, unsupported inference, meaningful interactive choices and age-appropriate feedback. Browser playback of the live plans, physical Android testing, and real-child consent and outcome validation remain separate tasks. Nothing in this follow-up changes the existing no-real-child-pilot decision.
