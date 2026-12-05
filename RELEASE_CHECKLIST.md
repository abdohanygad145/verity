# Verity — release review

This branch improves the existing static application without changing its architecture or publishing to main. It is not a claim that the application is production-ready.

## Highest impact priorities (in order)

1. **Reliable first answer.** The configured Worker was missing from the HTML connect-src allowlist. Added the exact origin, corrected the guest placeholder, validated server response bodies and wired AbortSignal. Verify actual CORS and guest quotas on the deployed Worker.
2. **Never lose a student's work.** Flush chat saves before page exit, report local storage failures, preserve selected response metadata, and retry as a new turn without deleting later messages. Next: migrate chat bodies and image blobs to IndexedDB; implement export/import excluding credentials.
3. **Honest medical evidence.** Distinguish lecture content from conflicting clinical evidence; treat retrieved text as reference data, not commands. Next: stable page/source IDs, excerpts and per-claim citation checking against retrieved documents; test Arabic/English medical queries against verified answers.
4. **Recoverable requests.** Show errors for failed deep answers, interrupted requests, and empty results. Next: explicit retry after 429 using Retry-After, accurate accounting for every attempt, partial output and offline recovery.
5. **Attachment integrity.** Disable sending while files are processing; preserve the full-text marker. Next: await IndexedDB hydration before requests, disclose page and image coverage, retain images with explicit consent, support mixed scanned/text PDFs and prevent oversized context.
6. **Mobile-first reading.** Refine typography, two-column starter cards, accessible contrast, touch targets, focus visibility and overflow for tables/code. Verify on actual 360/390/430px devices with the keyboard open and RTL text.
7. **Truthful progress.** Replace the thought claim with processing steps and avoid displaying generated plans as hidden model reasoning. Current deep mode is two passes, not three independent verification passes. Next: count actual requests (including provider fallbacks).
8. **Private account data.** Worker source was not confirmed in this repository. Implement server-side verified sign-in, short-lived sessions, strict user scoping in every D1 query, credential storage using Worker secrets, data deletion and retention settings. Never store shared keys in public client code.
9. **Study loop.** Add editable flashcards with spaced repetition and a persistent quiz history (not just formatted chat); link each question to a page, mark unknown evidence, export Anki-compatible TSV.
10. **Controlled rollout.** Add a preview deployment and a versioned smoke suite; verify Telegram link authorization and browser rendering destination restrictions before enabling them. Keep integrations disabled until their capabilities are proven.

## Manual verification before merging

- Open desktop and mobile in both languages and both themes; confirm keyboard, scroll and tab navigation.
- With no key, send a guest question; verify the network request, CORS, nonempty response and correct error for quota exhaustion.
- Stop a pending guest request and a streaming personal-key request; reload and confirm interrupted state.
- Attempt sending while a large PDF is processing; verify no pending file is transmitted.
- Retry an older failed answer; ensure later messages and the current composer draft are not removed.
- Reload immediately after sending; confirm user turn and incomplete status survive.
- Simulate storage quota failure; confirm warning. Verify retained full-text references.
- Test medical lecture contradictions and citations; never equate a source link with verified medical accuracy.
- Verify actual Worker behavior and test with owner-provided credentials, not secrets committed in Git.

## Limitations

Browser/device tests and live authenticated model requests were not run in the editing environment. No production merge or deployment was performed. Server-side authentication, D1, Telegram, and Browser Rendering are not implemented by this frontend-only change. Existing localStorage API keys are not encrypted; use limited-scope personal credentials and do not upload identifiable patient information. Image persistence and full storage migration remain open.
