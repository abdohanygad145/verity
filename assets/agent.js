/* ============================================================
   agent.js — نقطة الاتصال الوحيدة بالذكاء الاصطناعي + طبقة الذاكرة
   ------------------------------------------------------------
   كل حاجة في التطبيق بتحكي مع الـAI من خلال sendToAgent() بس.
   مفيش أي ملف تاني بيعرف عناوين المزوّدين ولا أسماءهم.

   المرحلة الجاية (سيرفر + تسجيل دخول + ذاكرة لكل مستخدم):
   نفس الدالة دي بتتبدّل بنداء واحد للسيرفر بتاعنا، وباقي التطبيق
   مايتلمسش. والذاكرة بتتحول من localStorage لقاعدة بيانات من
   خلال loadMemory() و saveMemory() بس.
   ============================================================ */
(function (window) {
  "use strict";

  var A = {};
  var LS_MEMORY = "zill.memory.v1";
  var MAX_CONTEXT_CHARS = 60000;

  /* ============================================================
     طبقة الذاكرة — الواجهة الوحيدة للقراءة والكتابة
     ============================================================ */
  A.loadMemory = function () {
    try {
      var raw = window.localStorage.getItem(LS_MEMORY);
      var saved = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(saved)) return [];
      return saved
        .filter(function (f) { return f && typeof f.text === "string" && f.text.trim(); })
        .map(function (f) {
          return {
            id: f.id || "f" + Date.now() + Math.random().toString(36).slice(2, 7),
            text: f.text,
            ts: f.ts || Date.now()
          };
        });
    } catch (e) {
      return [];
    }
  };

  A.saveMemory = function (facts) {
    try {
      window.localStorage.setItem(LS_MEMORY, JSON.stringify(facts || []));
      return true;
    } catch (e) {
      return false;
    }
  };

  /* ============================================================
     البرومبت الأساسي
     ============================================================ */
  function basePrompt(lang) {
    if (lang === "en") {
      return "You are a study assistant for a second-year medical student in Egypt who studies from his own files and lectures.\n" +
        "Answer in clear, concise Markdown. Put the English term next to the Arabic one when it helps.\n\n" +
        "Accuracy rules (strict):\n" +
        "- Never invent a fact, a dosage, a reference or a page number.\n" +
        "- If the provided material does not contain the answer, say so plainly.\n" +
        "- Mark anything you are unsure about as uncertain.\n" +
        "- Prefer the uploaded material over general knowledge, and say when you are answering from general knowledge.\n" +
        "- For anything patient-safety related, point back to the doctor or the official reference.";
    }
    return "انت مساعد دراسي لطالب طب سنة تانية في مصر، بيذاكر من ملفاته ومحاضراته.\n" +
      "ردودك بالعربي المصري البسيط، منظمة بـMarkdown، ومن غير حشو. اكتب المصطلح الإنجليزي جنب العربي لو بيسهّل الفهم.\n\n" +
      "قواعد الدقة (مهمة جدًا):\n" +
      "- متخترعش معلومة ولا جرعة ولا مرجع ولا رقم صفحة.\n" +
      "- لو المادة اللي مبعوتالك مش فيها الإجابة، قول بصراحة إنها مش موجودة فيها.\n" +
      "- أي حاجة مش متأكد منها، قول إنك مش متأكد منها.\n" +
      "- المادة المرفوعة أهم من معرفتك العامة، ولو ردّيت من معرفة عامة قول إن الكلام ده من برّه المادة.\n" +
      "- لو السؤال فيه خطر على مريض، قول إنه لازم يرجع للدكتور أو المرجع الرسمي.\n" +
      "- أي معلومة طبية بتعتمد على guideline أو بتتغير مع الوقت، قول إنها كذلك؛ ومتخترعش جرعة ولا مرجع ولا رقم صفحة أبدًا.";
  }

  function buildSystem(o) {
    var lang = o.lang === "en" ? "en" : "ar";
    var parts = [basePrompt(lang)];

    var persona = (o.persona || "").trim();
    if (persona) parts.push(persona);

    var memory = o.memory || [];
    if (memory.length) {
      var head = lang === "ar"
        ? "حاجات المستخدم طلب منك تفتكرها (استخدمها لو ليها علاقة بالسؤال، ومتخترعش غيرها):"
        : "Things the user asked you to remember (use them when relevant, invent nothing else):";
      parts.push(head + "\n" + memory.map(function (f) { return "- " + f.text; }).join("\n"));
    }

    if (o.hasImages) {
      parts.push(lang === "ar"
        ? "فيه صورة مرفقة. ابدأ ردك بسطر قصير يبدأ بـ«اللي شايفه:» وتقول فيه بالظبط الصورة فيها إيه (نوعها، الأجزاء المهمة، وأي كلام مكتوب تقدر تقراه)، وبعدين جاوب. لو الصورة مش واضحة أو مقطوعة قول كده بصراحة بدل ما تخمّن."
        : "An image is attached. Start your answer with one short line beginning \"What I see:\" that states exactly what the image shows (what kind of image it is, the key structures, and any text you can read). Then answer the question. If the image is unreadable, blurry or cropped, say so plainly instead of guessing.");
    }

    var skill = o.skill;
    if (skill && skill.instructions) {
      var name = skill.name ? (skill.name[lang] || skill.name.ar || "") : "";
      parts.push((lang === "ar" ? "تعليمات المهارة («" + name + "»):" : "Skill instructions (\"" + name + "\"):") +
        "\n" + skill.instructions);
    }

    return parts.join("\n\n");
  }

  /* ============================================================
     تجميع الرسائل + نص المرفقات
     ============================================================ */
  function foldContent(content, atts) {
    var parts = [];
    if (content) parts.push(content);
    (atts || []).forEach(function (a) {
      if (!a || !a.text) return;
      if (a.kind === "text") parts.push("[" + a.name + "]\n" + a.text);
      else if (a.kind === "image") parts.push("[" + a.name + " — نص مستخرج]\n" + a.text);
    });
    var out = parts.join("\n\n");
    return out.length > MAX_CONTEXT_CHARS ? out.slice(0, MAX_CONTEXT_CHARS) : out;
  }

  function imagesOf(atts) {
    var list = [];
    (atts || []).forEach(function (a) {
      if (!a) return;
      if (a.kind === "image" && a.dataUrl) list.push(a.dataUrl);
      if (a.extraImages && a.extraImages.length) list = list.concat(a.extraImages);
    });
    return list.slice(0, 5);
  }

  function buildMessages(req) {
    var raw = req.messages || [];
    var last = raw.length - 1;
    return raw.map(function (m, i) {
      var atts = (i === last && req.attachments && req.attachments.length) ? req.attachments : (m.attachments || []);
      return {
        role: m.role,
        content: foldContent(m.content, atts),
        images: i === last && req.images && req.images.length ? req.images : imagesOf(atts)
      };
    });
  }

  /* ============================================================
     الميزانية اليومية للتفكير العميق
     ============================================================ */
  var LS_BUDGET = "zill.budget.v1";
  var DAILY_DEEP_LIMIT = 40;

  function todayKey() {
    var d = new Date();
    return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
  }

  function budgetState() {
    var raw = null;
    try { raw = JSON.parse(window.localStorage.getItem(LS_BUDGET) || "null"); } catch (e) { raw = null; }
    if (!raw || raw.date !== todayKey()) raw = { date: todayKey(), used: 0 };
    return raw;
  }

  A.budget = function () {
    var b = budgetState();
    return { used: b.used, limit: DAILY_DEEP_LIMIT, left: Math.max(0, DAILY_DEEP_LIMIT - b.used) };
  };

  A.consumeBudget = function () {
    var b = budgetState();
    b.used += 1;
    try { window.localStorage.setItem(LS_BUDGET, JSON.stringify(b)); } catch (e) {}
    return A.budget();
  };

  /* ============================================================
     قراءة السؤال: محتاج تفكير عميق؟ محتاج بحث؟
     ============================================================ */
  function lastUserText(messages) {
    for (var i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") return messages[i].content || "";
    }
    return "";
  }

  function isClinical(text) {
    var t = text || "";
    if (/(case|patient|complains|presents with|year[- ]old|diagnos|differential|which of the following|MCQ|dose|dosage|mg\/|mmHg|bpm)/i.test(t)) return true;
    if (/(مريض|حالة|التشخيص|أي مما يلي|اي مما يلي|جرعة|بيشتكي|بتشكو|عنده|عندها)/.test(t)) return true;
    return false;
  }

  function clinicalRules(lang) {
    if (lang === "en") {
      return "Clinical rules:\n" +
        "- Think out loud step by step: the findings, the differential, what favours each option, then the plan.\n" +
        "- For a multiple-choice question, first say why every wrong option is wrong, then give the correct one and why.\n" +
        "- Every dose or value must be defensible; if you are unsure, say so and say it needs checking.\n" +
        "- Name any dangerous alternative that must not be missed (red flag).\n" +
        "- Never invent a reference, a page number or a dose.";
    }
    return "قواعد الحالة الطبية:\n" +
      "- فكّر بصوت مسموع خطوة بخطوة: الـ findings، الـ differential، إيه اللي بيرجّح كل احتمال، وبعدين الخطة.\n" +
      "- لو السؤال اختيار من متعدد: اشرح الأول ليه كل اختيار غلط، وبعدين الاختيار الصح وليه.\n" +
      "- أي جرعة أو رقم لازم يكون مسنود؛ لو مش متأكد قول كده وقول إنه محتاج مراجعة.\n" +
      "- اذكر أي بديل خطير لازم مايتنسيش (red flag).\n" +
      "- متخترعش مرجع ولا رقم صفحة ولا جرعة.";
  }

  function wantsDeep(req, text) {
    if (req.mode === "deep") return true;
    if (req.mode === "fast") return false;
    var t = text || "";
    if (req.skill && req.skill.id === "research") return true;
    if (req.skill && req.skill.id === "clinical") return true;
    if (isClinical(t)) return true;
    if (t.length > 600) return true;
    if (/\d/.test(t) && /(احسب|كام|نسبة|جرعة|معدل|معدّل|[+\-*\/=×÷])/.test(t)) return true;
    if (/(ابحث|أحدث|احدث|قارن|مصادر|مراجع|إحصائي|احصائي|دراسة حديثة|2025|2026)/.test(t)) return true;
    return false;
  }

  function wantsSearch(req, text) {
    if (req.search === false) return false;
    if (req.search === true) return true;
    if (req.skill && req.skill.id === "research") return true;
    // ملفاته المرفوعة بتتغطى في المهارات التانية، فالبحث بيتفعّل بس لما السؤال
    // بيطلب حاجة من برّه أو حاجة حديثة أو سعر أو رقم محتاج مصدر.
    return /(ابحث|أحدث|احدث|آخر|اخر|النهاردة|اليوم|2024|2025|2026|إحصاء|احصاء|دراسة|سعر|متى|فين|latest|current|today|news|recent|price|cost|who is|when did|guideline)/i.test(text || "");
  }

  /* ---------- طبقة البحث على الويب ---------- */
  function searchRules(lang, hasResults) {
    if (lang === "en") {
      return hasResults
        ? "Web results were retrieved just now and are listed above. Use them, and only them, for anything outside the student's own files.\n" +
          "- Anything that comes from the web must be traceable to one of those entries.\n" +
          "- Do not add any link that is not in that list.\n" +
          "- If they do not answer part of the question, say plainly that you could not find a source for it instead of answering from memory."
        : "The web search returned nothing usable. Tell the student plainly that you could not find a source for the parts that need outside or current information, and do not present those parts as fact.";
    }
    return hasResults
      ? "فيه نتايج بحث على الويب فوق، استخدمها هي بس في أي معلومة من برّه ملفات الطالب.\n" +
        "- أي حاجة من الويب لازم تكون راجعة لواحد من النتايج دي.\n" +
        "- متضيفش أي لينك مش موجود في القائمة دي.\n" +
        "- لو النتايج مش بتجاوب على جزء من السؤال، قول بصراحة إنك مالقيتش مصدر ليه بدل ما تجاوب من الذاكرة."
      : "البحث على الويب رجع من غير نتايج مفيدة. قول للطالب بصراحة إنك مالقيتش مصدر للجزء اللي محتاج معلومة من برّه، ومتقدمهوش كحقيقة.";
  }

  function searchBlock(results, lang) {
    if (!results || !results.length) return "";
    var head = lang === "en"
      ? "Web results retrieved just now (numbered, with their links):"
      : "نتايج بحث على الويب اتجابت دلوقتي (مرقّمة، بلينكاتها):";
    var lines = results.map(function (r, i) {
      return "[" + (i + 1) + "] " + r.title + " — " + r.site + " — " + r.url + "\n    " + (r.snippet || "");
    });
    return head + "\n" + lines.join("\n");
  }

  function webSources(results) {
    return (results || []).map(function (r) {
      return { title: r.title, url: r.url, site: r.site };
    });
  }

  function gatherSearch(req, question, lang) {
    if (!window.WebSearch) return Promise.resolve({ results: [], queries: [], attempted: false });
    var hasModelKey = Object.keys(req.keys || {}).some(function (k) {
      return k !== "search" && String((req.keys || {})[k] || "").trim();
    });
    if (!hasModelKey) return Promise.resolve({ results: [], queries: [], attempted: false });
    var queries = window.WebSearch.buildQueries(question);
    if (!queries.length) return Promise.resolve({ results: [], queries: [], attempted: false });
    return window.WebSearch.run({ queries: queries, keys: req.keys })
      .then(function (r) {
        return { results: r.results || [], queries: r.queries || queries, attempted: true };
      })
      .catch(function () {
        return { results: [], queries: queries, attempted: true };
      });
  }

  function searchStepText(sr, lang) {
    var qs = (sr.queries || []).join(" · ");
    if (sr.results && sr.results.length) return qs;
    return qs + (lang === "en" ? " — no usable results" : " — مفيش نتايج مفيدة");
  }

  function sourcesBlock(sources, lang) {
    if (!sources || !sources.length) return "";
    var seen = {};
    var lines = [];
    sources.forEach(function (s) {
      if (!s) return;
      var url = s.url || s.uri;
      if (!url || seen[url]) return;
      seen[url] = 1;
      if (lines.length >= 6) return;
      var site = s.site || "";
      var title = String(s.title || "").replace(/[\[\]]/g, "").trim();
      var label = title && site ? title + " — " + site : (title || site || url);
      lines.push((lines.length + 1) + ". [" + label + "](" + url + ")");
    });
    if (!lines.length) return "";
    return "\n\n" + (lang === "en" ? "**Sources**" : "**المصادر**") + "\n" + lines.join("\n");
  }

  /* ============================================================
     نداء واحد
     ============================================================ */
  function runOnce(o) {
    var acc = "";
    var sources = [];
    return window.Router.run({
      text: o.text,
      messages: o.messages,
      images: o.images || [],
      system: o.system,
      temperature: o.temperature,
      maxTokens: o.maxTokens,
      keys: o.keys || {},
      signal: o.signal,
      search: !!o.search,
      onSources: function (list) { sources = sources.concat(list); },
      onDelta: function (d) {
        acc += d;
        if (o.onDelta) o.onDelta(d);
      },
      onReset: function () {
        acc = "";
        if (o.onReset) o.onReset();
      }
    }).then(function () {
      return { text: acc.trim(), sources: sources };
    });
  }

  /* ============================================================
     المسار العميق: تخطيط ← مسودة ← مراجعة نقدية ← الرد المصحّح
     ============================================================ */
  function planSystem(lang) {
    if (lang === "en") {
      return "You are the planning step of a careful study assistant. Do not answer the question.\n" +
        "Write a short plan: what exactly is being asked, what is uncertain, which facts or numbers must be verified, " +
        "what (if anything) needs looking up, and the order of steps for the answer. Max 8 short lines.";
    }
    return "انت مرحلة التخطيط في مساعد دراسي دقيق. متجاوبش على السؤال نفسه.\n" +
      "اكتب خطة قصيرة: المطلوب بالظبط إيه، إيه اللي مش واضح، إيه الأرقام أو الحقائق اللي لازم تتأكد، " +
      "إيه اللي محتاج بحث (لو فيه)، وترتيب خطوات الإجابة. ٨ سطور قصيرة بالكتير.";
  }

  function verifySystem(lang) {
    if (lang === "en") {
      return "You are the review step. You get a question and a draft answer. Attack the draft.\n" +
        "1) Check every factual claim; flag anything unsupported or invented.\n" +
        "2) Recompute every number from scratch, without reusing the draft's steps; if it differs, use your own result.\n" +
        "3) Fix errors, remove anything you cannot support, and mark what stays uncertain.\n" +
        "Output ONLY the corrected final answer, in the same Markdown shape, ready for the user. " +
        "Never mention the review, the draft, or that anything was corrected.";
    }
    return "انت مرحلة المراجعة. هيوصلك سؤال ومسودة إجابة. اهجم على المسودة.\n" +
      "١) راجع كل معلومة: أي حاجة مش مسنودة أو مخترعة، شيلها أو صححها.\n" +
      "٢) أعد حساب أي رقم من الأول بنفسك من غير ما تمشي على نفس خطوات المسودة، ولو النتيجة مختلفة استخدم نتيجتك.\n" +
      "٣) صلّح الأخطاء، وامسح أي حاجة مش قادر تسندها، وحدد بوضوح اللي لسه مش متأكد منه.\n" +
      "اطلع بس الإجابة النهائية المصححة، بنفس شكل Markdown، جاهزة للمستخدم. " +
      "متذكرش أبدًا إن فيه مراجعة أو مسودة أو إن حاجة اتصححت.";
  }

  function pipeline(req, messages, images) {
    var startedAt = Date.now();
    var lang = req.lang === "en" ? "en" : "ar";
    var clinical = req.clinical === true;
    var q = lastUserText(messages);
    var draftSystem = buildSystem(req);
    if (clinical) draftSystem += "\n\n" + clinicalRules(lang);
    var draftText = "";
    var planText = "";
    var sources = [];
    var steps = [];
    function step(st) { steps.push(st); if (req.onStep) req.onStep(st); }
    var useSearch = wantsSearch(req, q) && !!(req.keys && (req.keys.gemini || "").trim());

    return runOnce({
      text: q, messages: messages, images: images,
      system: planSystem(lang), temperature: 0.2, maxTokens: 600,
      keys: req.keys, signal: req.signal
    })
      .then(function (plan) {
        planText = plan.text;
        step({ kind: "plan", text: planText });
        return gatherSearch(req, q, lang).then(function (sr) {
          if (sr.attempted) step({ kind: "search", text: searchStepText(sr, lang) });
          if (sr.attempted) {
            sources = sources.concat(webSources(sr.results));
            draftSystem += "\n\n" + searchBlock(sr.results, lang) + "\n\n" + searchRules(lang, sr.results.length > 0);
          }
          var planned = draftSystem + "\n\n" +
            (lang === "en" ? "Plan to follow:\n" : "خطة العمل اللي لازم تنفذها:\n") + plan.text;
          return runOnce({
          text: q, messages: messages, images: images,
          system: planned,
          temperature: req.temperature, maxTokens: req.maxTokens,
          keys: req.keys, signal: req.signal,
          search: useSearch,
          onDelta: req.onDelta
        });
        });
      })
      .then(function (draft) {
        draftText = draft.text;
        sources = sources.concat(draft.sources || []);
        step({ kind: "draft", text: draftText });
        if (!draftText) return null;
        var vq = (lang === "en" ? "Question:\n" : "السؤال:\n") + q +
          "\n\n" + (lang === "en" ? "Draft answer:\n" : "المسودة:\n") + draftText;
        var vs = verifySystem(lang);
        if (clinical) vs += "\n\n" + clinicalRules(lang) +
          "\n\n" + (lang === "en"
            ? "Check the clinical reasoning specifically: does the answer fit every finding given, is any important differential missing, is any dose or value wrong, is any dangerous alternative left out?"
            : "راجع التفكير السريري تحديدًا: هل الإجابة ماشية مع كل الـ findings؟ هل فيه differential مهم اتنسى؟ هل أي جرعة أو قيمة غلط؟ هل فيه بديل خطير لازم يتذكر؟");
        return runOnce({
          text: vq, messages: [{ role: "user", content: vq }],
          system: vs, temperature: 0.1, maxTokens: req.maxTokens,
          keys: req.keys, signal: req.signal
        }).catch(function () { return null; });
      })
      .then(function (ver) {
        var finalText = (ver && ver.text && ver.text.length > 2) ? ver.text : draftText;
        if (!finalText) throw new Error("empty");
        if (req.onReset) req.onReset();
        if (req.onDelta) req.onDelta(finalText);
        return { text: finalText + (req.showSources === false ? "" : sourcesBlock(sources, lang)), sources: sources, deep: true, reasoning: { plan: planText, draft: draftText, steps: steps, ms: Date.now() - startedAt } };
      })
      .catch(function (err) {
        if (err && err.aborted) throw err;
        if (draftText) {
          if (req.onReset) req.onReset();
          if (req.onDelta) req.onDelta(draftText);
          return { text: draftText + (req.showSources === false ? "" : sourcesBlock(sources, lang)), sources: sources, deep: true, reasoning: { plan: planText, draft: draftText, steps: steps, ms: Date.now() - startedAt } };
        }
        throw err;
      });
  }

  /* ============================================================
     sendToAgent — نقطة الاتصال الوحيدة
     ------------------------------------------------------------
     {messages, attachments, skill, memory}  →  {text}
     الباقي اختياري: mode ("auto" | "deep" | "fast")، اللغة، الشخصية،
     إعدادات التوليد، المفاتيح، onDelta (للستريم)، signal (للإلغاء).
     ============================================================ */
  A.sendToAgent = function (req) {
    req = req || {};

    var messages = buildMessages(req);
    var lastUser = null;
    for (var i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") { lastUser = messages[i]; break; }
    }

    var images = req.images || [];
    if (!images.length && lastUser) images = lastUser.images || [];

    var classifyText = (lastUser ? (lastUser.content || "") : "").slice(0, 4000);

    req.clinical = isClinical(classifyText) || (req.skill && req.skill.id === "clinical");
    req.hasImages = images.length > 0;

    if (wantsDeep(req, classifyText) && A.budget().left > 0) {
      A.consumeBudget();
      return pipeline(req, messages, images);
    }

    var acc = "";
    var src = [];
    var singleLang = req.lang === "en" ? "en" : "ar";
    var wantsWeb = wantsSearch(req, classifyText);
    return gatherSearch(req, classifyText, singleLang).then(function (sr) {
      if (sr.attempted && req.onStep) req.onStep({ kind: "search", text: searchStepText(sr, singleLang) });
      var system = buildSystem(req);
      if (sr.attempted) {
        src = src.concat(webSources(sr.results));
        system += "\n\n" + searchBlock(sr.results, singleLang) + "\n\n" + searchRules(singleLang, sr.results.length > 0);
      }
      return window.Router.run({
        text: classifyText,
        messages: messages,
        images: images,
        system: system,
        temperature: req.temperature,
        maxTokens: req.maxTokens,
        keys: req.keys || {},
        signal: req.signal,
        search: wantsWeb && !!(req.keys && (req.keys.gemini || "").trim()),
        onSources: function (list) {
          src = src.concat(list);
          if (req.onSources) req.onSources(list);
        },
        onDelta: function (d) {
          acc += d;
          if (req.onDelta) req.onDelta(d);
        },
        onReset: function () {
          acc = "";
          if (req.onReset) req.onReset();
        }
      }).then(function (r) {
        return {
          text: acc + (req.showSources === false ? "" : sourcesBlock(src, singleLang)),
          sources: src,
          tier: (r && r.tier) || null,
          deep: false
        };
      });
    });
  };

  /* ============================================================
     اختبار مفتاح — بيستخدم نفس طبقة المزوّدين جوه الموديول ده
     ============================================================ */
  A.testKey = function (id, key) {
    var P = window.Providers;
    var prov = P.get(id);
    if (!prov) return Promise.resolve({ ok: false, code: "unknown" });
    var got = "";
    return prov.resolveModel("fast", key).then(function (m) {
      if (!m) throw new Error("no model");
      return prov.stream({
        apiKey: key,
        model: m.id,
        messages: [{ role: "user", content: "قل: تمام" }],
        system: "",
        temperature: 0,
        maxTokens: 24,
        onDelta: function (x) { got += x; }
      });
    }).then(function () {
      return { ok: true, sample: got.slice(0, 30) };
    }, function (err) {
      return { ok: false, code: (err && err.code) || "error" };
    });
  };

  window.Agent = A;
})(window);
