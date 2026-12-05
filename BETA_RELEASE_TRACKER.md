# Beta release tracker — quality, offline and media checkpoint
All edits are on draft PR #2 (improve/public-security). Production GitHub Pages and existing Worker are unchanged. No access to Cloudflare/Firebase dashboard, real keys, billing or deployed staging from this session. No paid services enabled.

| Track | Delivered in source | Mandatory remaining acceptance |
|---|---|---|
| Hosting and keys | Existing authenticated Worker architecture and owner key-presence audit, launch template, free-only provider gates | Owner-authenticated staging deployment; reuse existing keys; verify billing, provider quotas, login, D1 migrations, support mail |
| 500-case testing | 500 synthetic routing fixtures across 50 study topics; 500 separate evaluation prompts with unfilled reviewer/reference fields; scoring rubric | Human-reviewed medical references and real model runs, including clinical vignettes, Arabic and English and image/file cases; no accuracy claim from routing tests |
| Speed | Per-model aggregate transport success, latency, cooldown; correct normal SambaNova preference; local first where safe | Real latency and capacity tests; check shared free neuron/token budgets and D1 writes |
| Evidence | Relevance ranking, medical trusted-source filter, exact quote validation, numeric value matching; cloud fallback | Real retrieval and semantic entailment benchmark. Literal quote checks do not prove correctness, signs, units, numerical interpretation or clinical relevance |
| Offline | Public offline study page, text import and search, cache-only model candidate for sourced replies, explicit consent for missing artifacts | Browser/GPU load, cached model availability, offline reload, install and storage eviction tests. No auth or private chat cache. Files are temporary, no fresh search offline |
| PWA | Existing manifest plus offline service worker and install instructions | Real iPhone/Android/desktop install tests; verify update/cache behavior and icons |
| Memory | Opt-in durable preferences protected against explicit negatives and ambiguity; local generation receives allowlisted style preferences | Test encrypted vault and memory retrieval across sessions; no training or cross-user learning |
| Local images | Existing isolated WebSD external link; Microsoft SD-Turbo WebGPU research candidate documented | Full engine integration remains incomplete. Review exact upstream release, model weights license, moderation, memory and browser compatibility before activation. Do not embed unreviewed third-party scripts into authenticated origin. Sources: https://github.com/microsoft/onnxruntime-inference-examples/tree/main/js/sd-turbo and https://github.com/mlc-ai/web-stable-diffusion |
| Video studio | Local canvas scene editor, motion templates, audio narration from user files, video/SRT/JSON export and background-tab stop | Verify actual recordings, audio synchronization, browser codecs and output files; not text-to-video AI |
| Security and load | Owner-only model health, existing account/operation budgets, read-only CI workflow without inference/deploy | Run dependency audit, full test suite and dry run, authorized staging security/parallel request tests; no live penetration or load test in this session |

## Verified in isolated JavaScript environment
- 500/500 synthetic routing fixtures passed.
- 11 additional deterministic checks passed (numeric grounding including Arabic digits, source relevance, cooldown, preference handling, offline retrieval and file bounds).
- 47 existing clinical/exam/visual simulated regression checks passed (10/21/16).
- 7 source syntax checks in the quality subset, plus individual syntax checks on edited JS files. No complete npm dependency install or real browser execution.
- Container cannot resolve GitHub hostname, so full local checkout and real Node build could not be performed. A read-only GitHub Actions workflow was added; query for PR workflow runs at commit 43c5f4856ac658a2e088c5c771bfe4a3d7b1505b returned none. CI is not verified passed.
- No live provider, Firebase, email, or D1 calls. No actual 500 answer benchmark results. No external model weights downloaded or uploaded.

## Release order
1. On owner's authenticated machine, checkout this branch; confirm existing credentials without printing values. Follow LAUNCH.md / RELEASE_HANDOFF.md. Use fresh staging D1; schema now includes provider_health.
2. Run npm install, npm audit, npm test, existing three smoke scripts, node stage-assets.mjs and wrangler dry-run. Inspect and fix failures, lock dependencies. The CI workflow tests without paid or free inference calls; confirm whether it actually runs in Actions.
3. Deploy staging only with reviewed free plans and confirmed account. Run release-smoke.mjs; verify real Google/email sign-in and role separation, rate limits, support mail, each model API and local browser GPU tests.
4. Generate evaluation-500.json with node evaluation-prompts.mjs; review gold answers and sources with qualified reviewers. For clinical high-risk questions add reviewed case-specific fixtures. Score actual model answers under budget in batches. Do not treat transport success as accuracy or promote models from synthetic results alone.
5. Run bounded staging load tests (10–20 consenting beta users first), verify no cost, monitor failures and safety. Leave image engine integration disabled until license and moderation tests pass.
6. Private beta after required gates pass; public beta only after reliability, privacy, device and safety review. Do not merge or deploy over production merely to claim completion. Use verified branded workers.dev origin and rollback plan.
