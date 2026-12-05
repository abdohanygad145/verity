# Verity — zero-budget beta launch

**Status: staging code, not a deployed service.** The current GitHub Pages site and production Worker have not been changed. The launch ceilings are not promises of free inference capacity.

## Launch policy

| Category | 5 hours | 7 days | Maximum model stages per operation |
|---|---:|---:|---:|
| Chat | 150 | 1500 | 1 |
| Deep think | 50 | 300 | 3 |
| Clinical | 50 | 300 | 3 |
| Exam | 20 | 100 | 2 |
| Declared submitted files | 20 | 100 | — |

Each category's window starts at its first admitted operation. A 7-day exhausted quota is not reset by the 5-hour window. An admitted operation is charged once; model stages and retries consume separate infrastructure budgets. Failed or cancelled admitted operations are not refunded automatically. Attachment counts are declarations from the browser; this is not a secure count of all local file reads or pasted text.

Initial infrastructure ceilings: 150 total upstream inference attempts per UTC day and 6 simultaneous model requests, one in-flight model per account; per-provider minute and daily caps also apply. This is deliberately conservative and does not guarantee 150 chat messages for every visitor. Increase only after observing verified free quotas and actual load. If all capacity runs out, the app shows a retry time. Provider recovery times may be estimates.

## Free services — setup on the owner's machine

1. Open [Cloudflare Dashboard](https://dash.cloudflare.com/). Confirm Workers **Free**, D1 Free and that no paid Workers plan, automatic upgrade or paid AI Gateway service is enabled. Create a separate staging Worker and a new D1 database. Never overwrite the current live Worker or database.
2. In [Firebase Console](https://console.firebase.google.com/), create a Spark project without linking a billing account. Enable Authentication: Email/Password and Google. Set a strong password policy, authorized staging domain, verification emails and password reset. Create a Google web OAuth client and register the exact staging callback URL `https://<staging-host>/auth/callback`. Verify the OAuth and Firebase projects are configured for the same identity provider. Test with approved test users first.
3. On a machine with Node 22 or newer, check out `improve/public-security`. In `backend/`, run `npm install` to resolve dependencies and generate the lockfile, inspect it, run `npm audit`, and run `npm test`. Run `node stage-assets.mjs` to prepare public files.
4. Copy `wrangler.example.toml` to ignored `wrangler.toml`. Fill the exact staging origin, D1 database ID, Firebase project ID and public web API key, Google client ID and verified Gemini model IDs. Use the provider dashboards to confirm model eligibility and account limits. Keep `FREE_PLAN_CONFIRMED = "false"` until all enabled services are verified free. Select only verified providers in `FREE_PROVIDERS`; the default is empty. This flag is an operator attestation, not a remote billing-plan verification.
5. Authenticate Wrangler interactively (`npx wrangler login`); run `npx wrangler whoami` and verify the correct account. Apply schema only to the new staging database using `npx wrangler d1 execute verity-staging --remote --file=schema.sql --config wrangler.toml`. Verify the database name and ID before executing.
6. Set secrets using `npx wrangler secret put NAME --config wrangler.toml` through the local prompt, not GitHub or chat: GOOGLE_CLIENT_SECRET, DATA_KEY_V1 (base64 of 32 random bytes), QUOTA_SECRET (at least 32 random bytes encoded as text), and the provider keys you actually use (GEMINI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, CF_AI_API_TOKEN, optionally SERPER_API_KEY). For Workers AI use a token scoped to the correct account and Workers AI inference only; set CF_AI_ACCOUNT_ID in local config. Do not paste account-wide admin tokens. Keep encryption-key recovery material securely offline.
7. Run `npx wrangler deploy --dry-run --config wrangler.toml` and inspect the output. Only after confirming the plan and account, set FREE_PLAN_CONFIRMED true, enable verified free models, and deploy the isolated staging Worker using Wrangler. Do not enable paid billing. OpenRouter must use an explicit :free model with a zero price constraint; account-specific free limits may differ. Cloudflare Workers AI candidates are Gemma 4 26B and GLM-4.7 Flash, with additional allowlisted candidates subject to account eligibility and actual testing. The Gemini/Groq/OpenRouter/Workers AI integration is not a guarantee of model quality or free capacity.
8. Configure available Cloudflare security features and monitoring. If using a Cloudflare-managed zone, use available free WAF rules, rate limits and bot protections; workers.dev has different controls. Do not buy a domain or plan. Configure Firebase anti-abuse controls appropriate to its free tier. Enable GitHub account MFA and branch review protection where available. Avoid logging patient information, API secrets, tokens or prompts.
9. Complete the staging acceptance tests before publishing: email verification/reset; Google sign-in; two independent accounts; stale tabs; session logout; direct API access without a ticket; ticket replay and expiration; quota resets; account-scoped cloud data; correct and wrong passphrase; ciphertext only on disk; concurrent-tab save conflicts; real provider failures and quotas; 1, 5, 10 and 25 concurrent synthetic clients in staging within free allowances; mobile/desktop browser tests. Do not load test the old production site.

## Security and release caveats

- Newly hosted browser workspaces choose encrypted local persistence or a memory-only session. Closing/reloading a temporary session loses unsaved work. Existing legacy Pages data is not migrated automatically. Extracted text can be encrypted, but original binary files are not stored. Cloud backup is explicit and server-side encrypted, not E2EE.
- Provider quota/attempt counters are intentionally conservative. A failed admitted operation can consume quota. The provider platform itself must enforce free billing, not merely this app.
- Authenticated account scope is checked on requests; encryption does not protect an unlocked tab from same-origin code execution or malware. No guarantee against attacks.
- Local SQL tests are not live D1 concurrency or a live penetration test. The present branch is a draft pending the staging gates above. Do not merge or replace production solely because unit tests pass.
