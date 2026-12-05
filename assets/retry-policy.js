/* VerityRetry — Explicit HTTP 429 Retry-After parsing, capped exponential backoff,
   provider-attempt accounting, and partial streamed output recovery.
   Addresses RELEASE_CHECKLIST priority #4 & #7 cleanly without modifying router.js yet. */
(function (global) {
  "use strict";

  var R = {};

  var MIN_RETRY_MS = 1000;
  var MAX_RETRY_MS = 120000;
  var DEFAULT_COOLDOWN_MS = 60000;

  /* Parse RFC 7231 Retry-After header (delta-seconds OR HTTP-date) into milliseconds */
  R.parseRetryAfterMs = function (headerValue, nowMs) {
    if (headerValue == null) return null;
    var raw = String(headerValue).trim();
    if (!raw) return null;
    var now = Number.isFinite(nowMs) ? nowMs : Date.now();

    // Case 1: delta-seconds (e.g. "12" or "45")
    if (/^\d+(?:\.\d+)?$/.test(raw)) {
      var secs = Number(raw);
      if (!Number.isFinite(secs) || secs < 0) return null;
      return Math.max(MIN_RETRY_MS, Math.min(Math.round(secs * 1000), MAX_RETRY_MS));
    }

    // Case 2: HTTP-date (e.g. "Sat, 05 Dec 2026 21:10:00 GMT")
    var targetMs = Date.parse(raw);
    if (Number.isFinite(targetMs)) {
      var delta = targetMs - now;
      if (delta <= 0) return MIN_RETRY_MS;
      return Math.max(MIN_RETRY_MS, Math.min(delta, MAX_RETRY_MS));
    }
    return null;
  };

  /* Compute wait delay combining Retry-After when present, else capped exponential backoff */
  R.computeDelayMs = function (opts) {
    var o = opts || {};
    var parsed = R.parseRetryAfterMs(o.retryAfter, o.nowMs);
    if (parsed !== null) return parsed;
    var attempt = Math.max(1, Math.floor(Number(o.attempt) || 1));
    var base = Math.max(500, Number(o.baseMs) || 1500);
    var cap = Math.max(base, Math.min(Number(o.maxMs) || 30000, MAX_RETRY_MS));
    var rawDelay = Math.min(cap, base * Math.pow(2, attempt - 1));
    var jitterFactor = typeof o.random === "function" ? o.random() : 0.5;
    var boundedJitter = Math.max(0, Math.min(1, Number(jitterFactor)));
    return Math.round(rawDelay * (0.85 + 0.3 * boundedJitter));
  };

  /* Classify an error / status code into an actionable recovery decision */
  R.classifyFailure = function (info) {
    var f = info || {};
    var status = Number(f.status) || 0;
    if (f.aborted || f.name === "AbortError") {
      return { retryable: false, cooldownMs: 0, reason: "aborted", keepPartial: true };
    }
    if (f.offline === true) {
      return { retryable: false, cooldownMs: 0, reason: "offline", keepPartial: true };
    }
    if (status === 429) {
      var wait = R.parseRetryAfterMs(f.retryAfter, f.nowMs) || DEFAULT_COOLDOWN_MS;
      return { retryable: true, cooldownMs: wait, reason: "rate_limited", keepPartial: true };
    }
    if (status === 408 || status === 500 || status === 502 || status === 503 || status === 504) {
      return { retryable: true, cooldownMs: 15000, reason: "transient_server", keepPartial: true };
    }
    if (status === 401 || status === 403) {
      return { retryable: false, cooldownMs: 0, reason: "auth_error", keepPartial: false };
    }
    if (status === 400 || status === 404 || status === 422) {
      return { retryable: false, cooldownMs: 0, reason: "client_error", keepPartial: false };
    }
    // Network drop / TypeError: Failed to fetch
    return { retryable: true, cooldownMs: 10000, reason: "network_error", keepPartial: true };
  };

  /* Track every attempt accurately across provider fallbacks + preserve partial output */
  R.createTracker = function (nowFn) {
    var clock = typeof nowFn === "function" ? nowFn : function () { return Date.now(); };
    var startedAt = clock();
    var attempts = [];
    var partialText = "";

    return {
      recordAttempt: function (entry) {
        var e = entry || {};
        attempts.push({
          provider: String(e.provider || "unknown"),
          status: Number(e.status) || 0,
          ok: !!e.ok,
          reason: String(e.reason || (e.ok ? "ok" : "failed")),
          retryAfterMs: e.retryAfterMs || 0,
          durationMs: Math.max(0, Number(e.durationMs) || 0),
          ts: clock()
        });
      },
      appendPartial: function (chunk) {
        if (typeof chunk === "string" && chunk) partialText += chunk;
      },
      getPartial: function () {
        return partialText;
      },
      buildInterruptedMessage: function (reason) {
        return {
          content: partialText,
          interrupted: true,
          partial: partialText.length > 0,
          reason: String(reason || "interrupted"),
          attempts: attempts.length,
          elapsedMs: Math.max(0, clock() - startedAt)
        };
      },
      summary: function () {
        return {
          totalAttempts: attempts.length,
          succeeded: attempts.some(function (a) { return a.ok; }),
          elapsedMs: Math.max(0, clock() - startedAt),
          attempts: attempts.slice()
        };
      }
    };
  };

  /* Abort-aware sleep helper */
  R.sleep = function (ms, signal) {
    return new Promise(function (resolve, reject) {
      if (signal && signal.aborted) {
        var err = new Error("Aborted");
        err.name = "AbortError";
        reject(err);
        return;
      }
      var timer = setTimeout(function () {
        if (signal) signal.removeEventListener("abort", onAbort);
        resolve();
      }, Math.max(0, Number(ms) || 0));
      function onAbort() {
        clearTimeout(timer);
        var err = new Error("Aborted");
        err.name = "AbortError";
        reject(err);
      }
      if (signal) signal.addEventListener("abort", onAbort, { once: true });
    });
  };

  global.VerityRetry = R;
  if (typeof module !== "undefined" && module.exports) module.exports = R;
})(typeof window !== "undefined" ? window : globalThis);
