"use strict";
const assert = require("node:assert/strict");
const Tools = require("../assets/study-tools.js");

function makeStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

function test(name, fn) {
  fn();
  console.log("PASS", name);
}

test("detectDir keeps Arabic-leading paragraphs RTL even with English terms", () => {
  assert.equal(Tools.detectDir("الـ ACE inhibitors تستخدم في علاج Hypertension"), "rtl");
  assert.equal(Tools.detectDir("1. علاج الضغط المرتفع مع Beta blockers"), "rtl");
  assert.equal(Tools.detectDir("ACE inhibitors lower blood pressure"), "ltr");
});

test("custom flashcards CRUD lifecycle works and validates input", () => {
  const store = makeStore();
  assert.throws(() => Tools.addCard({ front: "   ", back: "ans" }, store));
  const c = Tools.addCard({ front: "What is preload?", back: "End-diastolic volume", title: "Cardiology", source: "Lecture 1 · p.4" }, store);
  assert.equal(Tools.loadCustomCards(store).length, 1);
  const updated = Tools.updateCard(c.id, { back: "Left ventricular end-diastolic volume (LVEDV)" }, store);
  assert.match(updated.back, /LVEDV/);
  assert.equal(Tools.deleteCard(c.id, store), true);
  assert.equal(Tools.loadCustomCards(store).length, 0);
});

test("Anki TSV export escapes tabs and newlines and sanitizes bilingual tags", () => {
  const tsv = Tools.toAnkiTSV([
    { front: "ما هو\tالـ Preload؟", back: "حجم الدم\nفي نهاية الانبساط", title: "القلب Cardiology", source: "Lecture 1 · p.4" }
  ], { deck: "Verity Medicine" });
  const lines = tsv.trim().split("\n");
  assert.equal(lines[0], "#separator:tab");
  assert.equal(lines[1], "#html:true");
  assert.equal(lines[2], "#deck:Verity Medicine");
  const row = lines[4].split("\t");
  assert.equal(row.length, 3);
  assert.ok(!row[0].includes("\t"));
  assert.ok(row[1].includes("<br>"));
  assert.ok(row[1].includes("Lecture 1 · p.4"));
  assert.ok(row[2].includes("verity"));
  assert.ok(row[2].includes("القلب_Cardiology"));
});

test("backup export strictly excludes API keys, vault, and scrubs inline secret patterns", () => {
  const store = makeStore({
    "zill.settings.v2": JSON.stringify({
      keys: { gemini: "AIzaSyD1234567890123456789012345678901", groq: "gsk_123456789012345678901234" },
      temperature: 0.4,
      brand: "Verity",
      persona: "Use token ghp_123456789012345678901234567890123456 carefully",
      showSources: true
    }),
    "verity.keys.encrypted.v1": JSON.stringify({ cipher: "secret-blob" }),
    "zill.chats.v1": JSON.stringify([
      { id: "c1", title: "Renal", messages: [{ role: "user", content: "My key sk-abcdefghijklmnopqrstuvwx" }] }
    ]),
    "zill.memory.v1": JSON.stringify([{ id: "m1", text: "Prefer concise Egyptian Arabic" }])
  });

  const backup = Tools.exportBackup(store);
  const serialized = JSON.stringify(backup);
  assert.equal(backup.schema, "verity.backup.v1");
  assert.equal(backup.credentialsIncluded, false);
  assert.ok(!serialized.includes("AIzaSyD"));
  assert.ok(!serialized.includes("gsk_"));
  assert.ok(!serialized.includes("ghp_"));
  assert.ok(!serialized.includes("sk-abcdef"));
  assert.ok(!serialized.includes("secret-blob"));
  assert.ok(serialized.includes("[REDACTED]"));
  assert.equal(backup.data.preferences.temperature, 0.4);
});

test("backup import merges study data without overwriting local API keys", () => {
  const localStore = makeStore({
    "zill.settings.v2": JSON.stringify({
      keys: { gemini: "LOCAL_KEY_STAY_SAFE" },
      temperature: 0.7
    }),
    "zill.chats.v1": JSON.stringify([{ id: "local-1", title: "Local chat", messages: [] }])
  });

  const incoming = JSON.stringify({
    schema: "verity.backup.v1",
    exportedAt: "2026-12-05T21:00:00Z",
    credentialsIncluded: false,
    data: {
      chats: [{ id: "imp-1", title: "Imported chat", messages: [{ role: "user", content: "hi" }] }],
      memory: [{ id: "m-imp", text: "Always use tables" }],
      customCards: [{ id: "card-1", front: "Q1", back: "A1" }],
      quizHistory: [{ id: "q-1", title: "Neuro", total: 5, answered: 5, correct: 4, accuracy: 80, missed: [] }],
      preferences: { temperature: 0.3, keys: { gemini: "MALICIOUS_OVERRIDE" } }
    }
  });

  const stats = Tools.importBackup(incoming, "merge", localStore);
  assert.equal(stats.chats, 1);
  assert.equal(stats.customCards, 1);
  assert.equal(stats.quizHistory, 1);

  const settingsAfter = JSON.parse(localStore.getItem("zill.settings.v2"));
  assert.equal(settingsAfter.keys.gemini, "LOCAL_KEY_STAY_SAFE");
  assert.equal(settingsAfter.temperature, 0.3);

  const chatsAfter = JSON.parse(localStore.getItem("zill.chats.v1"));
  assert.equal(chatsAfter.length, 2);
});

test("quiz history sync and weak topics ranking prioritize lowest accuracy", () => {
  const store = makeStore();
  const fakeVisuals = {
    segments: () => [
      {
        widget: {
          type: "exam",
          title: "Pharmacology",
          questions: [
            {
              stem: "First-line for anaphylaxis?",
              correct: 0,
              sourceLabel: "Lecture 2 · p.7",
              options: [
                { label: "IM Epinephrine", why: "Rapid alpha/beta agonist" },
                { label: "Oral antihistamine", why: "Too slow" }
              ]
            },
            {
              stem: "Antidote for heparin?",
              correct: 1,
              sourceLabel: "Lecture 2 · p.9",
              options: [
                { label: "Vitamin K", why: "For warfarin" },
                { label: "Protamine sulfate", why: "Binds heparin" }
              ]
            }
          ]
        }
      }
    ]
  };
  const chats = [
    {
      id: "chat-1",
      messages: [
        { role: "assistant", content: "exam", examAnswers: { 0: { 0: 0, 1: 0 } }, ts: 1700000000000 }
      ]
    }
  ];

  const history = Tools.syncQuizHistory(chats, fakeVisuals, store);
  assert.equal(history.length, 1);
  assert.equal(history[0].accuracy, 50);
  assert.equal(history[0].missed.length, 1);
  assert.equal(history[0].missed[0].source, "Lecture 2 · p.9");

  const weak = Tools.listWeakTopics(history);
  assert.equal(weak[0].title, "Pharmacology");
  assert.equal(weak[0].accuracy, 50);
});

test("bilingual Markdown and printable HTML exports escape HTML and preserve RTL", () => {
  const chat = {
    title: "محاضرة القلب",
    messages: [
      { role: "user", content: "اشرحلي <script>alert(1)</script> القلب" },
      { role: "assistant", content: "القلب يضخ الدم عبر الشريان الأورطي (Aorta)." }
    ]
  };
  const md = Tools.chatToMarkdown(chat, null);
  assert.ok(md.includes("# محاضرة القلب"));
  const html = Tools.chatToPrintableHtml(chat, null);
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(html.includes('dir="rtl"'));
});
