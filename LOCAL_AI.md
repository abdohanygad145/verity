# Local AI and additional free capacity

Status: staging source only; not deployed. No real provider requests, model downloads, GPU test, dependency install or production billing verification were performed in this coding session.

## SambaNova
Official free tier requires no linked payment method. Three production model IDs are enabled as candidates (not preview): DeepSeek-V3.1, Meta-Llama-3.3-70B-Instruct, gpt-oss-120b. Published free cap: 20 requests/day and 200,000 tokens/day per model; actual account limits may differ. Up to 60 additional model calls/day in theory. Verify account terms, model availability, privacy conditions and free status, then put SAMBANOVA_API_KEY in Worker secrets, append sambanova to FREE_PROVIDERS and confirm FREE_PLAN_CONFIRMED. Do not publish keys. See https://docs.sambanova.ai/docs/en/models/rate-limits. Groq and SambaNova use separate model scopes; OpenRouter and Cloudflare remain pooled. The existing global daily cap of 1000 applies until the owner verifies sufficient capacity and raises the deployment ceiling. Provider caps are not user-facing guaranteed messages.

## Local AI beta
GitHub stores source, not running GPU servers. Models are downloaded by the user's browser from the WebLLM model catalog/Hugging Face after consent. The pinned WebLLM package is bundled by backend/stage-assets.mjs using esbuild; install dependencies and inspect lockfile/audit before staging. No model weights committed to the repository.
- Qwen3-1.7B-q4f16_1-MLC: lightweight fallback.
- Qwen3-4B-q4f16_1-MLC: default balanced candidate.
- Qwen3-8B-q4f16_1-MLC: higher memory demand.
The local chat is a separate page, opened from the + menu; no automatic cloud-to-local transfer of messages. It has no server inference quota, but requires a compatible WebGPU device, sufficient RAM/GPU memory and storage, and initial multi-GB download. Browser cache may be evicted. Mobile compatibility and performance are not guaranteed. Each response is capped at 512 generated tokens with a short context (2048 tokens). New conversations and unload discard local history; the cached model is separate from conversation data. Local prompts are processed in the worker and not sent to the cloud by the app. This is educational text chat, not the cloud pipeline: no trusted clinical review, file processing, retrieval, image generation, or interactive exam widgets. It is not a substitute for medical sources. Do not silently fall back to local for a clinical case.
Enable LOCAL_AI_ENABLED=true only after successful staging build and browser tests; login still required for the page. Test Chrome/Edge and Safari on supported devices, cancellation, model load failure, memory exhaustion, quota-exhausted cloud usage and the narrowly scoped CSP. Verify exact model IDs and download origins against the pinned catalog. No guarantee of offline reload or unrestricted use.
Sources: https://github.com/mlc-ai/web-llm, https://github.com/mlc-ai/web-llm/examples/qwen3/src/qwen3_example.ts (see repository tree), https://huggingface.co/mlc-ai/Qwen3-4B-q4f16_1-MLC.

## Checks
9 syntax checks (module syntax stripped for isolated V8), 14 deterministic policy/wiring checks passed. No actual WebGPU or upstream API integration tests. Do not merge/deploy production until staging checks pass.
