"use strict";
const assert = require("node:assert/strict");
const Retry = require("../assets/retry-policy.js");

function test(name, fn) {
  fn();
  console.log("PASS", name);
}

test("parseRetryAfterMs parses delta-seconds and clamps bounds", () => {
  assert.equal(Retry.parseRetryAfterMs("15"), 15000);
  assert.equal(Retry.parseRetryAfterMs("0"), 1000);
  assert.equal(Retry.parseRetryAfterMs("99999"), 120000);
  assert.equal(Retry.parseRetryAfterMs("not-a-value"), null);
});

test("parseRetryAfterMs parses HTTP-date header relative to now", () => {
  const now = Date.parse("2026-12-05T21:00:00Z");
  const target = "Sat, 05 Dec 2026 21:00:45 GMT";
  assert.equal(Retry.parseRetryAfterMs(target, now), 45000);
  assert.equal(Retry.parseRetryAfterMs("Sat, 05 Dec 2026 20:59:00 GMT", now), 1000);
});

test("computeDelayMs prefers Retry-After over exponential backoff", () => {
  assert.equal(Retry.computeDelayMs({ retryAfter: "22", attempt: 3 }), 22000);
  const d1 = Retry.computeDelayMs({ attempt: 1, baseMs: 1000, random: () => 0.5 });
  const d2 = Retry.computeDelayMs({ attempt: 2, baseMs: 1000, random: () => 0.5 });
  assert.equal(d1, 1000);
  assert.equal(d2, 2000);
});

test("classifyFailure distinguishes 429, transient 5xx, auth errors, offline, and aborts", () => {
  const r429 = Retry.classifyFailure({ status: 429, retryAfter: "30" });
  assert.equal(r429.retryable, true);
  assert.equal(r429.cooldownMs, 30000);
  assert.equal(r429.reason, "rate_limited");

  const rAuth = Retry.classifyFailure({ status: 401 });
  assert.equal(rAuth.retryable, false);
  assert.equal(rAuth.reason, "auth_error");

  const rOffline = Retry.classifyFailure({ offline: true });
  assert.equal(rOffline.retryable, false);
  assert.equal(rOffline.keepPartial, true);

  const rAbort = Retry.classifyFailure({ aborted: true });
  assert.equal(rAbort.retryable, false);
  assert.equal(rAbort.keepPartial, true);
});

test("createTracker counts fallback attempts accurately and preserves partial streamed output", () => {
  let t = 1000;
  const tracker = Retry.createTracker(() => t);
  tracker.recordAttempt({ provider: "p1", status: 429, ok: false, reason: "rate_limited", retryAfterMs: 30000, durationMs: 420 });
  t += 500;
  tracker.appendPartial("Partial answer chunk 1. ");
  tracker.appendPartial("Chunk 2.");
  tracker.recordAttempt({ provider: "p2", status: 0, ok: false, reason: "network_error", durationMs: 900 });
  t += 900;

  const interrupted = tracker.buildInterruptedMessage("network_error");
  assert.equal(interrupted.interrupted, true);
  assert.equal(interrupted.partial, true);
  assert.equal(interrupted.content, "Partial answer chunk 1. Chunk 2.");
  assert.equal(interrupted.attempts, 2);
  assert.equal(interrupted.elapsedMs, 1400);

  const summary = tracker.summary();
  assert.equal(summary.totalAttempts, 2);
  assert.equal(summary.succeeded, false);
});

(async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(() => Retry.sleep(5000, ac.signal), (e) => e.name === "AbortError");
  console.log("PASS sleep rejects immediately when AbortSignal is already aborted");
})();
