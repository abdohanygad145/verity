# Verity security and deployment status

## Scope
This branch hardens the static app and includes a **new, undeployed** staging Cloudflare Worker. It does not alter Cloudflare account settings or the existing public guest Worker. No app is immune to compromise. This is not a penetration-test report or a security certification.

## Browser changes
- Personal API keys are session-only by default. Existing plaintext settings are migrated to memory and removed from persistent settings; users must explicitly encrypt/save keys to keep them after reload. The optional vault uses Web Crypto AES-256-GCM, a random 96-bit IV and 128-bit salt, and PBKDF2-HMAC-SHA-256 with 600,000 iterations. Choose a unique long passphrase. Lost passphrases cannot be recovered. This does not protect against an active compromise of an unlocked browser, malicious extensions, or a compromised site update. Previously saved keys should be rotated if exposure is suspected.
- On the new authenticated host, the user must choose an optional encrypted local workspace or a memory-only temporary session. The workspace uses password-derived AES-256-GCM, random IVs, account-bound authenticated data and a revision check against concurrent tab overwrites. Extracted file text is included in the encrypted snapshot; original files/images are not retained. Do not use a temporary session if you expect history to survive refresh. Older GitHub Pages history remains unencrypted and is not automatically migrated or erased. The cloud copy is separate and requires explicit save/restore. Do not upload identifiable patient data.
- Safe link parsing, constrained document processing, no arbitrary URL browsing or Telegram linking until separately audited, and no caching of private API responses by the service worker.
- GitHub Pages cannot enforce the Worker response-header policy. Full security headers require the new Worker or a host with equivalent header control.

## Staging Worker
- Google OIDC authorization-code flow, PKCE S256, nonce, one-time state, signed identity verification. Scopes: openid and email only; no Gmail/Drive access.
- Random session tokens stored as hashes, Secure/HttpOnly/SameSite=Lax cookies, session expiry, same-origin mutation validation, no cross-origin access to the new API.
- D1 queries use bound parameters and user-scoped access. Workspaces are AES-256-GCM encrypted at the application layer with fresh IVs and authenticated user/revision/key-version context. This is server-side encryption, **not end-to-end encryption**: the server decrypts authorized data.
- Gemini, Groq, OpenRouter and Workers AI are explicitly enabled only after the operator verifies free-only billing. Secrets stay server-side; there is no automatic paid fallback. The public host requires a verified account, and each study operation uses a short-lived, user-bound ticket with a bounded number of internal stages. Each model stage requires a valid ticket. A server-wide concurrent-model lease and provider rate budgets bound load. User-selected categories are usage tiers, not a semantic security boundary. File counts apply to declared submitted attachments; local file parsing and pasted text cannot be authoritatively counted as uploads. The gateway still enforces actual payload and inference limits.
- Account deletion removes cloud data and sessions; local browser data is separate. Backup/restore includes revision conflict checks.

## Deploy in a separate staging environment

See [LAUNCH.md](LAUNCH.md) for the exact zero-budget launch configuration and additional release gates.
1. Create a separate D1 database and configure `backend/wrangler.example.toml` as an ignored local `wrangler.toml` with the actual staging origin, database ID, Google client ID and supported Gemini model IDs. Do not point this at the existing production database or overwrite the existing Worker.
2. In Google Cloud, create a web OAuth client, register the exact HTTPS callback `<APP_ORIGIN>/auth/callback`, configure consent and test accounts. Do not share client secrets in a chat or commit them.
3. In `backend/`, install dependencies with a verified lockfile, run dependency/advisory checks, apply `schema.sql` to the staging D1 database, run `node stage-assets.mjs`, and configure Cloudflare secrets using Wrangler or the dashboard: `GOOGLE_CLIENT_SECRET`, `GEMINI_API_KEY`, optionally `GEMINI_API_KEY_BACKUP` and `SERPER_API_KEY`, `DATA_KEY_V1` (base64-encoded cryptographically random 32-byte key), and `QUOTA_SECRET` (at least 32 random bytes encoded as text). Keep a protected recovery copy of the encryption key; loss prevents decrypting saved data. Never use example values.
4. Run tests and deploy only to the staging origin. Test real Google sign-in, separate accounts, login replay rejection, expiry/logout/deletion, cross-origin writes, D1 quota concurrency, wrong workspace revision, encrypted data and key rotation. Verify response headers on the actual deployed host, model quotas and provider costs, mobile experience, and browser vault migration. Configure WAF/rate limits/alerts and abuse monitoring at the Cloudflare account level before public rollout.
5. Only after review, choose the production hostname and migrate through a controlled release with rollback. Never expose provider keys or database credentials to public code. Keep the existing site available until the replacement is verified.

## Remaining release gates
- Real OAuth/Cloudflare/D1 integration tests, multi-user isolation and concurrency tests, WAF and account-level configuration, dependency scanning, independent security review, live browser smoke tests, and medical accuracy benchmarks.
- Browser encrypted-vault integration tests on actual devices, legacy data migration, durable full-file sync and full OCR, validated adaptive study recommendations, and account-level telemetry beyond minimal feedback categories. Local encryption is not a defense against a malicious browser extension, compromised origin, or an unlocked tab.
- No claim of HIPAA/GDPR compliance or clinical suitability. The education product should not handle patient records.
