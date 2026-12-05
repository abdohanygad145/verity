/* ============================================================
   router.js — التوجيه التلقائي + الاحتياطي
   ------------------------------------------------------------
   المستخدم مش بيشوف ولا بيختار موديل ولا مزوّد.
   • بيصنّف الطلب (سريع / متوازن / عميق).
   • بيبني سلسلة مرشحين من سجل المزوّدين (providers.js) حسب الأولوية.
   • بيتخطى: مزوّد من غير مفتاح، مزوّد في فترة تهدئة بعد 429،
     مزوّد وصل سقفه اليومي، مزوّد مش بيخدم الطبقة دي، مزوّد مش بيقرا صور
     (لو الطلب فيه صورة)، وأي مزوّد طويل عليه المستند.
   • أي فشل بينزل للمرشح اللي بعده، ومفيش أي اسم مزوّد أو خطأ مزوّد
     بيوصل للمستخدم — لو كله فشل بيطلع خطأ واحد محايد.

   ══════════ عدّل من هنا وبس ══════════
   الطبقات نفسها (الترتيب بييجي من priority في providers.js).
   ============================================================ */
(function (global) {
  "use strict";

  var TIERS = [
    { id: "fast", name: { ar: "سريع", en: "fast" }, note: "سؤال قصير، رد سريع" },
    { id: "balanced", name: { ar: "متوازن", en: "balanced" }, note: "شرح، تلخيص، أسئلة" },
    { id: "deep", name: { ar: "عميق", en: "deep" }, note: "تحليل، مقارنة، مستندات طويلة" }
  ];

  /* ---------- عدّاد الاستهلاك اليومي (في المتصفح) ---------- */
  var LS_USAGE = "zill.usage.v1";
  var LS_COOL = "zill.cool.v1";
  var cooldown = {};

  function store() {
    try { return typeof localStorage !== "undefined" ? localStorage : null; } catch (e) { return null; }
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }

  function loadUsage() {
    var s = store();
    if (!s) return { date: today(), counts: {} };
    try {
      var u = JSON.parse(s.getItem(LS_USAGE) || "null");
      if (!u || u.date !== today()) return { date: today(), counts: {} };
      if (!u.counts) u.counts = {};
      return u;
    } catch (e) {
      return { date: today(), counts: {} };
    }
  }

  function saveUsage(u) {
    var s = store();
    if (!s) return;
    try { s.setItem(LS_USAGE, JSON.stringify(u)); } catch (e) {}
  }

  function bump(id) {
    var u = loadUsage();
    u.counts[id] = (u.counts[id] || 0) + 1;
    saveUsage(u);
  }

  function atDailyCap(p) {
    var cap = p.rateLimits && p.rateLimits.rpd;
    if (!cap) return false;
    return (loadUsage().counts[p.id] || 0) >= cap;
  }

  // التهدئة بعد 429 بتتحفظ في المتصفح، ومحترمة Retry-After لما المزوّد يبعته
  function loadCooldowns() {
    var s = store();
    if (!s) return {};
    try {
      var raw = JSON.parse(s.getItem(LS_COOL) || "{}") || {};
      var now = Date.now(), out = {};
      Object.keys(raw).forEach(function (k) { if (raw[k] > now) out[k] = raw[k]; });
      return out;
    } catch (e) { return {}; }
  }
  function saveCooldowns() {
    var s = store();
    if (!s) return;
    try { s.setItem(LS_COOL, JSON.stringify(cooldown)); } catch (e) {}
  }
  cooldown = loadCooldowns();

  function coolDown(id, seconds) {
    var ms = global.VerityRetry && seconds != null ? global.VerityRetry.parseRetryAfterMs(seconds) : null;
    var secs = ms != null ? Math.ceil(ms / 1000) : Math.max(30, Math.min(Number(seconds) || 60, 3600));
    cooldown[id] = Date.now() + secs * 1000;
    saveCooldowns();
  }
  function isCooling(id) { return !!(cooldown[id] && cooldown[id] > Date.now()); }
  function resetCooldowns() { cooldown = {}; saveCooldowns(); }

  /* ---------- التصنيف ---------- */
  var DEEP = /(بالتفصيل|اشرح بالتفصيل|قارن|مقارنة|الفرق بين|حلّل|حلل|تحليل|استنتج|برهن|ليه|لماذا|اسباب|أسباب|مراجعة شاملة|خطوة بخطوة|منهجية|سؤال مقالي|اكتب كود|صحّح الكود|debug|compare|analyz|step[- ]by[- ]step|reason|derive|evaluate|essay)/i;
  var QUICK = /^(سلام|السلام|ازيك|إزيك|هاي|هلا|hi|hey|hello|صباح|مساء|شكرا|شكرًا|تمام|أوكي|اوكي|ok|okay|ماشي|أهلا|اهلا|باي|bye)\b/i;
  var ASK = /(اشرح|اشرحلي|فسّر|فسر|وضّح|وضح|علّل|علل|امتحان|أسئلة|اسئلة|تلخيص|لخّص|لخص|قارن|جدول|ملخص)/i;

  function classify(text, history) {
    var s = String(text || "").trim();
    var words = s ? s.split(/\s+/).length : 0;
    var turns = (history || []).length;

    if (s.length > 1400) return "deep";
    if (/```/.test(s)) return "deep";
    if (DEEP.test(s) && s.length > 60) return "deep";
    if (s.length > 700 && turns > 2) return "deep";

    if (words <= 9 && !DEEP.test(s) && !ASK.test(s) && turns < 4) return "fast";
    if (QUICK.test(s) && s.length < 60) return "fast";
    return "balanced";
  }

  function tierIndex(id) {
    for (var i = 0; i < TIERS.length; i++) if (TIERS[i].id === id) return i;
    return 1;
  }

  /* ---------- بناء السلسلة ---------- */
  function chainFor(tierId, needsVision, needsSearch) {
    var P = global.Providers;
    var idx = tierIndex(tierId);
    var order = [idx];
    for (var i = idx + 1; i < TIERS.length; i++) order.push(i);
    for (var j = idx - 1; j >= 0; j--) order.push(j);

    var chain = [];
    order.forEach(function (k) {
      var tier = TIERS[k].id;
      P.order.forEach(function (id) {
        var p = P.get(id);
        if (!p) return;
        var local = p.modelFor ? p.modelFor(tier) : null;
        if (!local && !p.dynamic) return;
        if (needsSearch && !p.supportsSearch) return;
        if (needsVision && local && !local.vision) return;
        if (needsVision && !local) return;
        var dup = chain.some(function (x) { return x.provider.id === p.id && x.tier === tier; });
        if (dup) return;
        chain.push({ provider: p, tier: tier, vision: local ? local.vision : false });
      });
    });
    return chain;
  }

  /* ---------- التنفيذ ---------- */
  function run(o) {
    var P = global.Providers;
    var needsVision = !!(o.images && o.images.length);
    var tierId = TIERS.some(function (t) { return t.id === o.tier; }) ? o.tier : classify(o.text, o.history);
    var chain = chainFor(tierId, needsVision, !!o.search);
    if (o.avoidProvider) {
      // Prefer a different provider for the reviewer; keep the original as fallback.
      chain = chain.filter(function (c) { return c.provider.id !== o.avoidProvider; }).concat(chain.filter(function (c) { return c.provider.id === o.avoidProvider; }));
    }
    var keys = o.keys || {};
    var attempts = [];
    var i = 0;

    var anyKey = Object.keys(keys).some(function (k) { return (keys[k] || "").trim(); });
    if (!anyKey) {
      var nk = P.ProviderError("nokey", "no key");
      nk.attempts = [];
      return Promise.reject(nk);
    }

    // حجم الحمولة الحقيقي (نص + صور تقديرية) عشان نتخطى المزوّد اللي مش هيستحملها
    var payloadChars = (o.system || "").length;
    (o.messages || []).forEach(function (m) {
      if (!m) return;
      payloadChars += String(m.content || "").length;
      payloadChars += (m.images || []).length * 90000;
    });

    var usable = chain.some(function (c) { return (keys[c.provider.id] || "").trim(); });
    if (!usable) {
      var nu = P.ProviderError(needsVision ? "novision" : "exhausted", "no usable provider");
      nu.attempts = [];
      return Promise.reject(nu);
    }

    function finishWith(code) {
      var onlyLong = attempts.length > 0 &&
        attempts.some(function (a) { return a.code === "toolong"; }) &&
        attempts.every(function (a) { return a.code === "toolong" || a.code === "nokey" || a.code === "daily" || a.code === "cooldown"; });
      var fail = P.ProviderError(onlyLong ? "toolong" : code, "all attempts failed");
      fail.attempts = attempts;
      return Promise.reject(fail);
    }

    function attempt() {
      if (o.signal && o.signal.aborted) { var stopped = Error("aborted"); stopped.aborted = true; return Promise.reject(stopped); }
      while (i < chain.length) {
        var cand = chain[i++];
        var p = cand.provider;
        var key = (keys[p.id] || "").trim();

        if (!key) { attempts.push({ provider: p.id, code: "nokey" }); continue; }
        if (isCooling(p.id)) { attempts.push({ provider: p.id, code: "cooldown" }); continue; }
        if (atDailyCap(p)) { attempts.push({ provider: p.id, code: "daily" }); continue; }
        if (p.maxChars && payloadChars > p.maxChars) { attempts.push({ provider: p.id, code: "toolong", size: payloadChars }); continue; }

        var modelPromise = o.search && p.searchModel
          ? Promise.resolve({ id: p.searchModel, vision: false })
          : p.resolveModel(cand.tier, key);
        var tried = modelPromise.then(function (model) {
          if (!model) { attempts.push({ provider: p.id, code: "nomodel" }); return null; }
          if (needsVision && !model.vision) { attempts.push({ provider: p.id, code: "novision" }); return null; }

          var emitted = false;
          return p.stream({
            apiKey: key,
            model: model.id,
            messages: o.messages,
            system: o.system,
            temperature: o.temperature,
            maxTokens: o.maxTokens,
            signal: o.signal,
            search: !!o.search,
            onSources: o.onSources,
            onDelta: function (d) { emitted = true; o.onDelta(d); }
          }).then(function () {
            if (!emitted) {
              attempts.push({ provider: p.id, code: "empty" });
              if (o.onReset) o.onReset();
              return null;
            }
            bump(p.id);
            attempts.push({ provider: p.id, code: "ok", model: model.id, status: 200 });
            return { tier: tierId, attempts: attempts, provider: p.id, model: model.id };
          }).catch(function (err) {
            if (err && err.aborted) throw err;
            attempts.push({ provider: p.id, code: (err && err.code) || "unknown", status: (err && err.status) || 0, model: model.id });
            if (err && err.code === "rate") coolDown(p.id, err.retryAfter);
            if (o.onReset) o.onReset();
            return null;
          });
        });

        return tried.then(function (result) {
          if (result) return result;
          return attempt();
        });
      }
      return finishWith("exhausted");
    }

    return attempt().catch(function (err) {
      if (err && err.aborted) throw err;
      if (err && err.code && err.attempts) throw err;
      return finishWith("exhausted");
    });
  }

  global.Router = {
    TIERS: TIERS,
    classify: classify,
    chainFor: chainFor,
    run: run,
    usage: {
      load: loadUsage,
      bump: bump,
      atDailyCap: atDailyCap,
      resetCooldowns: resetCooldowns,
      reset: function () {
        var s = store();
        if (s) { try { s.removeItem(LS_USAGE); } catch (e) {} }
        resetCooldowns();
      }
    }
  };
})(window);
