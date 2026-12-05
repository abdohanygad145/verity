/* ============================================================
   app.js — واجهة الشات: محادثات، مرفقات، مهارات، صوت، إرسال
   كل حاجة محلية في المتصفح. مفيش سيرفر، ومفيش أسماء مزوّدين
   أو موديلات ظاهرة في أي مكان في الواجهة.
   ============================================================ */
(function () {
  "use strict";

  var localStorage=window.VerityStorage?window.VerityStorage.store:window.localStorage;
  var P = window.Providers;
  var R = window.Router;
  var F = window.Files;

  /* ---------- التخزين ---------- */
  var LS_SETTINGS = (window.verityStorageKey||function(x){return x;})("zill.settings.v2");
  var LS_CHATS = (window.verityStorageKey||function(x){return x;})("zill.chats.v1");
  var LS_UI = (window.verityStorageKey||function(x){return x;})("zill.ui.v1");
  var LS_MEMORY = (window.verityStorageKey||function(x){return x;})("zill.memory.v1");
  var LS_VAULT = (window.verityStorageKey||function(x){return x;})("verity.keys.encrypted.v1");
  var migratedLegacyKeys = false;
  var hydrationJobs = [], hydrating = true;

  var DEFAULT_SETTINGS = {
    keys: (function () {
      var k = {};
      Object.keys(P.registry).forEach(function (id) { k[id] = ""; });
      k.search = "";
      return k;
    })(),
    temperature: 0.7,
    maxTokens: 4096,
    brand: "Verity",
    persona: "",
    showSources: true
  };

  // خانات المفاتيح: تسميات محايدة عن قصد (أرقام بس، مفيش أسماء مزوّدين)
  var AR_NUM = ["١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
  var KEY_HINTS = {
    gemini: {
      ar: "من Google AI Studio، مجاني. الأساسي: بيفتح قراءة الصور والبحث.",
      en: "From Google AI Studio, free. Primary: unlocks images and search."
    },
    groq: {
      ar: "من Groq Console، مجاني بحد يومي. سريع للأسئلة القصيرة.",
      en: "From Groq Console, free with a daily cap. Fast for short questions."
    },
    cloudflare: {
      ar: "من Cloudflare Workers AI، مجاني. الصق ACCOUNT_ID والمفتاح مع بعض.",
      en: "From Cloudflare Workers AI, free. Paste ACCOUNT_ID and the token together."
    },
    zai: {
      ar: "من Z.ai، فيه طبقة مجانية.",
      en: "From Z.ai, has a free tier."
    },
    nvidia: {
      ar: "من NVIDIA NIM، مجاني للتجربة.",
      en: "From NVIDIA NIM, free trial."
    },
    grok: {
      ar: "من xAI، مدفوع برصيد مسبق. اختياري.",
      en: "From xAI, paid with prepaid credit. Optional."
    },
    openrouter: {
      ar: "من OpenRouter، موديلات مجانية محدودة. آخر اختيار.",
      en: "From OpenRouter, limited free models. Last resort."
    }
  };

  var KEY_SLOTS = Object.keys(P.registry)
    .map(function (id) { return P.get(id); })
    .sort(function (a, b) { return (a.keyField || 99) - (b.keyField || 99); })
    .map(function (p) {
      var n = p.keyField || 0;
      return {
        id: p.id,
        hint: KEY_HINTS[p.id] || null,
        label: {
          ar: "المفتاح " + (AR_NUM[n - 1] || n) + (n === 1 ? " — الأساسي" : ""),
          en: "Key " + n + (n === 1 ? " — primary" : "")
        }
      };
    });

  var MAX_FILES = 4;
  var MAX_FILE_BYTES = 20 * 1024 * 1024;
  var PERSIST_TEXT_CHARS = 8000;

  /* ---------- النصوص ---------- */
  var I18N = {
    ar: {
      dir: "rtl",
      newChat: "محادثة جديدة",
      history: "المحادثات",
      settings: "الإعدادات",
      skills: "المهارات",
      emptyTitle: "إزاي أقدر أساعدك؟",
      emptySub: "ارفع محاضرة أو صور سلايدات، واختار مهارة تذاكر بيها.",
      placeholder: "اسأل Verity…",
      inputLabel: "رسالتك",
      send: "إرسال",
      stop: "إيقاف",
      close: "إغلاق",
      menu: "القائمة",
      theme: "تبديل الوضع الليلي",
      statusReady: "جاهز",
      statusThinking: "بيفكر…",
      statusEmpty: "محتاج مفتاح",
      memory: "الذاكرة",
      reasoning: "طريقة التفكير",
      thoughtFor: "فكر لمدة",
      thinkingStep: "بيفكر…",
      reasonPlan: "الخطة",
      reasonDraft: "المسودة",
      deviceSettings: "تحسين أداء الجهاز",
      deepMode: "تفكير عميق",
      deepHint: "تفكير أعمق: تخطيط، مسودة، مراجعة — بياخد وقت أطول",
      budgetLeft: "متاح النهاردة: ",
      memoryHelp: "الحاجات اللي بتتحفظ هنا بتتحقن في كل محادثة جديدة. عدّلها أو امسحها في أي وقت. تقدر كمان تقول «احفظ ده» أو «افتكر إن …» في الشات.",
      memoryPlaceholder: "اكتب حاجة تحب تفتكرها…",
      memoryEmpty: "الذاكرة فاضية. أي حاجة تقول عليها «احفظ ده» هتظهر هنا.",
      memorySaved: "الذاكرة اتحفظت",
      savedToMemory: "اتحفظت في الذاكرة",
      factSaved: "اتحفظت في الذاكرة",
      add: "إضافة",
      clearAll: "امسح الكل",
      confirmClear: "تمسح كل الذاكرة؟",
      memoryCleared: "الذاكرة اتمسحت",
      privacyTitle: "البيانات والخصوصية",
      privacyBody: "في النسخة السحابية، المحادثات والذاكرة محفوظة في خزنة محلية مشفرة عند تفعيلها، أو في ذاكرة الجلسة فقط. نسخة GitHub Pages القديمة غير مشفرة. الطلبات ومحتوى الملفات قد تُرسل لمزود النموذج أو خادم الضيوف، واستعلامات البحث لمحرك البحث. لا ترفع بيانات مرضى قابلة للتعريف.",
      keysTitle: "المفاتيح",
      keysHelp: "حط أي مفتاح عندك في أي خانة، والتطبيق بيحفظه في مكانه الصح لوحده. المفتاح الأول هو الأساسي، والباقي اختياري — التطبيق بيستخدم اللي متاح.",
      keyWarn: "المفاتيح في الذاكرة أثناء الجلسة فقط افتراضيًا؛ يمكنك حفظها في خزنة مشفرة اختيارية.",
      keySaved: "متسجل",
      keyEmpty: "فاضي",
      keyMoved: "المفتاح ده اتحفظ في خانته الصح.",
      advanced: "إعدادات متقدمة",
      temperature: "الحرارة (temperature)",
      maxTokens: "أقصى طول للرد",
      brand: "اسم الأيجنت على الشاشة",
      persona: "تعليمات إضافية للنموذج (اختياري)",
      test: "اختبار المفاتيح",
      save: "حفظ",
      resetDefaults: "استرجاع الافتراضي",
      hint: "Enter للإرسال · Shift+Enter لسطر جديد · الملفات بتتقرا على جهازك",
      noKey: "لسه مفيش مفتاح. افتح الإعدادات وحط مفتاح واحد على الأقل.",
      noChats: "لسه مفيش محادثات. أول رسالة هتظهر هنا.",
      copy: "نسخ",
      copied: "اتنسخ",
      searchedWeb: "بحثت على الويب",
      retry: "حاول تاني",
      confirmDelete: "تمسح المحادثة دي؟",
      deleted: "اتمسحت",
      needText: "اكتب أو الصق النص الأول، بعدين دوس الأداة.",
      testing: "بختبر…",
      testOk: "تمام، فيه مفتاح شغّال ✓",
      testFail: "مفيش مفتاح رد. راجع المفاتيح وجرب تاني.",
      saved: "اتحفظ",
      assistant: "المساعد",
      attach: "إرفاق ملف",
      attachHint: "PDF أو DOCX أو TXT أو صورة",
      reading: "بيقرا…",
      removeFile: "شيل المرفق",
      fileUnsupported: "نوع الملف ده مش مدعوم. جرّب PDF أو DOCX أو TXT أو صورة.",
      fileOldDoc: "ملف .doc القديم مش مدعوم. حوّله DOCX أو PDF الأول.",
      fileBig: "الملف كبير أوي. الحد ٢٠ ميجا.",
      fileFail: "مش قادر أقرا الملف ده.",
      tooManyFiles: "أقصى ٤ مرفقات في الرسالة.",
      pdfScan: "PDF سكان — هيتقرا كصورة",
      attachments: "المرفقات",
      defaultAttachPrompt: "اقرا المرفق ده وقوللي المهم فيه.",
      skillsPicker: "مهارة",
      skillsHelp: "المهارات تعليمات جاهزة بتتحقن في الطلب. عدّل أي واحدة زي ما تحب، والتعديل بيتحفظ على جهازك.",
      noSkill: "بدون مهارة",
      skillsSaved: "المهارات اتحفظت",
      skillsReset: "رجعت للافتراضي",
      readAloud: "قراءة الردود بصوت",
      speak: "اسمع الرد",
      stopSpeak: "إيقاف الصوت",
      readOn: "الصوت شغال",
      readOff: "الصوت مقفول",
      voiceUnsupported: "المتصفح ده مش بيدعم القراءة الصوتية.",
      errNoKey: "مفيش مفتاح محفوظ. افتح الإعدادات وحط مفتاحك.",
      errBusy: "كل المحاولات فشلت دلوقتي. استنى شوية وجرب تاني.",
      errToolong: "المستند طويل على المفاتيح المتاحة. قسّم الملف أو حط مفتاح تاني من الإعدادات.",
      errNetwork: "مفيش اتصال، أو المتصفح رفض الطلب (CORS). جرّب تفتح الصفحة من سيرفر محلي — الطريقة في README.",
      errEmpty: "الرد رجع فاضي. جرّب تاني.",
      errBlocked: "مش قادر يرد على الطلب ده.",
      errVision: "المفاتيح المتاحة مش بتقرا صور. حط مفتاح بيقرا صور وجرب تاني.",
      errUnknown: "حصل خطأ. جرّب تاني.",
      openSettings: "افتح الإعدادات",
      tools: { summarize: "تلخيص", quiz: "أسئلة مراجعة", explain: "اشرح نقطة", table: "حوّل لجدول" }
    },
    en: {
      dir: "ltr",
      newChat: "New chat",
      history: "Chats",
      settings: "Settings",
      skills: "Skills",
      emptyTitle: "How can I help?",
      emptySub: "Upload a lecture or slide photos, then pick a skill to study with.",
      placeholder: "Ask Verity…",
      inputLabel: "Your message",
      send: "Send",
      stop: "Stop",
      close: "Close",
      menu: "Menu",
      theme: "Toggle dark mode",
      statusReady: "Ready",
      statusThinking: "Thinking…",
      statusEmpty: "Add a key",
      memory: "Memory",
      reasoning: "Reasoning",
      thoughtFor: "Thought for",
      thinkingStep: "Thinking…",
      reasonPlan: "Plan",
      reasonDraft: "Draft",
      deviceSettings: "Device optimization",
      deepMode: "Deep think",
      deepHint: "Deeper thinking: plan, draft, review — takes longer",
      budgetLeft: "Left today: ",
      memoryHelp: "Everything saved here is added to every new conversation. Edit or delete it anytime. You can also just say \"save this\" or \"remember that …\" in the chat.",
      memoryPlaceholder: "Something you want remembered…",
      memoryEmpty: "Memory is empty. Say \"save this\" and it shows up here.",
      memorySaved: "Memory saved",
      savedToMemory: "Saved to memory",
      factSaved: "Saved to memory",
      add: "Add",
      clearAll: "Clear all",
      confirmClear: "Clear all memory?",
      memoryCleared: "Memory cleared",
      privacyTitle: "Data and privacy",
      privacyBody: "On the hosted workspace, chats and memory are encrypted locally when you opt into the vault; temporary sessions are memory-only. Legacy GitHub Pages storage is not encrypted. Requests and selected file content may go to model providers or the guest Worker; queries may go to search services. Never upload identifiable patient information.",
      keysTitle: "Keys",
      keysHelp: "Paste any key into any slot; the app files it in the right place. The first key is the primary one and the rest are optional — it uses whatever is available.",
      keyWarn: "Keys stay in memory for this session by default. Optional encrypted vault storage requires a passphrase.",
      keySaved: "saved",
      keyEmpty: "empty",
      keyMoved: "That key was moved to its own slot.",
      advanced: "Advanced",
      temperature: "Temperature",
      maxTokens: "Max output tokens",
      brand: "Agent name shown in the UI",
      persona: "Extra instructions for the model (optional)",
      test: "Test keys",
      save: "Save",
      resetDefaults: "Reset defaults",
      hint: "Enter to send · Shift+Enter for a new line · files are read on your device",
      noKey: "No key yet. Open settings and add at least one.",
      noChats: "No chats yet. Your first message will show up here.",
      copy: "Copy",
      copied: "Copied",
      searchedWeb: "Searched the web",
      retry: "Retry",
      confirmDelete: "Delete this chat?",
      deleted: "Deleted",
      needText: "Type or paste some text first, then use the tool.",
      testing: "Testing…",
      testOk: "Good, a key works ✓",
      testFail: "No key answered. Check them and retry.",
      saved: "Saved",
      assistant: "Assistant",
      attach: "Attach a file",
      attachHint: "PDF, DOCX, TXT or an image",
      reading: "Reading…",
      removeFile: "Remove attachment",
      fileUnsupported: "That file type isn't supported. Try PDF, DOCX, TXT or an image.",
      fileOldDoc: ".doc isn't supported. Convert it to DOCX or PDF first.",
      fileBig: "That file is too big. Limit is 20 MB.",
      fileFail: "Couldn't read that file.",
      tooManyFiles: "Up to 4 attachments per message.",
      pdfScan: "Scanned PDF — read as an image",
      attachments: "Attachments",
      defaultAttachPrompt: "Read the attachment and tell me what matters in it.",
      skillsPicker: "Skill",
      skillsHelp: "Skills are ready-made instructions injected into the request. Edit any of them; changes stay on your device.",
      noSkill: "No skill",
      skillsSaved: "Skills saved",
      skillsReset: "Reset to defaults",
      readAloud: "Read replies aloud",
      speak: "Read aloud",
      stopSpeak: "Stop reading",
      readOn: "Sound on",
      readOff: "Sound off",
      voiceUnsupported: "This browser doesn't support speech.",
      errNoKey: "No key saved. Open settings and add one.",
      errBusy: "Every attempt failed right now. Wait a moment and retry.",
      errToolong: "The document is too long for the available keys. Split the file or add another key in settings.",
      errNetwork: "No connection, or the browser blocked the request (CORS). Try opening the page from a local server — see the README.",
      errEmpty: "The reply came back empty. Retry.",
      errBlocked: "It can't answer this request.",
      errVision: "Reading an image needs a vision-capable key. Add your primary key in Settings, then send the image again.",
      errUnknown: "Something went wrong. Retry.",
      openSettings: "Open settings",
      tools: { summarize: "Summarize", quiz: "Quiz me", explain: "Explain a point", table: "Make a table" }
    }
  };

  /* ---------- الأدوات ---------- */
  var TOOLS = [
    {
      id: "summarize",
      icon: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M5 6h14M5 10h14M5 14h9M5 18h6"/></svg>',
      prompt: {
        ar: "لخّص المادة دي لطالب طب سنة تانية. اعمل: النقط الأساسية مختصرة، الأرقام والأسماء اللي لازم تتحفظ، وأي حاجة بتتشابه وبتتلخبط. خلّي الرد منظم بالعربي.\n\nالمادة:\n---\n{text}\n---",
        en: "Summarize this material for a second-year medical student. Give the key points, the numbers and names worth memorizing, and anything easily confused. Keep it organized.\n\nMaterial:\n---\n{text}\n---"
      }
    },
    {
      id: "quiz",
      icon: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M9.1 9a3 3 0 1 1 4.2 2.7c-.8.4-1.3 1.1-1.3 2"/><circle cx="12" cy="17.5" r="0.9" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="9"/></svg>',
      prompt: {
        ar: "من المادة دي اعمل ٨ أسئلة اختيار من متعدد (MCQ) لمذاكرة طب: ٤ اختيارات لكل سؤال، والإجابة الصحيحة في الآخر مع سبب سطر واحد لكل سؤال. غطّي المادة كلها.\n\nالمادة:\n---\n{text}\n---",
        en: "Turn this material into 8 multiple-choice questions for medical revision: 4 options each, then the correct answers with a one-line reason. Cover all of it.\n\nMaterial:\n---\n{text}\n---"
      }
    },
    {
      id: "explain",
      icon: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.4.3.5.8.5 1.3V16h6v-.8c0-.5.1-1 .5-1.3A6 6 0 0 0 12 3z"/></svg>',
      prompt: {
        ar: "اشرح النقطة دي لطالب طب سنة تانية ببساطة: الفكرة في سطرين، بعدها مثال سريري قصير، وبعدها الغلطة الشائعة اللي الطلبة بتقع فيها. خلّي الرد بالعربي ومختصر.\n\nالنقطة:\n---\n{text}\n---",
        en: "Explain this point simply for a second-year medical student: the idea in two lines, then a short clinical example, then the common mistake students make.\n\nPoint:\n---\n{text}\n---"
      }
    },
    {
      id: "table",
      icon: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 10h17M9.5 10v9M15 10v9"/></svg>',
      prompt: {
        ar: "حوّل المادة دي لجدول Markdown منظم: اختار أعمدة منطقية (المفهوم / التعريف أو الفرق / ملاحظة مذاكرة) وخلي كل صف مختصر. حط الجدول كامل من غير كلام زيادة.\n\nالمادة:\n---\n{text}\n---",
        en: "Turn this material into a clean Markdown table: pick sensible columns (concept / definition or difference / revision note) and keep rows short. Output the table only.\n\nMaterial:\n---\n{text}\n---"
      }
    }
  ];

  /* ---------- الحالة ---------- */
  var state = {
    settings: loadSettings(),
    ui: loadUI(),
    chats: loadChats(),
    skills: window.Skills.load(),
    memory: loadMemory(),
    activeId: null,
    activeSkillId: null,
    attachments: [],
    streaming: false,
    controller: null,
    speakingId: null,
    draft: null,
    telegram: { phone: "" }
  };

  /* ---------- عناصر الصفحة ---------- */
  var $ = function (id) { return document.getElementById(id); };
  var el = {
    html: document.documentElement,
    sidebar: $("sidebar"),
    scrim: $("scrim"),
    chatList: $("chatList"),
    messages: $("messages"),
    chat: $("chat"),
    empty: $("empty"),
    emptySkills: $("emptySkills"),
    input: $("input"),
    form: $("composerForm"),
    tools: $("tools"),
    sendBtn: $("sendBtn"),
    stopBtn: $("stopBtn"),
    imageBtn: $("imageBtn"),
    imageInput: $("imageInput"),
    selMenu: $("selMenu"),
    selCopy: $("selCopy"),
    welcome: $("welcome"),
    welcomeBtn: $("welcomeBtn"),
    onboard: $("onboard"),
    onboardLater: $("onboardLater"),
    tgPhone: $("tgPhone"),
    tgConnect: $("tgConnect"),
    tgNote: $("tgNote"),
    tgPhone2: $("tgPhone2"),
    tgConnect2: $("tgConnect2"),
    tgNote2: $("tgNote2"),
    searchKey: $("searchKey"),
    searchEye: $("searchEye"),
    searchKeyState: $("searchKeyState"),
    sourcesToggle: $("sourcesToggle"),
    callsNote: $("callsNote"),
    pasteKey: $("pasteKey"),
    pasteKeySave: $("pasteKeySave"),
    pasteKeyNote: $("pasteKeyNote"),
    tgQuiet: $("tgQuiet"),
    tgCard: $("tgCard"),
    tgRow2: $("tgRow2"),
    tgHelp2: $("tgHelp2"),
    emptyBrand: $("emptyBrand"),
    deepBtn: $("deepBtn"),
    budgetChip: $("budgetChip"),
    hint: $("hint"),
    statusDot: $("statusDot"),
    statusText: $("statusText"),
    brandName: $("brandName"),
    toast: $("toast"),
    attachBtn: $("attachBtn"),
    attachStrip: $("attachStrip"),
    fileInput: $("fileInput"),
    skillBtn: $("skillBtn"),
    skillBtnText: $("skillBtnText"),
    skillActive: $("skillActive"),
    skillPicker: $("skillPicker"),
    voiceBtn: $("voiceBtn"),
    modal: $("settingsModal"),
    keyList: $("keyList"),
    tempInput: $("tempInput"),
    maxTokensInput: $("maxTokensInput"),
    brandInput: $("brandInput"),
    personaInput: $("personaInput"),
    testBtn: $("testBtn"),
    saveBtn: $("saveBtn"),
    settingsStatus: $("settingsStatus"),
    skillsModal: $("skillsModal"),
    skillsEditor: $("skillsEditor"),
    skillsSave: $("skillsSave"),
    skillsReset: $("skillsReset"),
    skillsStatus: $("skillsStatus"),
    memoryModal: $("memoryModal"),
    memoryList: $("memoryList"),
    memoryInput: $("memoryInput"),
    memoryAdd: $("memoryAdd"),
    memoryClear: $("memoryClear"),
    memorySave: $("memorySave"),
    memoryStatus: $("memoryStatus")
  };

  /* ============================================================
     التخزين
     ============================================================ */
  function readJSON(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var val = JSON.parse(raw);
      return val == null ? fallback : val;
    } catch (e) { return fallback; }
  }

  function writeJSON(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  function loadSettings() {
    var saved = readJSON(LS_SETTINGS, {}) || {};
    var out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if (saved.keys && typeof saved.keys === "object") {
      Object.keys(P.registry).forEach(function (k) { out.keys[k] = String(saved.keys[k] || ""); });
      out.keys.search = String(saved.keys.search || "");
    }
    if (saved.keys && Object.keys(saved.keys).some(function(k){return !!saved.keys[k];})) {
      migratedLegacyKeys = true;
      var clean = Object.assign({}, saved); delete clean.keys;
      if (!writeJSON(LS_SETTINGS, clean)) { try { localStorage.removeItem(LS_SETTINGS); } catch (_) {} }
    }
    out.showSources = saved.showSources !== false;
    if (typeof saved.temperature === "number") out.temperature = saved.temperature;
    if (typeof saved.maxTokens === "number") out.maxTokens = saved.maxTokens;
    if (typeof saved.brand === "string" && saved.brand.trim()) out.brand = saved.brand.trim().slice(0, 24);
    if (typeof saved.persona === "string") out.persona = saved.persona;
    return out;
  }

  function loadUI() {
    var saved = readJSON(LS_UI, {}) || {};
    return {
      lang: saved.lang === "en" ? "en" : "ar",
      theme: saved.theme === "light" ? "light" : "dark",
      readAloud: !!saved.readAloud,
      deep: !!saved.deep
    };
  }

  function loadChats() {
    var saved = readJSON(LS_CHATS, []);
    if (!Array.isArray(saved)) return [];
    var chats = saved.filter(function (c) { return c && c.id && Array.isArray(c.messages); });
    // النص الكامل محفوظ في IndexedDB، والمعاينة بس في localStorage
    chats.forEach(function (c) {
      (c.messages || []).forEach(function (m) {
        (m.attachments || []).forEach(function (a) {
          if (a && a.fullText && a.id && F.loadFullText) {
            hydrationJobs.push(F.loadFullText(a.id).then(function (t) {
              if (t) { a.text = t; a.fullText = false; }
            }).catch(function(){}));
          }
        });
      });
    });
    return chats;
  }

  // بنشيل بيانات الصور الكبيرة قبل الحفظ عشان ما نملاش الـlocalStorage
  function sanitizedChats() {
    return state.chats.map(function (c) {
      return {
        id: c.id, title: c.title, createdAt: c.createdAt, updatedAt: c.updatedAt,
        messages: c.messages.map(function (m) {
          return {
            id: m.id, role: m.role, content: m.content, tool: m.tool || null,
            skill: m.skill || null, error: m.error || null, errorText: m.errorText || "", ts: m.ts,
            savedFact: m.savedFact || null, examAnswers: m.examAnswers || null, quizAsk: !!m.quizAsk, calls: m.calls == null ? null : m.calls,
            interrupted: !!(m.interrupted || m.streaming),
            reasoning: m.reasoning ? { steps: (m.reasoning.steps || []).map(function (st) { return { kind: st.kind, text: st.kind === "plan" || st.kind === "draft" ? "" : String(st.text || "").slice(0, 2000) }; }), calls: m.reasoning.calls, ms: m.reasoning.ms, live: false } : null,
            attachments: (m.attachments || []).map(function (a) {
              return {
                id: a.id, name: a.name, kind: a.kind, mime: a.mime, size: a.size,
                pages: a.pages || null, note: a.note || null,
                pagesRead: a.pagesRead || null, truncated: !!a.truncated, lowTextPages: a.lowTextPages || 0,
                fullText: !!(a.fullText || (a.text && a.text.length > PERSIST_TEXT_CHARS)),
                text: a.text ? a.text.slice(0, PERSIST_TEXT_CHARS) : ""
              };
            })
          };
        })
      };
    });
  }

  // الذاكرة بتتقرا وتتكتب من خلال طبقة واحدة (دلوقتي localStorage، وبعدين سيرفر)
  function loadMemory() { return Agent.loadMemory(); }
  function saveMemory() { return Agent.saveMemory(state.memory); }

  function addFact(text) {
    var clean = String(text || "").trim();
    if (!clean) return null;
    var fact = { id: uid(), text: clean.slice(0, 400), ts: Date.now() };
    state.memory.unshift(fact);
    state.memory=state.memory.slice(0,300);
    saveMemory();
    renderMemory();
    return fact.id;
  }

  // كشف طلب الحفظ الطبيعي: «احفظ ده» / «افتكر إن …»
  function detectMemoryIntent(text, chat) {
    var t = String(text || "").trim();
    if (!t) return null;

    var m = /^(?:احفظ|احفظي|سجّل|سجل|خزّن|افتكر|افتكّر|خلي بالك)\s*(?:ده|دا|كده|كدا|إن|ان)?\s*[:：]?\s*([\s\S]*)$/i.exec(t);
    var m2 = /(?:افتكر|افتكّر|خلي بالك)\s+(?:إن|ان)\s+([\s\S]+)/i.exec(t);
    var fact = "";

    if (m) fact = (m[1] || "").trim();
    if (!fact && m2) fact = (m2[1] || "").trim();

    if (!m && !m2) {
      var en = /^(?:remember|save)\s+(?:that\s+)?([\s\S]+)$/i.exec(t);
      if (!en) return null;
      fact = (en[1] || "").trim();
    }

    if (fact.length > 2) return { fact: fact };

    // «احفظ ده» بس → بنحفظ آخر رد
    if (chat) {
      for (var i = chat.messages.length - 1; i >= 0; i--) {
        var msg = chat.messages[i];
        if (msg.role === "assistant" && msg.content) return { fact: msg.content.slice(0, 500) };
      }
    }
    return { fact: "" };
  }

  var saveTimer = null;
  function flushChats() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!writeJSON(LS_CHATS, sanitizedChats())) toast(state.ui.lang === "ar" ? "تعذّر حفظ المحادثات على الجهاز. احتفظ بنسخة من الردود المهمة." : "Chat storage failed. Copy important replies before leaving.");
  }
  function saveChats() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushChats, 250);
  }
  function saveSettings() { var clean = Object.assign({}, state.settings); delete clean.keys; if (!writeJSON(LS_SETTINGS, clean)) toast(state.ui.lang === "ar" ? "تعذّر حفظ الإعدادات." : "Settings could not be saved."); }
  function saveUI() { writeJSON(LS_UI, state.ui); }

  /* ============================================================
     أدوات صغيرة
     ============================================================ */
  function t(key) {
    var dict = I18N[state.ui.lang] || I18N.ar;
    if (dict[key] != null) return dict[key];
    return I18N.ar[key] != null ? I18N.ar[key] : key;
  }

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

  var toastTimer = null;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.hidden = true; }, 2800);
  }

  function cloudModelAvailable(){return !!(window.Server&&Server.advanced&&Server.advanced());}
  function hasAnyKey() {
    if(document.documentElement.hasAttribute("data-account-scope"))return cloudModelAvailable();
    return cloudModelAvailable() || Object.keys(state.settings.keys).some(function (k) {
      if (k === "search") return false;
      return (state.settings.keys[k] || "").trim();
    });
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ============================================================
     ماركداون مبسّط وآمن
     ============================================================ */
  var AR_LETTER = /[\u0621-\u064A]/g;
  var LA_LETTER = /[A-Za-z]/g;

  // اتجاه السطر من محتواه: عربي لو نسبة حروفه معتبرة، وإلا لاتيني
  function blockDir(text) {
    var t = String(text || "");
    var ar = (t.match(AR_LETTER) || []).length;
    var la = (t.match(LA_LETTER) || []).length;
    if (!ar) return "ltr";
    if (!la) return "rtl";
    var first=t.match(/[\u0621-\u064A A-Za-z]/g)||[];
    var leading=first.find(function(c){return c!==" ";})||"";
    return /[\u0621-\u064A]/.test(leading)||ar/(ar+la)>=0.3 ? "rtl" : "ltr";
  }

  // السهم في سطر عربي ملتبس (بيتقلب مع البيدي)، فبينكتب بالكلام
  function fixArrows(s) { return s; }

  // التطويل الزخرفي في «الـ preload» بيطلع مربع تقيل في الخط، فبيتشال للعرض بس
  function dropTatweel(s) {
    return String(s).replace(/([\u0621-\u064A])[\u0640]+(?=\s|$)/g, "$1");
  }

  function inlineMd(s) {
    // Work on escaped text. Code spans and links are handled before emphasis so
    // scientific notation, markdown symbols in code, and URLs stay unchanged.
    function emphasis(x) {
      return x.replace(/\*\*([^*\n]+)\*\*/g,"<strong>$1</strong>")
        .replace(/(^|[\s(])\*([^*\n]+)\*/g,"$1<em>$2</em>")
        .replace(/~~([^~\n]+)~~/g,"<del>$1</del>");
    }
    var text=String(s),out="",last=0,m;
    var re=/\x60([^\x60\n]+)\x60|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g;
    while((m=re.exec(text))){
      out+=emphasis(text.slice(last,m.index));last=re.lastIndex;
      if(m[1]!==undefined){out+="<code dir=\"ltr\">"+m[1]+"</code>";continue;}
      var url=m[3].replace(/&amp;/g,"&");
      try{
        var parsed=new URL(url);
        if(!/^https?:$/.test(parsed.protocol)||parsed.username||parsed.password||/[<>"'\u0000-\u0020]/.test(url))throw Error("Unsafe URL");
        out+='<a href="'+escapeHtml(parsed.href)+'" target="_blank" rel="noopener noreferrer">'+emphasis(m[2])+"</a>";
      }catch(_){out+=emphasis(m[2]);}
    }
    return out+emphasis(text.slice(last));
  }

  // Never rewrite scientific symbols or guess the semantic direction of a formula.
  // Native bidirectional layout plus per-block direction preserves the original text.
  function fixBidi(root) {
    if(!root||!root.querySelectorAll)return;
    root.querySelectorAll("p,h1,h2,h3,h4,h5,h6,li,th,td,blockquote,pre,code").forEach(function(node){
      if(node.matches("pre,code")){node.setAttribute("dir","ltr");return;}
      if(node.closest(".vw,.exam-widget"))return;
      node.setAttribute("dir",blockDir(node.textContent));
    });
  }

  function renderAnswer(root, content, streaming, msg) {
    if (!window.VerityVisuals) { root.innerHTML = renderMarkdown(content); fixBidi(root); return; }
    root.textContent = "";
    var widgetIndex = 0;
    window.VerityVisuals.segments(content, streaming).forEach(function (part) {
      if (part.widget) {
        var index = widgetIndex++;
        if (!streaming) {
          var ctx = {};
          if (part.widget.type === "exam" && msg) {
            msg.examAnswers = msg.examAnswers || {};
            ctx.answers = msg.examAnswers[index] || (msg.examAnswers[index] = {});
            ctx.onChange = function () { flushChats(); };
            ctx.onAsk = function (prompt) {
              if (state.streaming) { toast(state.ui.lang === "ar" ? "انتظر انتهاء الرد الحالي." : "Wait for the current reply."); return; }
              if (el.input.value.trim() || state.attachments.length) { toast(state.ui.lang === "ar" ? "احفظ المسودة الحالية أولاً." : "Finish your current draft first."); return; }
              send(prompt, null, true, { quizAsk: true });
            };
          }
          root.appendChild(window.VerityVisuals.render(document, part.widget, state.ui.lang, ctx));
        }
      } else if (part.text.trim()) {
        var block = document.createElement("div");
        block.className = "answer-prose";
        block.innerHTML = renderMarkdown(part.text);
        fixBidi(block);
        root.appendChild(block);
      }
    });
  }

  function renderMarkdown(src) {
    var text = String(src == null ? "" : src).replace(/\r\n?/g,"\n");
    var html = "";
    var segments = text.split(/```/);
    for (var s = 0; s < segments.length; s++) {
      var chunk = segments[s];
      if (s % 2 === 1) {
        var firstBreak = chunk.indexOf("\n");
        var code = firstBreak === -1 ? chunk : chunk.slice(firstBreak + 1);
        html += "<pre><code>" + escapeHtml(code.replace(/\n$/, "")) + "</code></pre>";
      } else {
        html += renderBlocks(escapeHtml(chunk));
      }
    }
    return html;
  }

  function renderBlocks(escaped) {
    var lines=escaped.replace(/\r\n?/g,"\n").split("\n"),out=[],i=0;
    var heading=/^\s{0,3}(#{1,6})\s+(.+)$/,rule=/^\s*([-*_])\1{2,}\s*$/,quote=/^\s*&gt;\s?/,list=/^([ \t]*)([-*+]|[\d\u0660-\u0669\u06f0-\u06f9]+[.)])\s+(.+)$/;
    function sep(line){return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line||"");}
    function isTable(at){return (lines[at]||"").includes("|")&&sep(lines[at+1]);}
    function cells(line){return line.trim().replace(/^\|/,"").replace(/\|$/,"").split("|").map(function(c){return c.trim();});}
    function attr(text){return ' dir="'+blockDir(text)+'"';}
    function num(s){return Number(s.replace(/[\u0660-\u0669\u06f0-\u06f9]/g,function(c){return String(c.charCodeAt(0)%16);}).replace(/[.)]$/,""))||1;}
    function indent(m){return m[1].replace(/\t/g,"    ").length;}
    function ordered(m){return /[.)]$/.test(m[2]);}
    function renderList(depth){
      var first=list.exec(lines[i]);if(!first)return "";
      var base=indent(first),ol=ordered(first),tag=ol?"ol":"ul",items=[],direction=[];
      while(i<lines.length){
        var m=list.exec(lines[i]);if(!m||indent(m)!==base||ordered(m)!==ol)break;
        var content=m[3];direction.push(content);i++;
        var body=inlineMd(content);
        while(i<lines.length){
          var child=list.exec(lines[i]);
          if(child&&indent(child)>base&&depth<5){body+=renderList(depth+1);continue;}
          if(!child&&lines[i].trim()&&/^[ \t]+/.test(lines[i])&&lines[i].match(/^[ \t]*/)[0].length>base&&!heading.test(lines[i])&&!rule.test(lines[i])&&!quote.test(lines[i])&&!isTable(i)){body+="<br>"+inlineMd(lines[i].trim());i++;continue;}
          break;
        }
        items.push("<li"+attr(content)+">"+body+"</li>");
      }
      return "<"+tag+attr(direction.join(" "))+(ol?' start="'+Math.min(num(first[2]),999999)+'"':"")+">"+items.join("")+"</"+tag+">";
    }
    function boundary(at){var l=lines[at]||"";return heading.test(l)||rule.test(l)||quote.test(l)||list.test(l)||isTable(at);}
    while(i<lines.length){
      var line=lines[i],h=heading.exec(line);
      if(!line.trim()){i++;continue;}
      if(h){var level=Math.min(h[1].length+1,4);out.push("<h"+level+attr(h[2])+">"+inlineMd(h[2].replace(/\s+#+\s*$/,""))+"</h"+level+">");i++;continue;}
      if(rule.test(line)){out.push("<hr>");i++;continue;}
      if(isTable(i)){
        var head=cells(line);i+=2;var rows=[];
        while(i<lines.length&&lines[i].includes("|")&&lines[i].trim()&&!boundary(i)){rows.push(cells(lines[i++]));}
        var thead="<thead><tr>"+head.map(function(c){return '<th scope="col"'+attr(c)+">"+inlineMd(c)+"</th>";}).join("")+"</tr></thead>";
        var tbody="<tbody>"+rows.map(function(r){return "<tr>"+head.map(function(_,ci){var c=r[ci]||"";return "<td"+attr(c)+">"+inlineMd(c)+"</td>";}).join("")+"</tr>";}).join("")+"</tbody>";
        out.push('<div class="answer-table-scroll" tabindex="0"><table'+attr(head.join(" "))+">"+thead+tbody+"</table></div>");continue;
      }
      if(quote.test(line)){
        var q=[];while(i<lines.length&&quote.test(lines[i]))q.push(lines[i++].replace(quote,""));
        out.push("<blockquote"+attr(q.join(" "))+">"+q.map(inlineMd).join("<br>")+"</blockquote>");continue;
      }
      if(list.test(line)){out.push(renderList(0));continue;}
      var para=[line];i++;
      while(i<lines.length&&lines[i].trim()&&!boundary(i))para.push(lines[i++]);
      out.push("<p"+attr(para.join(" "))+">"+para.map(inlineMd).join("<br>")+"</p>");
    }
    return out.join("");
  }

  /* ============================================================
     i18n
     ============================================================ */
  function applyI18n() {
    var dict = I18N[state.ui.lang] || I18N.ar;
    el.html.lang = state.ui.lang;
    el.html.dir = dict.dir;

    document.querySelectorAll("[data-i18n]").forEach(function (node) {
      var k = node.getAttribute("data-i18n");
      if (dict[k] != null) node.textContent = dict[k];
    });
    document.querySelectorAll("[data-i18n-ph]").forEach(function (node) {
      var k = node.getAttribute("data-i18n-ph");
      if (dict[k] != null) node.setAttribute("placeholder", dict[k]);
    });
    document.querySelectorAll("[data-i18n-aria]").forEach(function (node) {
      var k = node.getAttribute("data-i18n-aria");
      if (dict[k] != null) node.setAttribute("aria-label", dict[k]);
    });

    el.hint.textContent = dict.hint;
    el.brandName.textContent = state.settings.brand || "Verity";
    if (el.emptyBrand) el.emptyBrand.textContent = state.settings.brand || "Verity";
    document.title = state.settings.brand || "Verity";

    renderTools();
    renderSkillCards();
    renderChatList();
    renderMessages();
    renderAttachStrip();
    renderKeySlots();
    renderSkillButton();
    renderMemory();
    updateVoiceButton();
    updateStatus(state.streaming ? "thinking" : (hasAnyKey() ? "ready" : "empty"));
    updateSendState();
  }

  /* ============================================================
     الحالة (شريط علوي محايد، مفيش أسماء موديلات)
     ============================================================ */
  function updateStatus(kind) {
    if(kind==="empty"&&document.documentElement.hasAttribute("data-account-scope")){el.statusText.textContent=window.VerityHybrid?.ready?.()?(state.ui.lang==="ar"?"جاهز":"Ready"):(state.ui.lang==="ar"?"الخدمة غير متاحة مؤقتًا":"Service temporarily unavailable");el.statusDot.dataset.state=window.VerityHybrid?.ready?.()?"ready":"empty";return;}
    var map = { ready: "statusReady", thinking: "statusThinking", empty: "statusEmpty" };
    el.statusText.textContent = t(map[kind] || "statusReady");
    el.statusDot.dataset.state = kind;
  }

  /* ============================================================
     الأدوات
     ============================================================ */
  function toolButton(tool, cls) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.setAttribute("data-tool", tool.id);
    var label = t("tools")[tool.id];
    b.innerHTML = tool.icon + "<span>" + label + "</span>";
    b.title = label;
    b.setAttribute("aria-label", label);
    b.addEventListener("click", function () { runTool(tool.id); });
    return b;
  }

  function renderTools() {
    el.tools.innerHTML = "";
    TOOLS.forEach(function (tool) { el.tools.appendChild(toolButton(tool, "tool-btn")); });
  }

  /* ============================================================
     المهارات: البطاقات، الزر، القائمة، شاشة التعديل
     ============================================================ */
  function skillById(id) {
    return state.skills.filter(function (s) { return s.id === id; })[0] || null;
  }

  var STARTERS = {
    study: ["اشرحلي الفرق بين preload و afterload", "لخّصلي محاضرة القلب في ١٠ نقط", "اسألني ٥ أسئلة على اللي ذاكرته"],
    research: ["ابحث عن أحدث guideline للضغط العالي", "قارن بين metformin و SGLT2 inhibitors", "هاتلي مصادر عن physiology of exercise"],
    flashcards: ["اعمللي ١٠ فلاش كاردز على الـ cardiac cycle", "حوّل المحاضرة دي لكروت سؤال وجواب", "اعمل كروت على الأدوية المضادة للالتهاب"],
    exam: ["امتحنّي ١٥ سؤال MCQ على الفسيولوجي", "اعمل امتحان مقالي على الكلى", "امتحنّي على المحاضرة اللي رفعتها"],
    myfiles: ["لخّص الملف اللي رفعته", "استخرج أهم ١٠ تعريفات من المحاضرة", "إيه الأسئلة المتوقعة من الملف ده؟"],
    clinical: ["حالة: ألم صدر، ابدأ بالـ differential", "إيه الـ red flags في الحالة دي؟", "اشرح approach للـ chest pain"]
  };

  function renderSkillCards() {
    el.emptySkills.innerHTML = "";
    var id = state.activeSkillId || "study";
    var list = STARTERS[id] || STARTERS.study;
    list.forEach(function (text) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "starter";
      b.textContent = text;
      b.addEventListener("click", function () {
        el.input.value = text;
        el.input.dispatchEvent(new Event("input"));
        el.input.focus();
      });
      el.emptySkills.appendChild(b);
    });
  }

  function renderSkillButton() {
    var skill = state.activeSkillId ? skillById(state.activeSkillId) : null;
    if (skill) {
      el.skillBtn.classList.add("is-on");
      el.skillBtnText.hidden = true;
      el.skillActive.hidden = false;
      el.skillActive.textContent = skill.name[state.ui.lang] || skill.name.ar;
    } else {
      el.skillBtn.classList.remove("is-on");
      el.skillBtnText.hidden = false;
      el.skillActive.hidden = true;
    }
  }

  function setActiveSkill(id) {
    state.activeSkillId = state.activeSkillId === id ? null : id;
    renderSkillButton();
    closeSkillPicker();
  }

  function renderSkillPicker() {
    el.skillPicker.innerHTML = "";

    var none = document.createElement("button");
    none.type = "button";
    none.className = "popover__item" + (state.activeSkillId ? "" : " is-on");
    none.textContent = t("noSkill");
    none.addEventListener("click", function () { state.activeSkillId = null; renderSkillButton(); closeSkillPicker(); });
    el.skillPicker.appendChild(none);

    state.skills.forEach(function (skill) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "popover__item" + (state.activeSkillId === skill.id ? " is-on" : "");
      b.innerHTML = '<span class="popover__icon">' + skill.icon + "</span>" +
        "<span>" + escapeHtml(skill.name[state.ui.lang] || skill.name.ar) + "</span>";
      b.addEventListener("click", function () {
        state.activeSkillId = skill.id;
        renderSkillButton();
        closeSkillPicker();
        el.input.focus();
      });
      el.skillPicker.appendChild(b);
    });

    var edit = document.createElement("button");
    edit.type = "button";
    edit.className = "popover__item popover__item--muted";
    edit.textContent = t("skills") + "…";
    edit.addEventListener("click", function () { closeSkillPicker(); openSkills(); });
    el.skillPicker.appendChild(edit);
  }

  function openSkillPicker() {
    renderSkillPicker();
    el.skillPicker.hidden = false;
    el.skillBtn.setAttribute("aria-expanded", "true");
  }
  function closeSkillPicker() {
    el.skillPicker.hidden = true;
    el.skillBtn.setAttribute("aria-expanded", "false");
  }

  function openSkills() {
    el.skillsEditor.innerHTML = "";
    state.skills.forEach(function (skill) {
      var wrap = document.createElement("div");
      wrap.className = "skill-edit";
      wrap.dataset.id = skill.id;

      var head = document.createElement("div");
      head.className = "skill-edit__head";
      head.innerHTML = '<span class="skill-edit__icon">' + skill.icon + "</span>";

      var name = document.createElement("input");
      name.className = "input skill-edit__name";
      name.value = skill.name[state.ui.lang] || skill.name.ar;
      name.maxLength = 32;
      head.appendChild(name);
      wrap.appendChild(head);

      var area = document.createElement("textarea");
      area.className = "input input--area skill-edit__text";
      area.rows = 5;
      area.value = skill.instructions;
      function grow() {
        area.style.height = "auto";
        area.style.height = Math.min(area.scrollHeight + 2, 360) + "px";
      }
      area.addEventListener("input", grow);
      setTimeout(grow, 0);
      wrap.appendChild(area);

      el.skillsEditor.appendChild(wrap);
    });
    el.skillsStatus.textContent = "";
    el.skillsModal.hidden = false;
  }

  function closeSkills() { el.skillsModal.hidden = true; }

  function saveSkillsFromEditor() {
    var list = [];
    el.skillsEditor.querySelectorAll(".skill-edit").forEach(function (wrap) {
      var id = wrap.dataset.id;
      var base = skillById(id);
      var nameVal = wrap.querySelector(".skill-edit__name").value.trim();
      var textVal = wrap.querySelector(".skill-edit__text").value.trim();
      list.push({
        id: id,
        icon: base.icon,
        hint: base.hint,
        name: {
          ar: state.ui.lang === "ar" ? (nameVal || base.name.ar) : base.name.ar,
          en: state.ui.lang === "en" ? (nameVal || base.name.en) : base.name.en
        },
        instructions: textVal || base.instructions
      });
    });
    state.skills = list;
    window.Skills.save(list);
    closeSkills();
    renderSkillCards();
    renderSkillButton();
    toast(t("skillsSaved"));
  }

  /* ============================================================
     المحادثات
     ============================================================ */
  function activeChat() {
    if (!state.activeId) return null;
    for (var i = 0; i < state.chats.length; i++) {
      if (state.chats[i].id === state.activeId) return state.chats[i];
    }
    return null;
  }

  function ensureChat() {
    var chat = activeChat();
    if (chat) return chat;
    chat = { id: uid(), title: "", createdAt: Date.now(), updatedAt: Date.now(), messages: [] };
    state.chats.unshift(chat);
    state.activeId = chat.id;
    return chat;
  }

  function renderChatList() {
    el.chatList.innerHTML = "";
    var sorted = state.chats.slice().sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });

    if (!sorted.length) {
      var p = document.createElement("p");
      p.className = "chat-list__empty";
      p.textContent = t("noChats");
      el.chatList.appendChild(p);
      return;
    }

    sorted.forEach(function (chat) {
      var item = document.createElement("div");
      item.className = "chat-item" + (chat.id === state.activeId ? " is-active" : "");
      item.setAttribute("role", "button");
      item.tabIndex = 0;
      item.dataset.id = chat.id;

      var title = document.createElement("span");
      title.className = "chat-item__title";
      title.textContent = chat.title || (state.ui.lang === "ar" ? "محادثة بدون عنوان" : "Untitled chat");

      var del = document.createElement("button");
      del.type = "button";
      del.className = "chat-item__del";
      del.setAttribute("aria-label", "delete");
      del.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>';
      del.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (!window.confirm(t("confirmDelete"))) return;
        if(window.VerityStorage&&window.VerityStorage.hosted&&F.removeFullText)chat.messages.forEach(function(m){(m.attachments||[]).forEach(function(a){F.removeFullText(a.id);});});
        state.chats = state.chats.filter(function (c) { return c.id !== chat.id; });
        if (state.activeId === chat.id) state.activeId = null;
        saveChats();
        renderChatList();
        renderMessages();
        toast(t("deleted"));
      });

      function open() {
        state.activeId = chat.id;
        renderChatList();
        renderMessages();
        closeSidebar();
        el.input.focus();
      }
      item.addEventListener("click", open);
      item.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); open(); }
      });

      item.appendChild(title);
      item.appendChild(del);
      el.chatList.appendChild(item);
    });
  }

  /* ============================================================
     رسم الرسائل
     ============================================================ */
  function isNearBottom() {
    return el.chat.scrollHeight - el.chat.scrollTop - el.chat.clientHeight < 140;
  }
  function scrollToBottom(force) {
    if (force || isNearBottom()) el.chat.scrollTop = el.chat.scrollHeight;
  }

  function attachmentChips(list, withRemove) {
    var wrap = document.createElement("div");
    wrap.className = "msg__files";
    (list || []).forEach(function (a) {
      var chip = document.createElement("span");
      chip.className = "file-chip file-chip--static";
      chip.innerHTML = fileIcon(a.kind) + "<span>" + escapeHtml(a.name) + "</span>" +
        (a.kind === "image" ? "" : '<span class="file-chip__meta">' + escapeHtml(String(a.pages || "")) + "</span>");
      wrap.appendChild(chip);
    });
    return wrap;
  }

  function fileIcon(kind) {
    if (kind === "image") {
      return '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.4"/><path d="M4 17l4.5-4.5 3.5 3.5 3-3L20 17"/></svg>';
    }
    return '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>';
  }

  function messageNode(msg) {
    var wrap = document.createElement("div");
    wrap.className = "msg msg--" + (msg.role === "user" ? "user" : "assistant");
    wrap.dataset.id = msg.id;

    if (msg.role === "user") {
      var body = document.createElement("div");
      body.className = "msg__body";
      body.setAttribute("dir",blockDir(msg.content||""));
      if (msg.attachments && msg.attachments.length) body.appendChild(attachmentChips(msg.attachments));
      if (msg.tool || msg.skill) {
        var inner = document.createElement("div");
        var badge = document.createElement("span");
        badge.className = "msg__tool";
        var skill = msg.skill ? skillById(msg.skill) : null;
        badge.textContent = skill
          ? (skill.name[state.ui.lang] || skill.name.ar)
          : (t("tools")[msg.tool] || msg.tool);
        inner.appendChild(badge);
        inner.appendChild(document.createTextNode(msg.content));
        body.appendChild(inner);
      } else if (msg.content) {
        var textEl = document.createElement("div");
        textEl.textContent = msg.content;
        textEl.setAttribute("dir",blockDir(msg.content));
        body.appendChild(textEl);
      }
      if (msg.savedFact) {
        var memBadge = document.createElement("span");
        memBadge.className = "msg__tool msg__tool--mem";
        memBadge.textContent = t("savedToMemory");
        body.appendChild(memBadge);
      }
      wrap.appendChild(body);
      return wrap;
    }

    var avatar = document.createElement("div");
    avatar.className = "msg__avatar";
    avatar.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M5 8h14M5 13h9M5 18h11"/></svg>';

    var main = document.createElement("div");
    main.className = "msg__main";

    var meta = document.createElement("div");
    meta.className = "msg__meta";
    var who = document.createElement("span");
    who.className = "msg__who";
    who.textContent = state.settings.brand || t("assistant");
    meta.appendChild(who);

    var bodyEl = document.createElement("div");
    bodyEl.className = "msg__body md";
    bodyEl.dataset.body = msg.id;
    if (msg.streaming && !msg.content) {
      bodyEl.innerHTML = '<span class="typing"><span></span><span></span><span></span></span>';
    } else {
      renderAnswer(bodyEl, msg.content || "", msg.streaming, msg);
    }

    main.appendChild(meta);

    if (msg.interrupted) {
      var notice = document.createElement("div");
      notice.className = "msg__error";
      notice.textContent = state.ui.lang === "ar" ? "توقف الرد قبل اكتماله." : "Response stopped before completion.";
      main.appendChild(notice);
    }
    var hasPlan = !!(msg.reasoning && ((msg.reasoning.steps || []).some(function (st) { return st.kind === "plan"; }) || msg.reasoning.plan));
    var hasSteps = !!(msg.reasoning && msg.reasoning.steps && msg.reasoning.steps.length);
    if (msg.reasoning && (hasPlan || hasSteps)) {
      var det = document.createElement("details");
      det.className = "reason";
      var sum = document.createElement("summary");
      var secs = Math.max(1, Math.round((msg.reasoning.ms || 0) / 1000));
      var firstKind = (msg.reasoning.steps && msg.reasoning.steps[0] && msg.reasoning.steps[0].kind) || "search";
      var line = msg.reasoning.live
        ? t("thinkingStep")
        : (hasPlan ? (state.ui.lang === "ar" ? "خطوات المعالجة · " : "Processing steps · ") + secs + "s" : (firstKind === "browse" ? "Opened the page" : t("searchedWeb")));
      if (!document.documentElement.hasAttribute("data-account-scope") && typeof msg.reasoning.calls === "number") line += " · " + callLabel(msg.reasoning.calls);
      sum.innerHTML = '<svg class="reason__chev" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>' +
        "<span>" + escapeHtml(line) + "</span>";
      det.appendChild(sum);
      var inner = document.createElement("div");
      inner.className = "reason__body md";
      var steps = msg.reasoning.steps || [];
      if (!steps.length) {
        if (msg.reasoning.plan) steps = steps.concat([{ kind: "plan", text: msg.reasoning.plan }]);
        if (msg.reasoning.draft) steps = steps.concat([{ kind: "draft", text: msg.reasoning.draft }]);
      }
      inner.innerHTML = steps.map(function (st) {
        var label = st.kind === "plan" ? t("reasonPlan")
          : (st.kind === "draft" ? t("reasonDraft")
          : (st.kind === "search" ? t("searchedWeb")
          : (st.kind === "browse" ? "Opened the page" : (st.kind === "review" ? (state.ui.lang === "ar" ? "مراجعة الأدلة" : "Evidence review") : ""))));
        var cls = "reason__step" + (st.kind === "search" || st.kind === "browse" || st.kind === "review" ? " reason__step--search" : "");
        return '<div class="' + cls + '"><span class="reason__label">' + escapeHtml(label) + '</span><div class="reason__text">' +
          escapeHtml(st.kind === "plan" ? (state.ui.lang === "ar" ? "تم إعداد خطة للإجابة." : "An answer plan was generated.") : st.kind === "draft" ? (state.ui.lang === "ar" ? "تم إعداد مسودة." : "A draft was generated.") : (st.text || "")) + "</div></div>";
      }).join("");
      fixBidi(inner);
      det.appendChild(inner);
      main.appendChild(det);
    }

    if (!hasPlan && !hasSteps && !msg.streaming && msg.content && typeof msg.calls === "number") {
      var callLine = document.createElement("div");
      callLine.className = "call-line";
      callLine.textContent = callLabel(msg.calls);
      main.appendChild(callLine);
    }

    main.appendChild(bodyEl);

    if (msg.error || msg.interrupted) {
      var err = document.createElement("div");
      err.className = "msg__error";
      err.textContent = msg.interrupted ? "" : (msg.errorText || errorText(msg.error));
      var retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = t("retry");
      retry.addEventListener("click", function () { retryMessage(msg.id); });
      err.appendChild(retry);
      if (!document.documentElement.hasAttribute("data-account-scope") && (msg.error === "nokey" || msg.error === "auth" || msg.error === "novision" || msg.error === "toolong")) {
        var openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.textContent = t("openSettings");
        openBtn.addEventListener("click", openSettings);
        err.appendChild(openBtn);
      }
      main.appendChild(err);
    }

    var actions = document.createElement("div");
    actions.className = "msg__actions";

    if (msg.content && !msg.streaming) {
      var copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "icon-btn";
      copyBtn.setAttribute("aria-label", t("copy"));
      copyBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
      copyBtn.addEventListener("click", function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          var plain = window.VerityVisuals ? window.VerityVisuals.plain(msg.content) : (msg.content || "");
          navigator.clipboard.writeText(plain).then(function () { toast(t("copied")); }, function () { fallbackCopy(plain); toast(t("copied")); });
        }
      });
      actions.appendChild(copyBtn);
      var report=document.createElement("button");
      report.type="button";report.className="icon-btn";report.textContent="Report";
      report.setAttribute("aria-label","Report a problem with this answer");
      report.addEventListener("click",function(){
        if(actions.querySelector(".feedback-panel"))return;
        var panel=document.createElement("div");panel.className="feedback-panel";
        var select=document.createElement("select");select.setAttribute("aria-label","Feedback category");
        [["incorrect","Incorrect answer"],["unsupported_source","Unsupported source"],["unclear","Unclear explanation"],["other","Other"]].forEach(function(pair){var option=document.createElement("option");option.value=pair[0];option.textContent=pair[1];select.appendChild(option);});
        var submit=document.createElement("button");submit.type="button";submit.className="btn btn--ghost";submit.textContent="Submit";
        var cancel=document.createElement("button");cancel.type="button";cancel.className="btn btn--ghost";cancel.textContent="Cancel";
        cancel.addEventListener("click",function(){panel.remove();});
        submit.addEventListener("click",async function(){
          var caps=window.Server&&Server.capabilities&&Server.capabilities();
          if(!caps||!caps.authenticated){toast("Cloud feedback needs sign-in; no report was sent.");return;}
          if(!confirm("Send the selected feedback category only? Your answer and files will not be sent."))return;
          submit.disabled=true;var result=await Server.cloud("/api/feedback","POST",{category:select.value});submit.disabled=false;
          if(result.ok){panel.remove();toast("Feedback category sent.");}else toast("Feedback failed; nothing confirmed.");
        });
        panel.appendChild(select);panel.appendChild(submit);panel.appendChild(cancel);actions.appendChild(panel);select.focus();
      });
      actions.appendChild(report);

      var speakBtn = document.createElement("button");
      speakBtn.type = "button";
      speakBtn.className = "icon-btn" + (state.speakingId === msg.id ? " is-on" : "");
      speakBtn.setAttribute("aria-label", t("speak"));
      speakBtn.dataset.speak = msg.id;
      speakBtn.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3L12 5v14L7 14.5H4z"/><path d="M16 8.5a5 5 0 0 1 0 7"/></svg>';
      speakBtn.addEventListener("click", function () { toggleSpeak(msg); });
      actions.appendChild(speakBtn);
    }

    main.appendChild(actions);

    wrap.appendChild(avatar);
    if (msg.attempts && msg.attempts.length) {
      var attBox = document.createElement("details");
      attBox.className = "attempts";
      var attSum = document.createElement("summary");
      attSum.textContent = "Details";
      attBox.appendChild(attSum);
      var attBody = document.createElement("div");
      attBody.className = "attempts__body";
      msg.attempts.forEach(function (a, i) {
        var row = document.createElement("div");
        row.className = "attempts__row";
        row.textContent = (i + 1) + " · " + (a.provider || "?") + " · " + (a.code || "?") + (a.status ? " · " + a.status : "");
        attBody.appendChild(row);
      });
      attBox.appendChild(attBody);
      main.appendChild(attBox);
    }

    wrap.appendChild(main);
    return wrap;
  }

  function errorText(code) {
    if(document.documentElement.hasAttribute("data-account-scope")&&["nokey","auth","model_unavailable","unavailable","user_limit","daily_limit","service_busy","service_daily_limit","providers_busy","service_paused"].includes(code))return state.ui.lang==="ar"?"الخدمة السحابية غير متاحة أو بلغت الحصة. جرّب Auto أو أعد المحاولة بعد التجديد.":"Cloud service is unavailable or at its limit. Try Auto or retry when capacity resets.";
    var map = {
      nokey: "errNoKey", auth: "errNoKey", exhausted: "errBusy",
      network: "errNetwork", empty: "errEmpty", blocked: "errBlocked",
      vision: "errVision", novision: "errVision", toolong: "errToolong"
    };
    return t(map[code] || "errUnknown");
  }

  function renderMessages() {
    var chat = activeChat();
    el.messages.innerHTML = "";
    if (!chat || !chat.messages.length) { el.empty.hidden = false; return; }
    el.empty.hidden = true;
    var frag = document.createDocumentFragment();
    chat.messages.forEach(function (m) { frag.appendChild(messageNode(m)); });
    el.messages.appendChild(frag);
    scrollToBottom(true);
  }

  function updateStreamingNode(msg) {
    var node = el.messages.querySelector('[data-body="' + msg.id + '"]');
    if (!node) { renderMessages(); return; }
    if (msg.content) renderAnswer(node, msg.content, msg.streaming, msg);
    else node.innerHTML = '<span class="typing"><span></span><span></span></span>';

  }

  /* ============================================================
     الصوت: قراءة الردود (SpeechSynthesis، مفيش أي API)
     ============================================================ */
  function plainForSpeech(md) {
    return String(window.VerityVisuals ? window.VerityVisuals.prose(md) : (md || ""))
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/[*_#>|~]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function pickVoice() {
    if (!window.speechSynthesis) return null;
    var voices = window.speechSynthesis.getVoices() || [];
    var ar = voices.filter(function (v) { return /^ar/i.test(v.lang || ""); });
    var eg = ar.filter(function (v) { return /ar[-_]EG/i.test(v.lang || ""); });
    return eg[0] || ar[0] || null;
  }

  function stopSpeak() {
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    state.speakingId = null;
    document.querySelectorAll("[data-speak]").forEach(function (b) { b.classList.remove("is-on"); });
  }

  function speak(text, msgId) {
    if (!window.speechSynthesis) { toast(t("voiceUnsupported")); return; }
    var clean = plainForSpeech(text);
    if (!clean) return;
    stopSpeak();
    var u = new SpeechSynthesisUtterance(clean.slice(0, 6000));
    var v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else { u.lang = "ar-EG"; }
    u.rate = 1;
    u.onend = function () { state.speakingId = null; };
    state.speakingId = msgId || null;
    var btn = msgId ? el.messages.querySelector('[data-speak="' + msgId + '"]') : null;
    if (btn) btn.classList.add("is-on");
    window.speechSynthesis.speak(u);
  }

  function toggleSpeak(msg) {
    if (state.speakingId === msg.id) { stopSpeak(); return; }
    speak(msg.content, msg.id);
  }

  function updateVoiceButton() {
    var on = !!state.ui.readAloud;
    el.voiceBtn.classList.toggle("is-on", on);
    el.voiceBtn.setAttribute("aria-pressed", on ? "true" : "false");
    el.voiceBtn.title = on ? t("readOn") : t("readOff");
  }

  /* ============================================================
     الإرسال
     ============================================================ */
  function applyGuestState() {
    var guest = !hasAnyKey();
    if (el.deepBtn) {
      el.deepBtn.disabled = guest && !document.documentElement.hasAttribute("data-account-scope");
      el.deepBtn.classList.toggle("is-off", el.deepBtn.disabled);
      el.deepBtn.title = guest
        ? (document.documentElement.hasAttribute("data-account-scope")?"Deep think uses cloud models; service may be unavailable.":"Deep think needs a personal key. Guests get one call per question.")
        : t("deepHint");
    }
    if (el.attachBtn) { el.attachBtn.disabled = guest; el.attachBtn.title = guest ? "Files need a personal key." : "Attach a file"; }
    if (el.imageBtn) { el.imageBtn.disabled = guest; el.imageBtn.title = guest ? "Images need a personal key." : "Attach an image"; }
    return guest;
  }

  function quotaBlock(){
    if(!window.Server||!Server.serviceRetryAt)return 0;
    var t=Math.floor(Date.now()/1000),r=Server.serviceRetryAt();
    return r>t?r:0;
  }
  function paintUsage(){
    var n=document.getElementById("usageNotice"),u=window.Server&&Server.usage&&Server.usage();
    if(!n)return;
    var ar=state.ui.lang==="ar",stop=quotaBlock(),lines=[],t=Math.floor(Date.now()/1000);
    function date(v){return v?new Date(v*1000).toLocaleString(ar?"ar-EG":"en-GB",{dateStyle:"medium",timeStyle:"short"}):"—";}
    var names=ar?{chat:"الشات",deep:"التفكير العميق",clinical:"الحالات الطبية",exam:"الامتحانات",files:"الملفات المرسلة",images:"إنشاء الصور"}:{chat:"Chat",deep:"Deep think",clinical:"Clinical",exam:"Exams",files:"Submitted files",images:"Images"};
    if(u&&u.categories)Object.keys(names).forEach(function(c){
      var x=u.categories[c];if(!x)return;
      var short=x.short.resetAt&&x.short.resetAt<=t?x.short.limit:x.short.remaining;
      var week=x.week.resetAt&&x.week.resetAt<=t?x.week.limit:x.week.remaining;
      var blocked=Math.max(short===0?x.short.resetAt||0:0,week===0?x.week.resetAt||0:0);
      lines.push(names[c]+": "+short+"/"+x.short.limit+" (5h) · "+week+"/"+x.week.limit+" (7d)"+(blocked>t?" — "+(ar?"يتجدد ":"Resets ")+date(blocked):""));
    });
    var last=window.Server&&Server.lastLimit&&Server.lastLimit();
    if(last&&last.retryAt>t&&["user_limit","file_limit"].includes(last.code))lines.push((ar?"بلغت حد ":"Limit reached: ")+(names[last.category]||last.category)+" · "+date(last.retryAt));
    if(stop)lines.push((ar?"الخدمة مشغولة أو الحصة العامة انتهت. حاول بعد: ":"Service capacity reached. Try again after: ")+date(stop));
    n.hidden=!lines.length;n.textContent=lines.join("\n");
  }
  function updateSendState() {
    var noKey = !hasAnyKey();
    var guest = applyGuestState();
    if (el.input) el.input.placeholder = !document.documentElement.hasAttribute("data-account-scope") && noKey && !(window.Server && Server.configured()) ? (state.ui.lang === "ar" ? "أضف مفتاح API للبدء" : "Add an API key to start") : t("placeholder");
    if (el.form) el.form.classList.toggle("is-nokey", !document.documentElement.hasAttribute("data-account-scope") && noKey && !(window.Server && Server.configured && Server.configured()));
    if(el.hint&&document.documentElement.hasAttribute("data-account-scope"))el.hint.textContent=state.ui.lang==="ar"?"Auto يختار طريقة الإجابة؛ Deep think للتحليل المتعمق.":"Auto selects the answer strategy; Deep think for advanced analysis.";
    else if (el.hint && guest) el.hint.textContent = window.Server && Server.configured() ? "Guest mode: limited answers, no files. Sign in when available or add a personal key." : "Sign in when available or add a personal model key in Settings.";
    else if (el.hint && cloudModelAvailable()) el.hint.textContent = "Signed-in model access · server quotas apply · avoid identifiable patient data.";
    else if (el.hint) el.hint.textContent = t("hint");
    var hasText = el.input.value.trim().length > 0;
    var hasFiles = state.attachments.length > 0;
    paintUsage();
    el.sendBtn.disabled = hydrating || state.streaming || (!hasText && !hasFiles) || state.attachments.some(function (a) { return a.kind === "pending"; });
    el.stopBtn.hidden = !state.streaming;
    el.input.setAttribute("aria-busy", state.streaming ? "true" : "false");
  }

  function requestMessages(chat) {
    var list = chat.messages.filter(function (m) {
      return m.role === "user" || (m.role === "assistant" && m.content && !m.error && !m.interrupted);
    }).slice(-32);

    return list.map(function (m) {
      var content = m.content || "";
      if (m.role === "assistant" && window.VerityVisuals && window.VerityVisuals.segments(content).some(function(p){return p.widget && p.widget.type === "exam";})) content = window.VerityVisuals.prose(content) + "\n[Interactive exam displayed; use the explicitly supplied question when tutoring.]";
      if (m.role === "user" && m.tool) {
        var tool = TOOLS.filter(function (x) { return x.id === m.tool; })[0];
        if (tool) content = tool.prompt[state.ui.lang].replace("{text}", content);
      }
      return {
        role: m.role,
        content: content,
        attachments: (m.attachments || []).map(function (a) {
          return { name: a.name, kind: a.kind, text: a.text || "", dataUrl: a.dataUrl, extraImages: a.extraImages, truncated: a.truncated, fullText: a.fullText, lowTextPages: a.lowTextPages };
        })
      };
    });
  }

  function send(text, toolId, retrying, opts) {
    opts = opts || {};
    // Allow the hybrid router to handle a cloud quota or temporary outage. The server enforces cloud quotas.
    if (hydrating) { toast("Restoring saved attachments. Try again shortly."); return; }
    if (state.streaming) return;
    if (state.attachments.some(function (a) { return a.kind === "pending"; })) { toast(state.ui.lang === "ar" ? "انتظر انتهاء قراءة الملفات." : "Wait for files to finish processing."); return; }
    var atts = state.attachments.slice();
    text = (text || "").trim();
    if (!text && !atts.length) return;

    var promptText = text || t("defaultAttachPrompt");
    var chat = ensureChat();

    if(!retrying&&window.VerityLearning&&lsGet((window.verityStorageKey||function(x){return x;})("verity.learning.optin"))==="1"){
      var learned=VerityLearning.detect(promptText);if(learned.length){state.memory=VerityLearning.update(state.memory,promptText);saveMemory();toast(state.ui.lang==="ar"?"اتحفظ تفضيلك في الذاكرة.":"Study preference saved.");}
    }
    var memIntent = retrying ? null : detectMemoryIntent(promptText, chat);
    var savedFact = null;
    if (memIntent && memIntent.fact) {
      savedFact = addFact(memIntent.fact);
      if (savedFact) toast(t("factSaved"));
    }

    var userMsg = {
      id: uid(), role: "user", content: promptText,
      tool: toolId || null,
      skill: opts.quizAsk || toolId ? null : (state.activeSkillId || null),
      quizAsk: !!opts.quizAsk,
      attachments: atts,
      savedFact: savedFact,
      ts: Date.now()
    };
    chat.messages.push(userMsg);

    if (!chat.title) {
      chat.title = (text || (atts[0] && atts[0].name) || "").replace(/\s+/g, " ").slice(0, 44);
    }
    chat.updatedAt = Date.now();

    el.input.value = "";
    state.attachments = [];
    renderAttachStrip();
    autoGrow();
    renderChatList();
    renderMessages();
    updateSendState();

    var assistantMsg = { id: uid(), role: "assistant", content: "", streaming: true, ts: Date.now() };
    chat.messages.push(assistantMsg);
    flushChats();

    state.streaming = true;
    state.controller = new AbortController();
    updateStatus("thinking");
    updateSendState();
    renderMessages();
    scrollToBottom(true);

    var startedAt = Date.now();
    var lastPaint = 0;
    var pending = false;
    function paint() {
      if (pending) return;
      pending = true;
      requestAnimationFrame(function () {
        pending = false;
        lastPaint = Date.now();
        updateStreamingNode(assistantMsg);
        scrollToBottom(false);
      });
    }

    var allImages = [];
    atts.forEach(function (a) {
      if (a.kind === "image" && a.dataUrl) allImages.push(a.dataUrl);
      if (a.extraImages) allImages = allImages.concat(a.extraImages);
    });

    Agent.sendToAgent({
      messages: requestMessages(chat),
      attachments: atts,
      skill: userMsg.skill ? skillById(userMsg.skill) : null,
      quizAsk: !!opts.quizAsk,
      tool: toolId || null,
      memory: state.memory,
      mode: opts.quizAsk || state.ui.deep ? "deep" : "auto",
      onStep: function (step) {
        if (!assistantMsg.reasoning) assistantMsg.reasoning = { steps: [], live: true, ms: 0 };
        assistantMsg.reasoning.steps = (assistantMsg.reasoning.steps || []).concat([step]);
        assistantMsg.reasoning.live = true;
        renderMessages();
        scrollToBottom(false);
      },
      images: allImages,
      lang: state.ui.lang,
      persona: state.settings.persona,
      temperature: state.settings.temperature,
      maxTokens: state.settings.maxTokens,
      keys: state.settings.keys,
      showSources: state.settings.showSources !== false,
      signal: state.controller.signal,
      onDelta: function (delta) {
        assistantMsg.content += delta;
        if (Date.now() - lastPaint > 55) paint();
      },
      onReset: function () {
        assistantMsg.content = "";
        paint();
      }
    }).catch(function (err) {
      if ((err && err.aborted) || (state.controller && state.controller.signal.aborted)) { assistantMsg.interrupted = true; return; }
      assistantMsg.error = (err && err.code) || "unknown";
      assistantMsg.errorText = (err && err.detail) || "";
      // Display the response error in chat; never interrupt the user with API settings.
    }).then(function (res) {
      if (state.controller && state.controller.signal.aborted) assistantMsg.interrupted = true;
      if (!assistantMsg.interrupted && res && typeof res.text === "string" && res.text) assistantMsg.content = res.text;
      if (res && typeof res.calls === "number") assistantMsg.calls = res.calls;
      if (!assistantMsg.content && !assistantMsg.error && !assistantMsg.interrupted) assistantMsg.error = "empty";
      if (res && res.attempts) assistantMsg.attempts = res.attempts;
      if (res && res.reasoning) assistantMsg.reasoning = res.reasoning;
      if (res && res.deep === false && assistantMsg.reasoning && !assistantMsg.reasoning.plan) {
        assistantMsg.reasoning.calls = typeof res.calls==="number"?res.calls:1;
        assistantMsg.reasoning.ms = Date.now() - startedAt;
      }
      if (assistantMsg.reasoning) assistantMsg.reasoning.live = false;
      assistantMsg.streaming = false;
      state.streaming = false;
      state.controller = null;
      updateStatus(hasAnyKey() ? "ready" : "empty");
      updateBudget();
      chat.updatedAt = Date.now();
      saveChats();
      renderMessages();
      updateSendState();
      if (state.ui.readAloud && assistantMsg.content) speak(assistantMsg.content, assistantMsg.id);
    });
  }

  function retryMessage(assistantId) {
    var chat = activeChat();
    if (!chat || state.streaming) return;
    var idx = -1;
    for (var i = 0; i < chat.messages.length; i++) {
      if (chat.messages[i].id === assistantId) { idx = i; break; }
    }
    if (idx < 1) return;
    var userMsg = null;
    for (var j = idx - 1; j >= 0; j--) {
      if (chat.messages[j].role === "user") { userMsg = chat.messages[j]; break; }
    }
    if (!userMsg) return;
    if (state.attachments.length || el.input.value.trim()) { toast(state.ui.lang === "ar" ? "احتفظ بمسودتك أولاً قبل إعادة المحاولة." : "Finish your current draft before retrying."); return; }
    // Retry as a new turn; never delete later messages.
    state.attachments = (userMsg.attachments || []).slice();
    state.activeSkillId = userMsg.skill || null;
    renderSkillButton();
    send(userMsg.content, userMsg.tool, true, { quizAsk: !!userMsg.quizAsk });
  }

  function stopStreaming() {
    if (state.controller) state.controller.abort();
  }

  function runTool(toolId) {
    var text = el.input.value.trim();
    if (!text && !state.attachments.length) {
      el.input.focus();
      toast(t("needText"));
      return;
    }
    send(text, toolId);
  }

  /* ============================================================
     المرفقات
     ============================================================ */
  function renderAttachStrip() {
    el.attachStrip.innerHTML = "";
    if (!state.attachments.length) { el.attachStrip.hidden = true; return; }
    el.attachStrip.hidden = false;

    state.attachments.forEach(function (att) {
      var chip = document.createElement("span");
      chip.className = "file-chip";
      chip.innerHTML = fileIcon(att.kind) +
        '<span class="file-chip__name">' + escapeHtml(att.name) + "</span>" +
        '<span class="file-chip__meta">' + (att.kind === "pending" ? t("reading") : (att.kind === "image" ? "IMG" : (att.pages ? att.pages + "p" : "TXT"))) + "</span>";

      var rm = document.createElement("button");
      rm.type = "button";
      rm.className = "file-chip__x";
      rm.setAttribute("aria-label", t("removeFile"));
      rm.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      rm.addEventListener("click", function () {
        if(window.VerityStorage&&window.VerityStorage.hosted&&F.removeFullText)F.removeFullText(att.id);
        state.attachments = state.attachments.filter(function (x) { return x.id !== att.id; });
        renderAttachStrip();
        updateSendState();
      });
      chip.appendChild(rm);
      el.attachStrip.appendChild(chip);

      if (att && att.truncated && att.pagesRead && att.pages && att.pagesRead < Math.min(att.pages,300) && att._file) {
        var more = document.createElement("button");
        more.type = "button";
        more.className = "file-chip__more";
        more.textContent = "Read " + att.pagesRead + " of " + att.pages + " pages — read the rest";
        more.addEventListener("click", function () {
          more.disabled = true;
          more.textContent = "Reading…";
          var original=att._file; att.kindBeforeRead=att.kind; att.kind="pending"; updateSendState();
          F.extract(original, { maxPages: att.pages }).then(function (full) {
            var i = state.attachments.indexOf(att);
            if (i !== -1) { full._file=original; state.attachments[i] = full; if(full.text&&full.text.length>PERSIST_TEXT_CHARS&&F.saveFullText)F.saveFullText(full.id,full.text); }
            renderAttachStrip();
            updateSendState();
          }).catch(function () {
            att.kind=att.kindBeforeRead||"text"; renderAttachStrip(); updateSendState();
            toast("Could not read the rest of this file");
          });
        });
        el.attachStrip.appendChild(more);
      } else if (att && att.lowTextPages && att.pages && att.lowTextPages >= Math.ceil(att.pages / 2)) {
        var scanNote = document.createElement("span");
        scanNote.className = "file-chip__more";
        scanNote.textContent = "Little text on " + att.lowTextPages + " pages — probably a scan";
        el.attachStrip.appendChild(scanNote);
      }
    });
  }

  function addFiles(fileList) {
    if (!hasAnyKey()) { toast(state.ui.lang === "ar" ? "الملفات تحتاج مفتاحًا شخصيًا حاليًا." : "Files currently require a personal model key."); return; }
    Array.prototype.forEach.call(fileList || [], function (file) {
      if (state.attachments.length >= MAX_FILES) { toast(t("tooManyFiles")); return; }
      if (file.size > MAX_FILE_BYTES) { toast(t("fileBig")); return; }

      var placeholder = { id: uid(), name: file.name, kind: "pending", size: file.size };
      state.attachments.push(placeholder);
      renderAttachStrip();
      updateSendState();

      F.extract(file).then(function (att) {
        att._file = file;
        var i = state.attachments.indexOf(placeholder);
        if (i === -1) return;
        if (att.text && att.text.length > PERSIST_TEXT_CHARS && F.saveFullText) F.saveFullText(att.id, att.text);
        state.attachments[i] = att;
        renderAttachStrip();
        updateSendState();
        if (att.note === "pdf-scan") toast(t("pdfScan"));
        else if (att.truncated) toast("File text is limited; check the page coverage before studying.");
      }).catch(function (err) {
        state.attachments = state.attachments.filter(function (x) { return x !== placeholder; });
        renderAttachStrip();
        updateSendState();
        var msg = err && err.message === "doc-old" ? t("fileOldDoc")
          : err && err.message === "unsupported" ? t("fileUnsupported")
          : t("fileFail");
        toast(msg);
      });
    });
  }

  /* ============================================================
     الذاكرة
     ============================================================ */
  function renderMemory() {
    if (!el.memoryList) return;
    el.memoryList.innerHTML = "";

    if (!state.memory.length) {
      var empty = document.createElement("p");
      empty.className = "memory-empty";
      empty.textContent = t("memoryEmpty");
      el.memoryList.appendChild(empty);
      return;
    }

    state.memory.forEach(function (fact) {
      var row = document.createElement("div");
      row.className = "memory-item";

      var input = document.createElement("input");
      input.className = "input memory-item__text";
      input.type = "text";
      input.value = fact.text;
      input.maxLength = 400;
      input.addEventListener("input", function () { fact.text = input.value; });

      var del = document.createElement("button");
      del.type = "button";
      del.className = "icon-btn memory-item__del";
      del.setAttribute("aria-label", t("removeFile"));
      del.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/></svg>';
      del.addEventListener("click", function () {
        state.memory = state.memory.filter(function (f) { return f.id !== fact.id; });
        saveMemory();
        renderMemory();
      });

      row.appendChild(input);
      row.appendChild(del);
      el.memoryList.appendChild(row);
    });
  }

  function openMemory() {
    renderMemory();
    el.memoryStatus.textContent = "";
    el.memoryInput.value = "";
    el.memoryModal.hidden = false;
    setTimeout(function () { el.memoryInput.focus(); }, 30);
  }
  function closeMemory() { el.memoryModal.hidden = true; }

  /* ============================================================
     مربع الكتابة
     ============================================================ */
  function autoGrow() {
    el.input.style.height = "auto";
    el.input.style.height = Math.min(el.input.scrollHeight, 190) + "px";
  }

  /* ============================================================
     الشريط الجانبي
     ============================================================ */
  function openSidebar() { el.sidebar.classList.add("is-open"); el.scrim.hidden = false; }
  function closeSidebar() { el.sidebar.classList.remove("is-open"); el.scrim.hidden = true; }

  /* ============================================================
     الإعدادات: خانات المفاتيح
     ============================================================ */
  function renderKeySlots() {
    el.keyList.innerHTML = "";
    var d = state.draft || state.settings;

    KEY_SLOTS.forEach(function (slot) {
      var row = document.createElement("div");
      row.className = "key-slot";

      var label = document.createElement("span");
      label.className = "key-slot__label";
      var savedId = P.detect(((state.draft && state.draft.keys[slot.id]) || "").trim());
      var prov = savedId ? P.get(savedId) : null;
      label.textContent = prov && prov.name
        ? prov.name
        : (slot.label[state.ui.lang] || slot.label.ar);

      var input = document.createElement("input");
      input.className = "input key-slot__input";
      input.type = "password";
      input.dir = "ltr";
      input.spellcheck = false;
      input.autocomplete = "off";
      input.dataset.slot = slot.id;
      input.value = d.keys[slot.id] || "";
      input.setAttribute("aria-label", label.textContent);

      var stateEl = document.createElement("span");
      stateEl.className = "key-slot__state" + (input.value.trim() ? " is-on" : "");
      stateEl.textContent = input.value.trim() ? t("keySaved") : t("keyEmpty");

      var eye = document.createElement("button");
      eye.type = "button";
      eye.className = "icon-btn key-slot__eye";
      eye.setAttribute("aria-label", t("show"));
      eye.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/></svg>';
      eye.addEventListener("click", function () {
        input.type = input.type === "password" ? "text" : "password";
      });

      input.addEventListener("input", function () {
        var val = input.value.trim();
        var detected = P.detect(val);
        if (detected && detected !== slot.id && state.draft) {
          state.draft.keys[detected] = val;
          state.draft.keys[slot.id] = "";
          input.value = "";
          setStatus(t("keyMoved"), "ok");
          renderKeySlots();
          return;
        }
        if (state.draft) state.draft.keys[slot.id] = val;
        stateEl.textContent = val ? t("keySaved") : t("keyEmpty");
        stateEl.classList.toggle("is-on", !!val);
      });

      var field = document.createElement("div");
      field.className = "key-slot__field";
      field.appendChild(input);
      field.appendChild(eye);
      field.appendChild(stateEl);

      row.appendChild(label);
      row.appendChild(field);
      if (slot.hint) {
        var hint = document.createElement("p");
        hint.className = "key-slot__hint";
        hint.textContent = slot.hint[state.ui.lang] || slot.hint.ar;
        row.appendChild(hint);
      }
      var dot = document.createElement("span");
      dot.className = "key-slot__dot" + (((state.draft && state.draft.keys[slot.id]) || "").trim() ? " is-on" : "");
      dot.setAttribute("aria-hidden", "true");
      label.appendChild(dot);

      if (((state.draft && state.draft.keys[slot.id]) || "").trim()) {
        var del = document.createElement("button");
        del.type = "button";
        del.className = "key-slot__del";
        del.textContent = "Delete";
        del.addEventListener("click", function () {
          if (state.draft) state.draft.keys[slot.id] = "";
          input.value = "";
          stateEl.textContent = t("keyEmpty");
          stateEl.classList.remove("is-on");
          renderKeySlots();
        });
        row.appendChild(del);
      }

      el.keyList.appendChild(row);
    });
  }

  function setStatus(text, tone) {
    el.settingsStatus.textContent = text || "";
    if (tone) el.settingsStatus.setAttribute("data-tone", tone);
    else el.settingsStatus.removeAttribute("data-tone");
  }

  function applyTelegramState() {
    var on = !!(window.Server && Server.telegramLive && Server.telegramLive());
    if (el.tgQuiet) el.tgQuiet.hidden = on;
    if (el.tgCard) el.tgCard.hidden = !on;
    if (el.tgRow2) el.tgRow2.hidden = !on;
    if (el.tgHelp2) el.tgHelp2.hidden = on;
  }

  function openSettings() {
    applyTelegramState();
    state.draft = {
      keys: (function () {
        var k = {};
        Object.keys(P.registry).forEach(function (id) { k[id] = state.settings.keys[id] || ""; });
        k.search = state.settings.keys.search || "";
        return k;
      })(),
      showSources: state.settings.showSources !== false
    };
    if (el.searchKey) el.searchKey.value = state.settings.keys.search || "";
    if (el.searchKeyState) {
      var sk = (state.settings.keys.search || "").trim();
      el.searchKeyState.textContent = sk ? t("keySaved") : t("keyEmpty");
      el.searchKeyState.classList.toggle("is-on", !!sk);
    }
    if (el.sourcesToggle) el.sourcesToggle.setAttribute("aria-checked", state.settings.showSources !== false ? "true" : "false");
    if (el.callsNote) el.callsNote.textContent = callsLine();
    renderKeySlots();
    el.tempInput.value = state.settings.temperature;
    el.maxTokensInput.value = state.settings.maxTokens;
    el.brandInput.value = state.settings.brand;
    el.personaInput.value = state.settings.persona;
    setStatus("");
    el.modal.hidden = false;
    setTimeout(function () {
      var first = el.keyList.querySelector("input");
      if (first) first.focus();
    }, 30);
  }

  function closeSettings() {
    var pass=document.getElementById("vaultPass"); if(pass)pass.value="";
    el.modal.hidden = true;
    state.draft = null;
    if (location.hash === "#settings") {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { location.hash = ""; }
    }
  }

  /* ============================================================
     الأحداث
     ============================================================ */
  function bindLearning(){
    var opt=document.getElementById("learnOptIn"), controls=document.getElementById("memoryCloudControls"),key=(window.verityStorageKey||function(x){return x;})("verity.learning.optin");
    if(opt){opt.checked=lsGet(key)==="1";opt.addEventListener("change",function(){lsSet(key,opt.checked?"1":"0");});}
    if(!controls)return;
    var revision=null;
    function status(t){el.memoryStatus.textContent=t;}
    function available(){var c=window.Server&&Server.capabilities&&Server.capabilities();controls.hidden=!(c&&c.authenticated&&c.sync);}
    document.getElementById("memoryBtn").addEventListener("click",available);
    document.getElementById("memoryCloudLoad").onclick=async function(){
      if(!confirm("Replace this workspace's current personal memory with your encrypted cloud copy?"))return;
      var r=await Server.cloud("/api/memory","GET");if(!r.ok)return status("Cloud memory unavailable.");
      if(!Array.isArray(r.data.memory))return status("Invalid memory format.");revision=r.data.revision;
      state.memory=r.data.memory;saveMemory();renderMemory();status("Cloud memory restored.");
    };
    document.getElementById("memoryCloudSave").onclick=async function(){
      if(!confirm("Save these personal study preferences and facts in your account's encrypted cloud memory? Do not save sensitive information."))return;
      if(revision===null){var prior=await Server.cloud("/api/memory","GET");if(!prior.ok)return status("Cloud memory unavailable.");if(prior.data.revision&&!confirm("Replace the existing cloud memory?"))return;revision=prior.data.revision;}
      var r=await Server.cloud("/api/memory","PUT",{revision:revision,memory:state.memory.slice(0,300)});
      if(r.ok){revision=r.data.revision;status("Encrypted cloud memory saved.");}else{revision=null;status("Cloud memory not saved. Check for changes on another device.");}
    };
    document.getElementById("memoryCloudDelete").onclick=async function(){
      if(!confirm("Delete cloud memory? Local facts remain unless you clear them too."))return;
      var r=await Server.cloud("/api/memory","DELETE");if(r.ok){revision=0;status("Cloud memory deleted.");}else status("Cloud deletion failed.");
    };
  }
  function bindCloud(){
    var panel=document.getElementById("cloudPanel"),login=document.getElementById("cloudLogin"),status=document.getElementById("cloudStatus");
    if(!panel||!login||!status||!window.Server)return;
    function say(s){status.textContent=s;}
    function caps(){return Server.capabilities&&Server.capabilities();}
    function paint(){
      var c=caps();login.hidden=!(c&&c.google&&!c.authenticated);panel.hidden=!(c&&c.authenticated);
      ["cloudSave","cloudLoad"].forEach(function(id){var b=document.getElementById(id);if(b)b.disabled=!(c&&c.sync);});
      updateSendState();updateStatus(state.streaming?"thinking":hasAnyKey()?"ready":"empty");
    }
    function click(id,fn){var b=document.getElementById(id);if(!b)return;b.addEventListener("click",async function(){
      if(state.streaming||hydrating){say("Finish the current operation first.");return;}
      b.disabled=true;try{await fn();}catch(_){say("Could not finish the cloud operation. Local data was not intentionally changed.");}finally{b.disabled=false;}
    });}
    click("cloudSave",async function(){
      if(!confirm("Save this browser's study chats and memory to the signed-in account? Include only your own non-sensitive material."))return;
      var prior=await Server.cloud("/api/workspace","GET");if(!prior.ok)return say("Could not read cloud revision.");
      if(prior.data.revision&&!confirm("Replace the existing cloud copy with this browser's current study data?"))return;
      var result=await Server.cloud("/api/workspace","PUT",{revision:prior.data.revision,workspace:{chats:sanitizedChats(),memory:state.memory}});
      say(result.ok?"Encrypted cloud copy saved. Original files and images are not included.":result.code==="revision_conflict"?"Cloud copy changed. Nothing overwritten; retry after reviewing.":"Cloud save failed: "+result.code);
    });
    click("cloudLoad",async function(){
      var r=await Server.cloud("/api/workspace","GET");if(!r.ok||!r.data.workspace)return say("No readable cloud copy.");
      var w=r.data.workspace;
      if(!Array.isArray(w.chats)||!Array.isArray(w.memory)||!w.chats.every(function(c){return c&&typeof c.id==="string"&&/^[A-Za-z0-9_-]+$/.test(c.id)&&Array.isArray(c.messages)&&c.messages.every(function(m){return m&&typeof m.id==="string"&&/^[A-Za-z0-9_-]+$/.test(m.id)&&["user","assistant"].includes(m.role)&&typeof m.content==="string"&&Array.isArray(m.attachments||[]);});}))return say("Cloud copy has an unsupported format.");
      if(!confirm("Replace this browser's chats and memory with the cloud copy? Original attachments cannot be restored from this copy."))return;
      if(!writeJSON(LS_CHATS,w.chats))return say("Local storage is full. Nothing restored.");
      state.chats=w.chats;state.memory=w.memory.filter(function(f){return f&&typeof f.text==="string";}).map(function(f){return {id:typeof f.id==="string"?f.id:uid(),text:f.text.slice(0,400),ts:Number(f.ts)||Date.now(),kind:f.kind,slot:f.slot};});
      saveMemory();state.activeId=state.chats[0]?state.chats[0].id:null;renderChatList();renderMessages();renderMemory();say("Cloud copy restored. Full attachments may need reuploading.");
    });
    click("cloudLogout",async function(){
      if(!confirm("Sign out? Local chats will remain on this browser."))return;
      var r=await Server.cloud("/api/logout","POST",{});if(r.ok){if(window.VerityStorage&&window.VerityStorage.hosted)await window.VerityStorage.flush();location.replace("/login.html");}else say("Sign out failed.");
    });
    click("cloudDelete",async function(){
      if(!confirm("Permanently delete this cloud account, its workspace and sessions? Local data remains on this browser."))return;
      var r=await Server.cloud("/api/account","DELETE");if(r.ok)location.reload();else say("Cloud deletion failed.");
    });
    if(Server.probe)Server.probe().then(function(){paint();if(Server.getUsage)Server.getUsage();});
    document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible"&&document.documentElement.hasAttribute("data-account-scope")&&Server.probe)Server.probe().then(paint);});
    window.addEventListener('verity-usage',function(){updateBudget();updateSendState();});
    window.addEventListener('verity-local-state',function(){updateSendState();if(!state.streaming)updateStatus(hasAnyKey()?"ready":"empty");});
    var lastBlocked=false;setInterval(function(){var blocked=!!quotaBlock();if(lastBlocked&&!blocked&&Server.getUsage)Server.getUsage();lastBlocked=blocked;paintUsage();updateSendState();},15000);
  }

  function bindVault() {
    var pass=document.getElementById("vaultPass"), status=document.getElementById("vaultStatus"), save=document.getElementById("vaultSave"), unlock=document.getElementById("vaultUnlock"), forget=document.getElementById("vaultForget");
    if(!pass||!status||!save||!unlock||!forget)return;
    function message(t){status.textContent=t;}
    function busy(v){save.disabled=v;unlock.disabled=v;forget.disabled=v;}
    async function action(fn){if(state.streaming)return message("Finish the current reply first.");busy(true);try{await fn();}catch(_){message("Vault operation failed. Check the passphrase and browser storage.");}finally{pass.value="";busy(false);}}
    save.addEventListener("click",function(){action(async function(){
      if(!state.draft||!window.VerityVault)throw Error("Not available");
      if(pass.value.length<12)return message("Use a unique passphrase with at least 12 characters.");
      var keys={};Object.keys(state.settings.keys).forEach(function(k){keys[k]=String(state.draft.keys[k]||"").trim();});
      if(localStorage.getItem(LS_VAULT)&&!confirm("Replace the existing encrypted vault?"))return;
      var encrypted=await VerityVault.encrypt(keys,pass.value);
      localStorage.setItem(LS_VAULT,encrypted);
      state.settings.keys=keys; saveSettings(); updateSendState();message("Encrypted vault saved. Keep the passphrase; it cannot be recovered.");
    });});
    unlock.addEventListener("click",function(){action(async function(){
      var raw=localStorage.getItem(LS_VAULT);if(!raw)return message("No encrypted vault is saved.");
      var keys=await VerityVault.decrypt(raw,pass.value);
      if(!keys||typeof keys!=="object"||Array.isArray(keys))throw Error("Invalid vault");
      Object.keys(state.settings.keys).forEach(function(k){state.settings.keys[k]=typeof keys[k]==="string"?keys[k].slice(0,8192):"";});
      if(state.draft)state.draft.keys=Object.assign({},state.settings.keys);
      if(el.searchKey)el.searchKey.value=state.settings.keys.search||"";
      renderKeySlots();updateSendState();message("Vault unlocked for this session.");
    });});
    forget.addEventListener("click",function(){action(async function(){
      if(!confirm("Forget saved and currently unlocked API keys?"))return;
      localStorage.removeItem(LS_VAULT);Object.keys(state.settings.keys).forEach(function(k){state.settings.keys[k]="";});
      if(state.draft)state.draft.keys=Object.assign({},state.settings.keys);
      if(el.searchKey)el.searchKey.value="";renderKeySlots();saveSettings();updateSendState();message("Saved and unlocked keys removed.");
    });});
  }

  function bind() {
    bindVault();
    bindCloud();
    el.input.addEventListener("input", function () { autoGrow(); updateSendState(); });
    el.input.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
        ev.preventDefault();
        if (!el.sendBtn.disabled) el.form.requestSubmit();
      }
    });
    el.form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      send(el.input.value, null);
    });
    el.stopBtn.addEventListener("click", stopStreaming);
    var autoMode=document.getElementById("autoModeBtn");
    if(autoMode)autoMode.addEventListener("click",function(){state.ui.deep=false;saveUI();renderDeepBtn();});
    if (el.deepBtn) {
      el.deepBtn.addEventListener("click", function () {
        state.ui.deep = true;
        saveUI();
        renderDeepBtn();
      });
    }

    el.attachBtn.addEventListener("click", function () { el.fileInput.click(); });
    if (el.imageBtn && el.imageInput) {
      el.imageBtn.addEventListener("click", function () { el.imageInput.click(); });
      el.imageInput.addEventListener("change", function () {
        addFiles(el.imageInput.files);
        el.imageInput.value = "";
      });
    }

    bindSelectionMenu();

    el.fileInput.addEventListener("change", function () {
      addFiles(el.fileInput.files);
      el.fileInput.value = "";
    });

    // سحب وإفلات الملفات على مساحة الشات
    ["dragover", "drop"].forEach(function (type) {
      el.chat.addEventListener(type, function (ev) {
        ev.preventDefault();
        if (type === "drop" && ev.dataTransfer && ev.dataTransfer.files.length) {
          addFiles(ev.dataTransfer.files);
        }
      });
    });

    el.skillBtn.addEventListener("click", function (ev) {
      ev.stopPropagation();
      if (el.skillPicker.hidden) openSkillPicker(); else closeSkillPicker();
    });
    document.addEventListener("click", function (ev) {
      if (!el.skillPicker.hidden && !el.skillPicker.contains(ev.target) && ev.target !== el.skillBtn) {
        closeSkillPicker();
      }
    });

    el.voiceBtn.addEventListener("click", function () {
      state.ui.readAloud = !state.ui.readAloud;
      saveUI();
      updateVoiceButton();
      if (!state.ui.readAloud) stopSpeak();
      toast(state.ui.readAloud ? t("readOn") : t("readOff"));
    });

    $("menuBtn").addEventListener("click", openSidebar);
    $("sidebarClose").addEventListener("click", closeSidebar);
    el.scrim.addEventListener("click", closeSidebar);
    $("newChatBtn").addEventListener("click", function () {
      state.activeId = null;
      state.attachments = [];
      renderAttachStrip();
      renderChatList();
      renderMessages();
      closeSidebar();
      el.input.focus();
    });

    $("themeBtn").addEventListener("click", function () {
      var order = ["dark", "light"];
      state.ui.theme = order[(order.indexOf(state.ui.theme) + 1) % order.length];
      el.html.setAttribute("data-theme", state.ui.theme);
      saveUI();
    });

    $("memoryBtn").addEventListener("click", openMemory);
    el.memoryAdd.addEventListener("click", function () {
      var fact = el.memoryInput.value.trim();
      if (!fact) return;
      addFact(fact);
      el.memoryInput.value = "";
      el.memoryInput.focus();
    });
    el.memoryInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); el.memoryAdd.click(); }
    });
    el.memoryClear.addEventListener("click", function () {
      if (!state.memory.length) return;
      if (!window.confirm(t("confirmClear"))) return;
      state.memory = [];
      saveMemory();
      renderMemory();
      toast(t("memoryCleared"));
    });
    el.memorySave.addEventListener("click", function () {
      state.memory = state.memory.filter(function (f) { return String(f.text || "").trim(); })
        .map(function (f) { return { id: f.id, text: String(f.text).trim().slice(0, 400), ts: f.ts,kind:f.kind,slot:f.slot }; });
      saveMemory();
      renderMemory();
      closeMemory();
      toast(t("memorySaved"));
    });
    el.memoryModal.querySelectorAll("[data-close-memory]").forEach(function (n) {
      n.addEventListener("click", closeMemory);
    });

    $("skillsBtn").addEventListener("click", openSkills);
    el.skillsSave.addEventListener("click", saveSkillsFromEditor);
    el.skillsReset.addEventListener("click", function () {
      state.skills = window.Skills.reset();
      openSkills();
      renderSkillCards();
      renderSkillButton();
      toast(t("skillsReset"));
    });
    el.skillsModal.querySelectorAll("[data-close-skills]").forEach(function (n) {
      n.addEventListener("click", closeSkills);
    });

    $("settingsBtn").addEventListener("click", openSettings);
    $("settingsBtn2").addEventListener("click", openSettings);

    if (el.onboardLater) el.onboardLater.addEventListener("click", finishOnboard);
    if (el.tgConnect) el.tgConnect.addEventListener("click", function () {
      connectTelegram(el.tgPhone, el.tgNote, el.tgConnect);
    });
    if (el.tgPhone) el.tgPhone.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); connectTelegram(el.tgPhone, el.tgNote, el.tgConnect); }
    });
    if (el.searchEye) el.searchEye.addEventListener("click", function () {
      if (!el.searchKey) return;
      el.searchKey.type = el.searchKey.type === "password" ? "text" : "password";
    });
    if (el.searchKey) el.searchKey.addEventListener("input", function () {
      var val = el.searchKey.value.trim();
      if (state.draft) state.draft.keys.search = val;
      if (el.searchKeyState) {
        el.searchKeyState.textContent = val ? t("keySaved") : t("keyEmpty");
        el.searchKeyState.classList.toggle("is-on", !!val);
      }
    });
    function savePastedKey() {
      if (!el.pasteKey) return;
      var val = el.pasteKey.value.trim();
      if (!val) return;
      var id = P.detect(val);
      if (!id) {
        if (el.pasteKeyNote) {
          el.pasteKeyNote.hidden = false;
          el.pasteKeyNote.textContent = "That does not look like a key from a provider this app knows.";
        }
        return;
      }
      if (!state.draft) state.draft = JSON.parse(JSON.stringify(state.settings));
      state.draft.keys[id] = val;
      state.settings.keys[id] = val;
      saveSettings();
      el.pasteKey.value = "";
      renderKeySlots();
      if (el.pasteKeyNote) {
        el.pasteKeyNote.hidden = false;
        el.pasteKeyNote.textContent = "Saved. Testing it now…";
      }
      Agent.testKey(id, val).then(function (r) {
        if (!el.pasteKeyNote) return;
        el.pasteKeyNote.hidden = false;
        el.pasteKeyNote.textContent = r && r.ok
          ? "Saved and working (" + (r.model || "model") + ")."
          : "Saved, but the test failed" + (r && r.status ? " (HTTP " + r.status + ")" : "") + (r && r.model ? " on " + r.model : "") + ".";
      });
    }
    if (el.pasteKeySave) el.pasteKeySave.addEventListener("click", savePastedKey);
    if (el.pasteKey) el.pasteKey.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); savePastedKey(); }
    });

    // Focus the composer without opening the optional legacy API settings.

    if (el.sourcesToggle) el.sourcesToggle.addEventListener("click", function () {
      var on = el.sourcesToggle.getAttribute("aria-checked") !== "true";
      el.sourcesToggle.setAttribute("aria-checked", on ? "true" : "false");
      if (state.draft) state.draft.showSources = on;
      state.settings.showSources = on;
      saveSettings();
      setStatus(on ? "Sources on." : "Sources off.", "ok");
    });

    if (el.tgConnect2) el.tgConnect2.addEventListener("click", function () {
      connectTelegram(el.tgPhone2, el.tgNote2, el.tgConnect2);
    });
    if (el.tgPhone2) el.tgPhone2.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") { ev.preventDefault(); connectTelegram(el.tgPhone2, el.tgNote2, el.tgConnect2); }
    });
    el.modal.querySelectorAll("[data-close-settings]").forEach(function (n) {
      n.addEventListener("click", closeSettings);
    });
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        if (!el.modal.hidden) closeSettings();
        else if (!el.skillsModal.hidden) closeSkills();
        else if (!el.memoryModal.hidden) closeMemory();
        else if (!el.skillPicker.hidden) closeSkillPicker();
        else closeSidebar();
      }
    });

    el.testBtn.addEventListener("click", function () {
      if (!state.draft) return;
      var keys = state.draft.keys;
      var ids = Object.keys(keys).filter(function (k) { return (keys[k] || "").trim(); });
      if (!ids.length) { setStatus(t("noKey"), "err"); return; }

      el.testBtn.disabled = true;
      setStatus(t("testing"));

      var i = 0;
      function next() {
        if (i >= ids.length) { setStatus(t("testFail"), "err"); el.testBtn.disabled = false; return; }
        var id = ids[i++];
        Agent.testKey(id, keys[id].trim()).then(function (r) {
          if (!r || !r.ok) { next(); return; }
          setStatus(t("testOk") + (r.sample ? " (" + r.sample + ")" : ""), "ok");
          el.testBtn.disabled = false;
        });
      }
      next();
    });

    el.saveBtn.addEventListener("click", function () {
      if (!state.draft) return;
      state.settings.keys = (function () {
        var k = {};
        Object.keys(P.registry).forEach(function (id) { k[id] = (state.draft.keys[id] || "").trim(); });
        k.search = (state.draft.keys.search || "").trim();
        return k;
      })();
      state.settings.showSources = state.draft.showSources !== false;
      var temp = parseFloat(el.tempInput.value);
      state.settings.temperature = isNaN(temp) ? 0.7 : Math.min(2, Math.max(0, temp));
      var mt = parseInt(el.maxTokensInput.value, 10);
      state.settings.maxTokens = isNaN(mt) ? 4096 : Math.min(65536, Math.max(128, mt));
      state.settings.brand = (el.brandInput.value || "").trim().slice(0, 24) || "Verity";
      state.settings.persona = el.personaInput.value || "";
      saveSettings();
      closeSettings();
      applyI18n();
      toast(t("saved"));
    });
  }

  /* ============================================================
     التشغيل
     ============================================================ */
  function fallbackCopy(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    } catch (e) {}
  }

  function hideSelMenu() {
    if (el.selMenu) el.selMenu.hidden = true;
    state.selection = "";
  }

  function updateSelMenu() {
    if (!el.selMenu) return;
    var sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) { hideSelMenu(); return; }
    var text = sel.toString().trim();
    if (text.length < 2) { hideSelMenu(); return; }
    var node = sel.anchorNode;
    var host = node && (node.nodeType === 1 ? node : node.parentNode);
    if (!host || !host.closest || !host.closest(".msg__body")) { hideSelMenu(); return; }
    var rect = sel.getRangeAt(0).getBoundingClientRect();
    if (!rect || (!rect.width && !rect.height)) { hideSelMenu(); return; }

    el.selMenu.hidden = false;
    var mw = el.selMenu.offsetWidth || 92;
    var mh = el.selMenu.offsetHeight || 32;
    var left = Math.min(Math.max(8, rect.left + rect.width / 2 - mw / 2), window.innerWidth - mw - 8);
    var top = rect.top - mh - 8;
    if (top < 8) top = Math.min(rect.bottom + 8, window.innerHeight - mh - 8);
    el.selMenu.style.left = left + "px";
    el.selMenu.style.top = top + "px";
    state.selection = text;
  }

  function bindSelectionMenu() {
    if (!el.selMenu || !el.selCopy) return;
    var timer = null;
    document.addEventListener("selectionchange", function () {
      clearTimeout(timer);
      timer = setTimeout(updateSelMenu, 140);
    });
    document.addEventListener("pointerup", function () { setTimeout(updateSelMenu, 20); });
    document.addEventListener("touchend", function () { setTimeout(updateSelMenu, 220); });
    window.addEventListener("scroll", hideSelMenu, true);
    document.addEventListener("pointerdown", function (ev) {
      if (el.selMenu.contains(ev.target)) return;
      hideSelMenu();
    });

    el.selCopy.addEventListener("click", function () {
      var text = state.selection || (window.getSelection() ? window.getSelection().toString() : "");
      if (!text) { hideSelMenu(); return; }
      var done = function () { hideSelMenu(); toast(t("copied")); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
      } else {
        fallbackCopy(text);
        done();
      }
    });
  }

  function updateBudget() {
    if (!el.budgetChip) return;
    if(window.Server&&Server.usage&&Server.usage()){var u=Server.usage();el.budgetChip.hidden=false;el.budgetChip.textContent=u.short.remaining+'/'+u.short.limit+' chat · 5h';return;}
    var n = (window.Agent && Agent.callsToday) ? Agent.callsToday() : 0;
    el.budgetChip.hidden = false;
    el.budgetChip.textContent = n + (n === 1 ? " call today" : " calls today");
    el.budgetChip.title = "";
  }

  function callsLine() {
    var n = (window.Agent && Agent.callsToday) ? Agent.callsToday() : 0;
    return "Calls used today from this browser: " + n + ".";
  }

  function callLabel(n) {
    n = n || 1;
    return n === 1 ? "1 call" : n + " calls";
  }

  function renderDeepBtn() {
    if (!el.deepBtn) return;
    el.deepBtn.classList.toggle("is-on", !!state.ui.deep);
    el.deepBtn.setAttribute("aria-pressed", state.ui.deep ? "true" : "false");
    var auto=document.getElementById("autoModeBtn"),label=document.getElementById("classicModeLabel");
    if(auto){auto.setAttribute("aria-pressed",String(!state.ui.deep));auto.classList.toggle("is-on",!state.ui.deep);}
    if(label)label.textContent=state.ui.deep?"Deep think":"Auto";
  }

  var LS_WELCOME = (window.verityStorageKey||function(x){return x;})("zill.welcome.v1");
  var LS_ONBOARD = (window.verityStorageKey||function(x){return x;})("zill.onboard.v1");

  function lsGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, val); } catch (e) {}
  }

  function maybeWelcome() {
    var seen = lsGet(LS_WELCOME) === "1";
    if (!seen && el.welcome) {
      el.welcome.hidden = false;
      if (el.welcomeBtn) el.welcomeBtn.focus();
      return;
    }
    if (el.welcome) el.welcome.hidden = true;
    if (lsGet(LS_ONBOARD) !== "1") { if(window.Server&&Server.telegramLive&&Server.telegramLive())showOnboard();else finishOnboard(); }
  }

  function showOnboard() {
    applyTelegramState();
    if (!el.onboard) return;
    el.onboard.hidden = false;
    if (el.tgPhone) el.tgPhone.focus();
    else if (el.onboardLater) el.onboardLater.focus();
  }

  function dismissWelcome() {
    lsSet(LS_WELCOME, "1");
    if (el.welcome) el.welcome.hidden = true;
    // تليجرام مش متوصل لسه، فالخطوة بتتخطى والمستخدم بيروح على طول لصندوق السؤال
    var tgLive = !!(window.Server && Server.configured && Server.configured() && Server.telegramLive && Server.telegramLive());
    if (!tgLive) { lsSet(LS_ONBOARD, "1"); if (el.onboard) el.onboard.hidden = true; if (el.input) el.input.focus(); return; }
    if (lsGet(LS_ONBOARD) !== "1") { showOnboard(); return; }
    if (el.input) el.input.focus();
  }

  function finishOnboard() {
    lsSet(LS_ONBOARD, "1");
    if (el.onboard) el.onboard.hidden = true;
    if (el.input) el.input.focus();
  }

  /* ---------- ربط تليجرام ---------- */
  function setTgNote(node, text, tone) {
    if (!node) return;
    node.textContent = text || "";
    node.hidden = !text;
    if (tone) node.setAttribute("data-tone", tone);
    else node.removeAttribute("data-tone");
  }

  function normalisePhone(raw) {
    var v = String(raw || "").replace(/[\s()\-.]/g, "");
    if (!/^\+?\d{8,16}$/.test(v)) return "";
    return v.charAt(0) === "+" ? v : "+" + v;
  }

  function connectTelegram(inputEl, noteEl, btnEl) {
    var phone = normalisePhone(inputEl ? inputEl.value : "");
    if (!phone) {
      setTgNote(noteEl, "Enter your number with the country code, like +20 100 123 4567.", "err");
      if (inputEl) inputEl.focus();
      return;
    }
    // الرقم بيفضل هنا بس كقيمة ربط معلّقة، ومش بيتحفظ في المتصفح ولا بيتبعت لأي حتة تانية
    state.telegram.phone = phone;
    setTgNote(noteEl, "Sending the link request…", "");
    if (btnEl) btnEl.disabled = true;

    var done = function (res) {
      if (btnEl) btnEl.disabled = false;
      if (res && res.ok) {
        setTgNote(noteEl, "Open Telegram and press Start on the message from Verity.", "ok");
        return;
      }
      if (res && res.reason === "no-server") {
        setTgNote(noteEl, "The Telegram link turns on once the server is connected. Nothing was sent, and the number stays on this screen only.", "");
        return;
      }
      if (res && res.reason === "network") {
        setTgNote(noteEl, "Could not reach the server. Check the connection and try again.", "err");
        return;
      }
      setTgNote(noteEl, (res && res.message) || "The link request did not go through. Try again.", "err");
    };

    if (!window.Server || !window.Server.linkTelegram) { done({ ok: false, reason: "no-server" }); return; }
    window.Server.linkTelegram(phone).then(done, function () { done({ ok: false, reason: "network" }); });
  }

  function init() {
    el.html.setAttribute("data-theme", state.ui.theme);
    bind();
    bindLearning();
    if(window.VerityStorage&&window.VerityStorage.hosted){document.querySelectorAll('a[href="dashboard.html"],a[href="ocr.html"]').forEach(function(link){link.addEventListener("click",async function(e){e.preventDefault();if(state.streaming)return toast("Finish the current answer first.");if(window.VerityStorage.temporary()&&!confirm("This temporary session will lose unsaved history if you leave. Continue?"))return;flushChats();if(await window.VerityStorage.flush())location.href=link.getAttribute("href");});});}
    Promise.all(hydrationJobs).finally(function(){hydrating=false;updateSendState();});
    if("serviceWorker" in navigator && location.protocol==="https:")navigator.serviceWorker.register("sw.js").catch(function(){});
    var practice=new URLSearchParams(location.search).get("practice");
    if(practice){state.activeSkillId="exam";el.input.value="Create an interactive practice exam about "+practice.slice(0,120)+" focusing on difficult concepts.";try{history.replaceState(null,"",location.pathname+location.hash);}catch(_){}}
    window.addEventListener("pagehide", function () { if (saveTimer || state.streaming) flushChats(); });
    applyI18n();
    autoGrow();
    updateSendState();
    renderDeepBtn();
    updateBudget();
    if (el.welcomeBtn) el.welcomeBtn.addEventListener("click", dismissWelcome);
    if (el.welcome) el.welcome.hidden = true;
    if (el.onboard) el.onboard.hidden = true;
    if(migratedLegacyKeys&&!document.documentElement.hasAttribute("data-account-scope")){openSettings();var v=document.getElementById("vaultStatus");if(v)v.textContent="Old plaintext keys were removed from persistent settings. They are available for this session; encrypt them now to keep them after closing.";}
    if (location.hash === "#settings") openSettings();
    window.addEventListener("hashchange", function () {
      if (location.hash === "#settings") openSettings();
    });
    if (window.speechSynthesis) {
      window.speechSynthesis.onvoiceschanged = function () { /* بيحمّل الأصوات */ };
      window.speechSynthesis.getVoices();
    }
    if (state.chats.length) {
      var sorted = state.chats.slice().sort(function (a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
      state.activeId = sorted[0].id;
      renderChatList();
      renderMessages();
    }
  }

  init();
})();
