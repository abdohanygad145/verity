/* ============================================================
   providers.js — سجل المزوّدين (الخلفية بس، مش ظاهرة في الواجهة)
   ------------------------------------------------------------
   كل مزوّد = كائن واحد فيه:
     name, baseUrl, keyField, keyPrefix, models[], supportsVision,
     rateLimits, priority, kind
   إضافة مزوّد = كائن واحد هنا. مسح مزوّد = تمسح الكائن.
   مفيش أي اسم مزوّد بيظهر في الواجهة — الأسماء دي للكود والـREADME بس.

   الواجهة الموحّدة اللي router.js بينده عليها:
     provider.stream({ apiKey, model, messages, system, temperature,
                       maxTokens, signal, onDelta })
     provider.resolveModel(tier, apiKey)   // ممكن يكون async (OpenRouter)
   messages = [{ role: "user" | "assistant", content: "…", images: [dataUrl] }]
   ============================================================ */
(function (global) {
  "use strict";

  function ProviderError(code, detail, status) {
    var err = new Error(detail || code);
    err.name = "ProviderError";
    err.code = code;   // auth | rate | quota | model | network | blocked | vision | unknown
    err.detail = detail || "";
    err.status = status || 0;
    return err;
  }

  /* ---------- قراءة ستريم SSE ---------- */
  function readSSE(response, onEvent) {
    var reader = response.body.getReader();
    var decoder = new TextDecoder("utf-8");
    var buffer = "";

    function handleFrame(raw) {
      var lines = raw.split(/\r?\n/);
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        if (!line || line.charAt(0) === ":") continue;
        if (line.indexOf("data:") !== 0) continue;
        var payload = line.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        var obj;
        try { obj = JSON.parse(payload); } catch (e) { continue; }
        onEvent(obj);
      }
    }

    function flush(final) {
      var idx;
      while ((idx = buffer.search(/\r?\n\r?\n/)) !== -1) {
        var raw = buffer.slice(0, idx);
        buffer = buffer.slice(idx + (buffer[idx] === "\r" ? 4 : 2));
        handleFrame(raw);
      }
      if (final && buffer.trim()) { handleFrame(buffer); buffer = ""; }
    }

    function pump() {
      return reader.read().then(function (chunk) {
        if (chunk.done) { flush(true); return; }
        buffer += decoder.decode(chunk.value, { stream: true });
        flush(false);
        return pump();
      });
    }
    return pump();
  }

  function httpError(status, bodyText, retryAfter) {
    var detail = "";
    try {
      var parsed = JSON.parse(bodyText);
      detail =
        (parsed.error && (parsed.error.message || parsed.error.status)) ||
        parsed.message || parsed.detail || "";
    } catch (e) {
      detail = (bodyText || "").slice(0, 400);
    }
    var code = "unknown";
    if (status === 401 || status === 403) code = "auth";
    else if (status === 402) code = "quota";
    else if (status === 429) code = "rate";
    else if (status === 404) code = "model";
    else if (status === 400 && /api key|api_key|credential|unauthor|invalid key/i.test(detail)) code = "auth";
    else if (status === 400 && /image|vision|multimodal|unsupported/i.test(detail)) code = "vision";
    var err = ProviderError(code, detail, status);
    var ra = parseInt(retryAfter || "", 10);
    if (!isNaN(ra) && ra > 0) err.retryAfter = ra;
    return err;
  }

  function networkError(e) {
    if (e && e.name === "AbortError") {
      var abort = ProviderError("aborted", "aborted");
      abort.aborted = true;
      return abort;
    }
    return ProviderError("network", (e && e.message) || "network error");
  }

  function clean(messages) {
    return (messages || []).filter(function (m) {
      return m && (m.role === "user" || m.role === "assistant") && (m.content || (m.images && m.images.length));
    });
  }

  function splitDataUrl(url) {
    var m = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(String(url || ""));
    if (!m) return { mime: "image/jpeg", b64: "" };
    return { mime: m[1] || "image/jpeg", b64: m[3] || "" };
  }

  // كلاودفلير محتاجة account id جوه المسار: بناخده من المفتاح نفسه "ACCOUNT:TOKEN"
  function endpointFor(p, apiKey) {
    if (p.id !== "cloudflare") return p.baseUrl;
    var account = String(apiKey || "").split(":")[0] || "";
    return "https://api.cloudflare.com/client/v4/accounts/" + encodeURIComponent(account) + "/ai/v1";
  }

  function tokenFor(p, apiKey) {
    var key = String(apiKey || "");
    if (p.id !== "cloudflare") return key;
    return key.split(":").slice(1).join(":");
  }

  /* ---------- محوّل OpenAI-compatible ---------- */
  function openAIStream(p, opts) {
    var messages = [];
    if (opts.system) messages.push({ role: "system", content: opts.system });

    clean(opts.messages).forEach(function (m) {
      if (m.images && m.images.length) {
        var parts = [{ type: "text", text: m.content || " " }];
        m.images.forEach(function (url) {
          parts.push({ type: "image_url", image_url: { url: url } });
        });
        messages.push({ role: m.role, content: parts });
      } else {
        messages.push({ role: m.role, content: m.content });
      }
    });

    var body = {
      model: opts.model || p.models.balanced || p.models.fast,
      messages: messages,
      stream: true,
      temperature: typeof opts.temperature === "number" ? opts.temperature : 0.7,
      max_tokens: opts.maxTokens || 4096
    };

    return fetch(endpointFor(p, opts.apiKey) + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
        Authorization: "Bearer " + tokenFor(p, opts.apiKey)
      },
      body: JSON.stringify(body),
      signal: opts.signal
    })
      .then(function (res) {
        if (!res.ok) return res.text().then(function (t) { throw httpError(res.status, t, res.headers.get("retry-after")); });
        var ctype = (res.headers.get("content-type") || "").toLowerCase();
        if (ctype.indexOf("application/json") !== -1 && !res.body) {
          return res.text().then(function (t) {
            var txt = pickText(JSON.parse(t));
            if (txt) opts.onDelta(txt);
          });
        }
        return readSSE(res, function (obj) {
          if (obj && obj.error) throw httpError(obj.error.code || 400, JSON.stringify(obj));
          var txt = pickText(obj);
          if (txt) opts.onDelta(txt);
        });
      })
      .catch(function (e) {
        throw e && e.code ? e : networkError(e);
      });
  }

  function pickText(obj) {
    if (!obj || !obj.choices || !obj.choices.length) return "";
    var c = obj.choices[0];
    if (c.delta && typeof c.delta.content === "string") return c.delta.content;
    if (c.message && typeof c.message.content === "string") return c.message.content;
    return "";
  }

  /* ---------- محوّل Gemini ---------- */
  function geminiStream(p, opts) {
    var contents = clean(opts.messages).map(function (m) {
      var parts = [];
      if (m.content) parts.push({ text: m.content });
      (m.images || []).forEach(function (url) {
        var d = splitDataUrl(url);
        parts.push({ inlineData: { mimeType: d.mime, data: d.b64 } });
      });
      return { role: m.role === "assistant" ? "model" : "user", parts: parts.length ? parts : [{ text: " " }] };
    });

    var body = {
      contents: contents,
      generationConfig: {
        temperature: typeof opts.temperature === "number" ? opts.temperature : 0.7,
        maxOutputTokens: opts.maxTokens || 4096
      }
    };
    if (opts.system) body.systemInstruction = { parts: [{ text: opts.system }] };
    if (opts.search) body.tools = [{ google_search: {} }];

    var url = p.baseUrl + "/models/" + encodeURIComponent(opts.model) +
      ":streamGenerateContent?alt=sse";

    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": opts.apiKey || "" },
      body: JSON.stringify(body),
      signal: opts.signal
    })
      .then(function (res) {
        if (!res.ok) return res.text().then(function (t) { throw httpError(res.status, t, res.headers.get("retry-after")); });
        var ctype = (res.headers.get("content-type") || "").toLowerCase();
        if (ctype.indexOf("application/json") !== -1 && !res.body) {
          return res.text().then(function (t) {
            var arr = JSON.parse(t);
            (Array.isArray(arr) ? arr : [arr]).forEach(function (c) { emitGemini(c, opts); });
          });
        }
        return readSSE(res, function (obj) {
          if (obj && obj.error) throw httpError(obj.error.code || 400, JSON.stringify(obj));
          emitGemini(obj, opts);
        });
      })
      .catch(function (e) {
        throw e && e.code ? e : networkError(e);
      });
  }

  function emitGemini(chunk, opts) {
    var onDelta = opts.onDelta;
    var cands = (chunk && chunk.candidates) || [];
    for (var i = 0; i < cands.length; i++) {
      var parts = (cands[i].content && cands[i].content.parts) || [];
      for (var j = 0; j < parts.length; j++) {
        var part = parts[j];
        if (part && typeof part.text === "string" && !part.thought) onDelta(part.text);
      }
      var gm = cands[i].groundingMetadata;
      var chunks = (gm && gm.groundingChunks) || [];
      if (chunks.length && opts.onSources) {
        var list = [];
        chunks.forEach(function (c) {
          var web = c && c.web;
          if (web && web.uri) list.push({ uri: web.uri, title: web.title || web.uri });
        });
        if (list.length) opts.onSources(list);
      }
    }
    var block = chunk && chunk.promptFeedback && chunk.promptFeedback.blockReason;
    if (block) throw ProviderError("blocked", String(block));
  }

  /* ---------- OpenRouter: موديل مجاني بيتجاب ويتكاش ---------- */
  var OR_CACHE_KEY = "zill.openrouter.model.v1";

  function openRouterModel(apiKey) {
    var cached = null;
    try { cached = localStorage.getItem(OR_CACHE_KEY); } catch (e) { cached = null; }
    if (cached) return Promise.resolve(cached);

    return fetch("https://openrouter.ai/api/v1/models")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var free = (data.data || []).filter(function (m) {
          if (!/:free$/.test(m.id || "")) return false;
          var out = (m.architecture && m.architecture.output_modalities) || ["text"];
          return out.indexOf("text") !== -1;
        });
        if (!free.length) return null;
        free.sort(function (a, b) { return (b.context_length || 0) - (a.context_length || 0); });
        var pick = free[0].id;
        try { localStorage.setItem(OR_CACHE_KEY, pick); } catch (e) {}
        return pick;
      })
      .catch(function () { return null; });
  }

  /* ============================================================
     السجل
     ============================================================ */
  var REGISTRY = {
    groq: {
      id: "groq",
      name: "Groq",
      kind: "openai",
      baseUrl: "https://api.groq.com/openai/v1",
      keyField: 2,
      keyPrefix: "gsk_",
      supportsVision: false,
      rateLimits: { rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000 },
      priority: 5,
      maxChars: 5000,
      models: { fast: "openai/gpt-oss-20b", balanced: null, deep: null }
    },
    gemini: {
      id: "gemini",
      name: "Google Gemini",
      kind: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      keyField: 1,
      keyPrefix: "AIza",
      supportsVision: true,
      supportsSearch: true,
      searchModel: "gemini-2.5-flash",
      rateLimits: { rpm: null, rpd: null },
      priority: 10,
      models: { fast: "gemini-4-hydrogen", balanced: "gemini-4-neon", deep: "gemini-4-carbon" }
    },
    cloudflare: {
      id: "cloudflare",
      name: "Cloudflare Workers AI",
      kind: "openai",
      baseUrl: "https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1",
      keyField: 3,
      keyPrefix: null,
      keyShape: /^[0-9a-f]{32}:[A-Za-z0-9_\-]{20,}$/i,
      supportsVision: false,
      rateLimits: { rpm: 300, rpd: null },
      priority: 30,
      models: { fast: "@cf/openai/gpt-oss-20b", balanced: "@cf/meta/llama-3.1-8b-instruct", deep: null }
    },
    zai: {
      id: "zai",
      name: "Z.ai",
      kind: "openai",
      baseUrl: "https://api.z.ai/api/paas/v4",
      keyField: 4,
      keyPrefix: null,
      supportsVision: false,
      rateLimits: { rpm: null, rpd: null },
      priority: 40,
      models: { fast: "glm-4.7-flash", balanced: "glm-4.7-flash", deep: null }
    },
    nvidia: {
      id: "nvidia",
      name: "NVIDIA NIM",
      kind: "openai",
      baseUrl: "https://integrate.api.nvidia.com/v1",
      keyField: 5,
      keyPrefix: "nvapi-",
      supportsVision: true,
      rateLimits: { rpm: null, rpd: null },
      priority: 50,
      models: {
        fast: { id: "nvidia/nemotron-3.5-lightning-30b-a3b", vision: false },
        balanced: { id: "moonshotai/kimi-k3.1-pro", vision: true },
        deep: { id: "nvidia/nemotron-3.5-super-vl-120b-a12b", vision: true }
      }
    },
    grok: {
      id: "grok",
      name: "xAI Grok",
      kind: "openai",
      baseUrl: "https://api.x.ai/v1",
      keyField: 6,
      keyPrefix: "xai-",
      supportsVision: true,
      rateLimits: { rpm: null, rpd: null },
      priority: 60,
      models: { fast: "grok-4.20-0309-non-reasoning", balanced: "grok-4.3", deep: "grok-4.7" }
    },
    openrouter: {
      id: "openrouter",
      name: "OpenRouter (free models only)",
      kind: "openai",
      baseUrl: "https://openrouter.ai/api/v1",
      keyField: 7,
      keyPrefix: "sk-or-",
      supportsVision: false,
      rateLimits: { rpm: 20, rpd: 50 },
      priority: 90,
      dynamic: true,
      models: { fast: null, balanced: null, deep: null }
    }
  };

  /* ---------- تجهيز كل مزوّد ---------- */
  Object.keys(REGISTRY).forEach(function (id) {
    var p = REGISTRY[id];

    p.stream = function (opts) {
      return p.kind === "gemini" ? geminiStream(p, opts) : openAIStream(p, opts);
    };

    p.modelFor = function (tier) {
      var m = p.models[tier];
      if (!m) return null;
      if (typeof m === "string") return { id: m, vision: !!p.supportsVision };
      return { id: m.id, vision: m.vision !== undefined ? m.vision : !!p.supportsVision };
    };

    p.resolveModel = function (tier, apiKey) {
      var local = p.modelFor(tier);
      if (local) return Promise.resolve(local);
      if (!p.dynamic) return Promise.resolve(null);
      return openRouterModel(apiKey).then(function (id) {
        return id ? { id: id, vision: false } : null;
      });
    };
  });

  var order = Object.keys(REGISTRY).sort(function (a, b) {
    return REGISTRY[a].priority - REGISTRY[b].priority;
  });

  global.Providers = {
    registry: REGISTRY,
    order: order,
    get: function (id) { return REGISTRY[id] || null; },
    // بيحدد المزوّد من شكل المفتاح (مش بديل عن الخانة، بس مساعدة)
    detect: function (key) {
      var k = String(key || "").trim();
      if (!k) return null;
      for (var i = 0; i < order.length; i++) {
        var p = REGISTRY[order[i]];
        if (p.keyPrefix && k.indexOf(p.keyPrefix) === 0) return p.id;
      }
      for (var j = 0; j < order.length; j++) {
        var q = REGISTRY[order[j]];
        if (q.keyShape && q.keyShape.test(k)) return q.id;
      }
      return null;
    },
    ProviderError: ProviderError
  };
})(window);
