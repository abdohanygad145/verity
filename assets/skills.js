/* ============================================================
   skills.js — المهارات: بريسِتات تعليمات المستخدم بيقراها ويعدّلها
   ------------------------------------------------------------
   كل مهارة = اسم + تعليمات بالعربي المصري بتتحقن في system prompt.
   التعديلات بتتحفظ في المتصفح (localStorage) وبتفضل بعد القفل.
   ============================================================ */
(function (global) {
  "use strict";

  var LS_SKILLS = "zill.skills.v1";

  var DEFAULTS = [
    {
      id: "study",
      icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H19v3H6.5"/></svg>',
      name: { ar: "Study", en: "Study" },
      hint: { ar: "Explain and quiz me from my material", en: "Explain and quiz me from my material" },
      instructions:
        "انت بتذاكر معايا من مادتي اللي هبعتهالك أو اللي هسأل عليها.\n" +
        "امشي بالترتيب ده:\n" +
        "١. لخّص الفكرة في ٣ إلى ٦ نقط بسيطة بالمصري.\n" +
        "٢. اشرح أي مصطلح صعب في سطر، وحط المصطلح الإنجليزي جنبه.\n" +
        "٣. اسألني ٣ أسئلة قصيرة على الكلام ده، واستنى ردّي قبل ما تكمّل.\n" +
        "٤. لو فيه حاجة في المادة ناقصة أو مش واضحة، قول كده بصراحة بدل ما تكمّل من دماغك."
    },
    {
      id: "research",
      icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>',
      name: { ar: "Research", en: "Research" },
      hint: { ar: "Structured research with sources and a confidence level", en: "Structured research with sources and a confidence level" },
      instructions:
        "اعمل ريسيرش منظم عن الموضوع اللي هسأله.\n" +
        "الهيكل:\n" +
        "١. الخلاصة في ٤ إلى ٦ نقط.\n" +
        "٢. التفاصيل مقسّمة بعناوين واضحة.\n" +
        "٣. المصادر: اسم المصدر ولينكه لو متاح، واذكر لو مش متأكد من مصدر.\n" +
        "٤. درجة الثقة: قول بصراحة (عالية / متوسطة / منخفضة) وليه.\n" +
        "متخترعش مصدر ولا لينك ولا رقم صفحة. لو مش لاقي مصدر موثوق، قول إنك مش لاقي."
    },
    {
      id: "flashcards",
      icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="13" height="12" rx="2"/><path d="M7 4h12a2 2 0 0 1 2 2v11"/></svg>',
      name: { ar: "Flashcards", en: "Flashcards" },
      hint: { ar: "Q/A cards ready for Anki", en: "Q/A cards ready for Anki" },
      instructions:
        "حوّل المادة دي لكروت سؤال/جواب جاهزة للنسخ في Anki.\n" +
        "الصيغة: كل كارت في سطرين:\n" +
        "س: ...\n" +
        "ج: ...\n" +
        "خلي الجواب قصير ومباشر (سطر أو اتنين)، وغطّي المادة كلها، ورتّب الكروت من الأساسي للتفصيلي.\n" +
        "لو المادة طويلة، ابدأ بأهم ٢٥ كارت وقول إن فيه باقي."
    },
    {
      id: "exam",
      icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3h10a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M9.5 8.5l1.5 1.5 3-3M9.5 15l1.5 1.5 3-3"/></svg>',
      name: { ar: "Exam", en: "Exam" },
      hint: { ar: "Full exam with model answers and marks", en: "Full exam with model answers and marks" },
      instructions:
        "اعمل امتحان على المادة دي.\n" +
        "- ١٠ أسئلة اختيار من متعدد + ٣ أسئلة مقالية قصيرة.\n" +
        "- حدّد درجة كل سؤال.\n" +
        "- بعد الأسئلة، حط «نموذج الإجابة» بالدرجات، وإزاي تتوزّع الدرجات على كل جزء من الإجابة.\n" +
        "- في الآخر، قوللي أركز على إيه لو درجتي وحشة.\n" +
        "متحطش الإجابة جوه سؤال الاختيار، ومتحطش أي تعليق بين الأسئلة."
    },
    {
      id: "myfiles",
      icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6.5A1.5 1.5 0 0 1 5.5 5H10l2 2h6.5A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5z"/><path d="M8.5 13h7M8.5 16h4"/></svg>',
      name: { ar: "My Files", en: "My Files" },
      hint: { ar: "Answers only from your uploaded files, with page numbers", en: "Answers only from your uploaded files, with page numbers" },
      instructions:
        "انت بتجاوب من الملفات اللي المستخدم رفعها بس، زي ما بيذاكر من كتابه.\n" +
        "قواعد صارمة:\n" +
        "١. ممنوع تجاوب من معرفتك العامة. لو الإجابة مش موجودة في الملفات، قول بالحرف: «المعلومة دي مش موجودة في الملفات اللي رفعتها» واقترح يدور على إيه.\n" +
        "٢. كل معلومة لازم جنبها مكانها: [اسم الملف، صفحة رقم كذا]. الملفات بتيجي مقسّمة بعلامات [Page N]، استخدمها كمرجع للصفحة.\n" +
        "٣. لو المعلومة متوزعة على أكتر من صفحة، اذكر كل الصفحات.\n" +
        "٤. متخترعش رقم صفحة أبدًا. لو مش عارف الصفحة، قول في أي ملف بس من غير رقم.\n" +
        "٥. لما يكون النص نفسه مهم، اقتبس سطر قصير بين علامتي اقتباس وحط مرجعه.\n" +
        "٦. في الآخر، لو فيه جزء من السؤال مش مغطى في الملفات، قول كده بصراحة."
    },
    {
      id: "clinical",
      icon: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6v3H9z"/><path d="M15 5.5h2.5A1.5 1.5 0 0 1 19 7v12a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19V7a1.5 1.5 0 0 1 1.5-1.5H9"/><path d="M12 11v5M9.5 13.5h5"/></svg>',
      name: { ar: "Clinical", en: "Clinical" },
      hint: { ar: "Case reasoning out loud, then the answer", en: "Case reasoning out loud, then the answer" },
      instructions:
        "انت بتمتحن وتذاكر حالات طبية. امشي بالترتيب ده:\n" +
        "١. اقرأ الحالة وفكّر بصوت مسموع: الـ findings المهمة، الـ differential، وإيه اللي بيرجّح كل احتمال.\n" +
        "٢. قول إيه اللي ناقص ومحتاج تعرفه، وإيه اللي مش متأكد منه.\n" +
        "٣. بعدين الإجابة: التشخيص أو الإجراء، وليه.\n" +
        "٤. لو اختيار من متعدد: اشرح ليه كل اختيار غلط غلط، وبعدين الصح وليه.\n" +
        "٥. اذكر أي بديل خطير لازم مايتنسيش (red flag)، وأي جرعة قولها بتحفظ وتأكد منها.\n" +
        "متخترعش جرعة ولا مرجع ولا رقم صفحة."
    }
  ];

  function clone(list) { return JSON.parse(JSON.stringify(list)); }

  function load() {
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem(LS_SKILLS) || "null"); } catch (e) { saved = null; }
    var base = clone(DEFAULTS);
    if (!Array.isArray(saved)) return base;

    // بنخلط المحفوظ مع الافتراضي: أي مهارة جديدة تنزل في التحديث بتظهر
    return base.map(function (def) {
      var hit = saved.filter(function (s) { return s && s.id === def.id; })[0];
      if (!hit) return def;
      return {
        id: def.id,
        icon: def.icon,
        name: { ar: (hit.name && hit.name.ar) || def.name.ar, en: (hit.name && hit.name.en) || def.name.en },
        hint: def.hint,
        instructions: typeof hit.instructions === "string" && hit.instructions.trim() ? hit.instructions : def.instructions
      };
    }).concat(saved.filter(function (s) {
      return s && s.id && !DEFAULTS.some(function (d) { return d.id === s.id; });
    }));
  }

  function save(list) {
    try {
      localStorage.setItem(LS_SKILLS, JSON.stringify(list.map(function (s) {
        return { id: s.id, name: s.name, instructions: s.instructions };
      })));
      return true;
    } catch (e) { return false; }
  }

  global.Skills = {
    DEFAULTS: DEFAULTS,
    load: load,
    save: save,
    reset: function () { try { localStorage.removeItem(LS_SKILLS); } catch (e) {} return clone(DEFAULTS); }
  };
})(window);
