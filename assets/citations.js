/* VerityCitations — Stable source/page ID indexing, excerpt extraction, and bilingual
   (Arabic + English) claim-to-source verification for uploaded lecture files.
   Addresses RELEASE_CHECKLIST priority #3 without extra AI calls. */
(function (global) {
  "use strict";

  var C = {};

  var AR_STOP = new Set([
    "من", "في", "على", "الى", "عن", "مع", "هذا", "هذه", "التي", "الذي", "كان", "كانت",
    "هو", "هي", "ان", "او", "لا", "ما", "قد", "بعد", "قبل", "بين", "عند", "كل", "تم", "يتم"
  ]);
  var EN_STOP = new Set([
    "the", "and", "for", "with", "that", "this", "from", "are", "was", "were", "have",
    "has", "had", "not", "but", "into", "about", "than", "then", "when", "where", "which",
    "also", "can", "may", "will", "should", "could", "would", "there", "their", "they"
  ]);

  /* Normalize Arabic diacritics, tatweel, alef/ya/ta-marbuta forms, and Unicode NFKC */
  C.normalize = function (text) {
    return String(text || "")
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/\s+/g, " ")
      .trim();
  };

  C.tokenize = function (text) {
    var norm = C.normalize(text);
    var raw = norm.match(/[\p{L}\p{N}]+(?:[./-][\p{L}\p{N}]+)*/gu) || [];
    var out = [];
    var seen = new Set();
    for (var i = 0; i < raw.length; i++) {
      var tok = raw[i];
      if (tok.length < 2) continue;
      if (AR_STOP.has(tok) || EN_STOP.has(tok)) continue;
      if (!seen.has(tok)) {
        seen.add(tok);
        out.push(tok);
      }
      if (out.length >= 160) break;
    }
    return out;
  };

  /* Build stable source records from extracted lecture chunks/pages:
     Input item: { fileName, page, text } -> Output: { id, fileName, page, label, text, normText, tokens } */
  C.indexSources = function (items) {
    var list = Array.isArray(items) ? items : [];
    var indexed = [];
    var byId = new Map();

    list.forEach(function (item, idx) {
      if (!item || typeof item.text !== "string" || !item.text.trim()) return;
      var fileName = String(item.fileName || item.file || "Document").trim().slice(0, 120);
      var pageNum = Number.isInteger(item.page) && item.page > 0 ? item.page : null;
      var safeFile = fileName.replace(/[^a-zA-Z0-9\u0600-\u06FF._-]+/g, "_").slice(0, 48) || "doc";
      var id = String(item.id || ("S" + (idx + 1) + ":" + safeFile + (pageNum ? ":p" + pageNum : "")));
      var label = pageNum ? (fileName + " · p." + pageNum) : fileName;
      var normText = C.normalize(item.text);
      var rec = {
        id: id,
        index: indexed.length + 1,
        fileName: fileName,
        page: pageNum,
        label: label,
        text: item.text.trim(),
        normText: normText,
        numbers: new Set(normText.match(/\b\d+(?:\.\d+)?\b/g) || []),
        tokens: new Set(C.tokenize(item.text))
      };
      indexed.push(rec);
      byId.set(id, rec);
      byId.set("S" + rec.index, rec);
      if (pageNum) byId.set("p" + pageNum, byId.get("p" + pageNum) || rec);
    });

    return { list: indexed, byId: byId };
  };

  /* Extract bracketed citations from model prose:
     Supports [S1], [S2], [p. 12], [Page 12], [ص 12], [صفحة ١٢], [Lecture.pdf · p.4] */
  C.extractCitations = function (text) {
    var s = String(text || "");
    var found = [];
    var re = /\[([^\]]{1,120})\]/g;
    var m;
    while ((m = re.exec(s)) !== null) {
      var raw = m[1].trim();
      var ref = { raw: m[0], label: raw, index: m.index, sourceTag: null, page: null };
      var sMatch = /^S(\d+)$/i.exec(raw);
      if (sMatch) {
        ref.sourceTag = "S" + sMatch[1];
        found.push(ref);
        continue;
      }
      var pMatch = /(?:^|[\s·,-])(?:p\.?|page|ص\.?|صفح[ةه])\s*([\d\u0660-\u0669]+)/i.exec(raw);
      if (pMatch) {
        ref.page = Number(C.normalize(pMatch[1]));
        found.push(ref);
      }
    }
    return found;
  };

  /* Find the most relevant verbatim excerpt inside a source page for a given claim */
  C.bestExcerpt = function (claimText, sourceRec, maxLen) {
    var limit = Math.max(80, Math.min(Number(maxLen) || 240, 500));
    if (!sourceRec || !sourceRec.text) return "";
    var claimTokens = C.tokenize(claimText);
    if (!claimTokens.length) return sourceRec.text.slice(0, limit);

    var sentences = sourceRec.text
      .split(/(?<=[.!؟?\n])\s+/)
      .map(function (x) { return x.trim(); })
      .filter(Boolean);
    if (!sentences.length) return sourceRec.text.slice(0, limit);

    var best = sentences[0];
    var bestScore = -1;
    sentences.forEach(function (sent) {
      var sentTokens = new Set(C.tokenize(sent));
      var hits = 0;
      for (var i = 0; i < claimTokens.length; i++) {
        if (sentTokens.has(claimTokens[i])) hits++;
      }
      var score = hits / Math.max(1, claimTokens.length);
      if (score > bestScore) {
        bestScore = score;
        best = sent;
      }
    });
    return best.length > limit ? best.slice(0, limit - 1) + "…" : best;
  };

  /* Verify a single claim against an indexed source repository */
  C.verifyClaim = function (claimText, citedRef, index) {
    var text = String(claimText || "").trim();
    if (!text || !index || !Array.isArray(index.list) || !index.list.length) {
      return { verified: false, reason: "no_sources", overlap: 0, matchedSource: null, excerpt: "" };
    }

    var target = null;
    if (citedRef) {
      if (citedRef.sourceTag && index.byId.has(citedRef.sourceTag)) {
        target = index.byId.get(citedRef.sourceTag);
      } else if (citedRef.page) {
        target = index.list.find(function (r) { return r.page === citedRef.page; }) || null;
      }
      if (!target) {
        return { verified: false, reason: "invalid_citation_target", overlap: 0, matchedSource: null, excerpt: "" };
      }
    }

    var claimTokens = C.tokenize(text);
    if (!claimTokens.length) {
      return { verified: false, reason: "empty_claim", overlap: 0, matchedSource: target, excerpt: "" };
    }

    // Numeric / dosage guard: numbers in medical claims (e.g., 500 mg, 140/90) MUST appear in the source
    var claimNumbers = (C.normalize(text).match(/\b\d+(?:\.\d+)?\b/g) || []).filter(function (n) {
      return !citedRef || String(citedRef.page || "") !== n;
    });

    function scoreSource(rec) {
      var hits = 0;
      for (var i = 0; i < claimTokens.length; i++) {
        if (rec.tokens.has(claimTokens[i])) hits++;
      }
      var overlap = hits / claimTokens.length;
      var missingNumbers = claimNumbers.filter(function (num) {
        return !rec.numbers.has(num);
      });
      return { overlap: overlap, missingNumbers: missingNumbers };
    }

    var candidate = target;
    var bestEval = null;
    if (candidate) {
      bestEval = scoreSource(candidate);
    } else {
      index.list.forEach(function (rec) {
        var ev = scoreSource(rec);
        if (!bestEval || ev.overlap > bestEval.overlap) {
          bestEval = ev;
          candidate = rec;
        }
      });
    }

    var hasNumericConflict = bestEval.missingNumbers.length > 0;
    var verified = bestEval.overlap >= 0.35 && !hasNumericConflict;
    var reason = verified
      ? "verified"
      : (hasNumericConflict ? "unverified_number" : "low_source_overlap");

    return {
      verified: verified,
      reason: reason,
      overlap: Number(bestEval.overlap.toFixed(2)),
      missingNumbers: bestEval.missingNumbers,
      matchedSource: candidate ? { id: candidate.id, label: candidate.label, page: candidate.page } : null,
      excerpt: candidate ? C.bestExcerpt(text, candidate) : ""
    };
  };

  /* Audit an entire assistant answer against indexed lecture pages */
  C.auditAnswer = function (answerText, sourceItems) {
    var index = sourceItems && sourceItems.byId ? sourceItems : C.indexSources(sourceItems);
    var citations = C.extractCitations(answerText);
    var paragraphs = String(answerText || "")
      .split(/\n+/)
      .map(function (p) { return p.trim(); })
      .filter(function (p) { return p.length >= 20; });

    var results = [];
    paragraphs.forEach(function (p) {
      var pCites = C.extractCitations(p);
      if (!pCites.length) return;
      var cleanClaim = p.replace(/\[[^\]]{1,120}\]/g, "").trim();
      pCites.forEach(function (ref) {
        results.push(Object.assign({ claim: cleanClaim, citation: ref.raw }, C.verifyClaim(cleanClaim, ref, index)));
      });
    });

    var verifiedCount = results.filter(function (r) { return r.verified; }).length;
    return {
      totalCitations: citations.length,
      checkedClaims: results.length,
      verifiedCount: verifiedCount,
      unverifiedCount: results.length - verifiedCount,
      claims: results
    };
  };

  global.VerityCitations = C;
  if (typeof module !== "undefined" && module.exports) module.exports = C;
})(typeof window !== "undefined" ? window : globalThis);
