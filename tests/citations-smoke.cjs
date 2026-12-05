"use strict";
const assert = require("node:assert/strict");
const Citations = require("../assets/citations.js");

function test(name, fn) {
  fn();
  console.log("PASS", name);
}

const sampleSources = [
  {
    fileName: "Cardiology.pdf",
    page: 4,
    text: "First-line treatment for acute anaphylaxis is intramuscular epinephrine 0.3 mg to 0.5 mg in the anterolateral thigh. Delayed administration increases mortality."
  },
  {
    fileName: "مذكرة_الباطنة.pdf",
    page: 12,
    text: "يُعتبر الميتفورمين (Metformin) هو خط العلاج الأول لمرضى السكري من النوع الثاني بجرعة مبدئية 500 مجم يومياً، ويُمنع استخدامه عند انخفاض معدل الترشيح الكبيبي eGFR أقل من 30."
  }
];

test("Arabic normalization strips diacritics and normalizes Alef/Ta-Marbuta/digits", () => {
  assert.equal(Citations.normalize("أَعْرَاض السُّكَّرِي ١٢"), "اعراض السكري 12");
});

test("indexSources assigns stable IDs and page labels", () => {
  const idx = Citations.indexSources(sampleSources);
  assert.equal(idx.list.length, 2);
  assert.equal(idx.list[0].label, "Cardiology.pdf · p.4");
  assert.ok(idx.byId.has("S1"));
  assert.ok(idx.byId.has("S2"));
});

test("extractCitations parses English, Arabic, and S-tag citation markers", () => {
  const refs = Citations.extractCitations("See [S1], also [Cardiology.pdf · p.4] and [ص ١٢].");
  assert.equal(refs.length, 3);
  assert.equal(refs[0].sourceTag, "S1");
  assert.equal(refs[1].page, 4);
  assert.equal(refs[2].page, 12);
});

test("auditAnswer verifies accurate English and Arabic medical claims with excerpts", () => {
  const answer = [
    "Intramuscular epinephrine 0.3 mg to 0.5 mg is the first-line treatment for acute anaphylaxis [S1].",
    "الميتفورمين هو خط العلاج الاول لمرضي السكري من النوع الثاني بجرعة 500 مجم [ص 12]."
  ].join("\n");

  const audit = Citations.auditAnswer(answer, sampleSources);
  assert.equal(audit.checkedClaims, 2);
  assert.equal(audit.verifiedCount, 2);
  assert.equal(audit.unverifiedCount, 0);
  assert.ok(audit.claims[0].excerpt.includes("epinephrine"));
  assert.ok(audit.claims[1].excerpt.includes("الميتفورمين"));
});

test("auditAnswer catches fabricated dosages even when topic keywords overlap", () => {
  const answer = "Intramuscular epinephrine 5 mg is the first-line treatment for acute anaphylaxis [S1].";
  const audit = Citations.auditAnswer(answer, sampleSources);
  assert.equal(audit.verifiedCount, 0);
  assert.equal(audit.claims[0].reason, "unverified_number");
  assert.deepEqual(audit.claims[0].missingNumbers, ["5"]);
});

test("auditAnswer flags non-existent page citations as invalid_citation_target", () => {
  const answer = "Beta blockers are always contraindicated in all patients [p. 99].";
  const audit = Citations.auditAnswer(answer, sampleSources);
  assert.equal(audit.verifiedCount, 0);
  assert.equal(audit.claims[0].reason, "invalid_citation_target");
});
