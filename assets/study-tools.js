/* Verity Study Toolkit — Editable flashcards, Anki TSV export, persistent quiz history,
   bilingual study notes export (Markdown / printable RTL-LTR HTML), and credential-free backup.
   Standalone module: zero extra AI calls, zero plaintext secret exports. */
(function (global) {
  "use strict";

  var T = {};

  var LS_CHATS = "zill.chats.v1";
  var LS_MEMORY = "zill.memory.v1";
  var LS_SKILLS = "zill.skills.v1";
  var LS_STUDY = "verity.study.v1";
  var LS_CUSTOM_CARDS = "verity.custom_cards.v1";
  var LS_QUIZ_HISTORY = "verity.quiz_history.v1";
  var LS_SETTINGS = "zill.settings.v2";

  var BACKUP_SCHEMA = "verity.backup.v1";
  var MAX_BACKUP_BYTES = 8 * 1024 * 1024;
  var MAX_CUSTOM_CARDS = 1000;
  var MAX_QUIZ_SNAPSHOTS = 300;

  // Keys and value patterns that must NEVER leave the device in a backup
  var SECRET_KEY_RE = /(?:^|[._-])(?:keys?|secrets?|tokens?|passwords?|passphrases?|vault|auth|credentials?|cookies?|sessions?)(?:$|[._-])/i;
  var SECRET_VALUE_RE = /\b(?:sk-[a-zA-Z0-9_-]{16,}|AIza[0-9A-Za-z_-]{30,}|gsk_[a-zA-Z0-9]{20,}|ghp_[a-zA-Z0-9]{20,}|github_pat_[a-zA-Z0-9_]{20,}|xox[baprs]-[a-zA-Z0-9-]{16,})\b/g;

  function resolveKey(k) {
    return typeof global.verityStorageKey === "function" ? global.verityStorageKey(k) : k;
  }

  function getStore(customStore) {
    if (customStore) return customStore;
    if (global.VerityStorage && global.VerityStorage.store) return global.VerityStorage.store;
    try { return global.localStorage || null; } catch (_) { return null; }
  }

  function readJson(k, fallback, customStore) {
    var s = getStore(customStore);
    if (!s) return fallback;
    try {
      var raw = s.getItem(resolveKey(k));
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (_) {
      return fallback;
    }
  }

  function writeJson(k, value, customStore) {
    var s = getStore(customStore);
    if (!s) return false;
    try {
      s.setItem(resolveKey(k), JSON.stringify(value));
      return true;
    } catch (_) {
      return false;
    }
  }

  async function flushHosted() {
    if (global.VerityStorage && global.VerityStorage.hosted && typeof global.VerityStorage.flush === "function") {
      try { await global.VerityStorage.flush(); } catch (_) {}
    }
  }

  /* ---------- Direction helper (keeps Arabic-leading text RTL) ---------- */
  T.detectDir = function (text) {
    var s = String(text || "").replace(/^[\s\d\p{P}\p{S}]+/u, "");
    if (!s) return "ltr";
    var first = s[0];
    if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(first)) return "rtl";
    return "ltr";
  };

  /* ---------- Editable Custom Flashcards ---------- */
  function sanitizeCard(card) {
    if (!card || typeof card !== "object") return null;
    var front = String(card.front || "").trim().slice(0, 1200);
    var back = String(card.back || "").trim().slice(0, 2400);
    if (!front || !back) return null;
    var title = String(card.title || "Custom").trim().slice(0, 140) || "Custom";
    var source = String(card.source || "Manual card").trim().slice(0, 200) || "Manual card";
    var tags = Array.isArray(card.tags)
      ? card.tags.map(function (x) { return String(x || "").trim().slice(0, 40); }).filter(Boolean).slice(0, 8)
      : String(card.tags || "").split(/[,\s]+/).map(function (x) { return x.trim().slice(0, 40); }).filter(Boolean).slice(0, 8);
    var id = String(card.id || ("custom-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8))).slice(0, 120);
    return {
      id: id,
      front: front,
      back: back,
      title: title,
      source: source,
      tags: tags,
      custom: true,
      updatedAt: Number(card.updatedAt) || Date.now()
    };
  }

  T.loadCustomCards = function (customStore) {
    var raw = readJson(LS_CUSTOM_CARDS, [], customStore);
    if (!Array.isArray(raw)) return [];
    return raw.map(sanitizeCard).filter(Boolean).slice(0, MAX_CUSTOM_CARDS);
  };

  T.saveCustomCards = function (cards, customStore) {
    var clean = (Array.isArray(cards) ? cards : []).map(sanitizeCard).filter(Boolean).slice(0, MAX_CUSTOM_CARDS);
    return writeJson(LS_CUSTOM_CARDS, clean, customStore);
  };

  T.addCard = function (cardInput, customStore) {
    var card = sanitizeCard(Object.assign({}, cardInput, { updatedAt: Date.now() }));
    if (!card) throw new Error("Card front and back are required");
    var list = T.loadCustomCards(customStore);
    if (list.length >= MAX_CUSTOM_CARDS) throw new Error("Maximum custom card limit reached");
    list.unshift(card);
    if (!T.saveCustomCards(list, customStore)) throw new Error("Failed to save custom card");
    return card;
  };

  T.updateCard = function (id, patch, customStore) {
    var list = T.loadCustomCards(customStore);
    var idx = list.findIndex(function (c) { return c.id === id; });
    if (idx < 0) throw new Error("Card not found");
    var updated = sanitizeCard(Object.assign({}, list[idx], patch, { id: id, updatedAt: Date.now() }));
    if (!updated) throw new Error("Card front and back are required");
    list[idx] = updated;
    if (!T.saveCustomCards(list, customStore)) throw new Error("Failed to update custom card");
    return updated;
  };

  T.deleteCard = function (id, customStore) {
    var list = T.loadCustomCards(customStore);
    var next = list.filter(function (c) { return c.id !== id; });
    if (next.length === list.length) return false;
    return T.saveCustomCards(next, customStore);
  };

  T.collectAllCards = function (chats, visuals, customStore) {
    var collected = [];
    if (global.VerityStudy && typeof global.VerityStudy.collect === "function" && visuals) {
      collected = global.VerityStudy.collect(chats, visuals).map(function (c) {
        return Object.assign({}, c, {
          tags: c.title ? [c.title] : [],
          custom: false
        });
      });
    }
    var custom = T.loadCustomCards(customStore);
    var seen = new Set();
    var merged = [];
    // Custom cards take precedence over auto-collected duplicates
    custom.concat(collected).forEach(function (c) {
      var sig = JSON.stringify([String(c.front || "").trim(), String(c.back || "").trim()]);
      if (seen.has(sig)) return;
      seen.add(sig);
      merged.push(c);
    });
    return merged;
  };

  /* ---------- Anki TSV Export ---------- */
  function escapeTsvCell(str) {
    return String(str || "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/\t/g, "    ")
      .replace(/\n/g, "<br>");
  }

  function sanitizeAnkiTag(tag) {
    return String(tag || "")
      .trim()
      .replace(/\s+/g, "_")
      .replace(/[^\p{L}\p{N}_:-]/gu, "")
      .slice(0, 48);
  }

  T.toAnkiTSV = function (cards, options) {
    var opts = options || {};
    var includeHeaders = opts.headers !== false;
    var deckName = String(opts.deck || "Verity").replace(/[\r\n\t]+/g, " ").trim() || "Verity";
    var lines = [];
    if (includeHeaders) {
      lines.push("#separator:tab");
      lines.push("#html:true");
      lines.push("#deck:" + deckName);
      lines.push("#tags column:3");
    }
    (Array.isArray(cards) ? cards : []).forEach(function (c) {
      if (!c || !String(c.front || "").trim() || !String(c.back || "").trim()) return;
      var rawTags = ["verity"];
      if (c.title) rawTags.push(c.title);
      if (Array.isArray(c.tags)) rawTags = rawTags.concat(c.tags);
      var tagStr = Array.from(new Set(rawTags.map(sanitizeAnkiTag).filter(Boolean))).join(" ");
      var backWithSource = String(c.back || "").trim();
      if (c.source && opts.includeSource !== false) {
        backWithSource += "\n— " + String(c.source).trim();
      }
      lines.push(
        escapeTsvCell(c.front) + "\t" +
        escapeTsvCell(backWithSource) + "\t" +
        escapeTsvCell(tagStr)
      );
    });
    return lines.join("\n") + "\n";
  };

  /* ---------- Persistent Quiz History & Weak Points ---------- */
  T.extractExamSnapshots = function (chats, visuals) {
    var out = [];
    if (!visuals || typeof visuals.segments !== "function") return out;
    (Array.isArray(chats) ? chats : []).forEach(function (chat) {
      var chatId = String(chat && chat.id || "");
      var chatTs = Number(chat && (chat.updatedAt || chat.createdAt)) || 0;
      (Array.isArray(chat && chat.messages) ? chat.messages : []).forEach(function (msg, msgIdx) {
        if (!msg || msg.role !== "assistant" || !msg.content || msg.error || msg.interrupted) return;
        var widgetIdx = 0;
        visuals.segments(msg.content).forEach(function (part) {
          if (!part.widget) return;
          var wIdx = widgetIdx++;
          var w = part.widget;
          if (w.type !== "exam" || !Array.isArray(w.questions)) return;
          var answers = (msg.examAnswers && msg.examAnswers[wIdx]) || {};
          var answered = 0;
          var correct = 0;
          var missed = [];
          w.questions.forEach(function (q, qIdx) {
            var a = answers[qIdx];
            if (!Number.isInteger(a) || a < 0 || a >= (q.options || []).length) return;
            answered++;
            if (a === q.correct) {
              correct++;
            } else {
              missed.push({
                stem: String(q.stem || ""),
                selected: String(q.options[a] && q.options[a].label || ""),
                correct: String(q.options[q.correct] && q.options[q.correct].label || ""),
                why: String(q.options[q.correct] && q.options[q.correct].why || ""),
                source: String(q.sourceLabel || "")
              });
            }
          });
          if (answered === 0) return;
          var attemptId = chatId + "::" + msgIdx + "::" + wIdx;
          out.push({
            id: attemptId,
            title: String(w.title || "Untitled exam"),
            total: w.questions.length,
            answered: answered,
            correct: correct,
            accuracy: Math.round((100 * correct) / answered),
            missed: missed,
            ts: Number(msg.ts) || chatTs || Date.now()
          });
        });
      });
    });
    return out;
  };

  T.syncQuizHistory = function (chats, visuals, customStore) {
    var existing = readJson(LS_QUIZ_HISTORY, [], customStore);
    var map = new Map();
    (Array.isArray(existing) ? existing : []).forEach(function (item) {
      if (item && item.id) map.set(item.id, item);
    });
    var fresh = T.extractExamSnapshots(chats, visuals);
    fresh.forEach(function (snap) {
      var prev = map.get(snap.id);
      // Update snapshot if user answered more questions or score changed
      if (!prev || prev.answered !== snap.answered || prev.correct !== snap.correct) {
        map.set(snap.id, snap);
      }
    });
    var merged = Array.from(map.values())
      .sort(function (a, b) { return (Number(b.ts) || 0) - (Number(a.ts) || 0); })
      .slice(0, MAX_QUIZ_SNAPSHOTS);
    writeJson(LS_QUIZ_HISTORY, merged, customStore);
    return merged;
  };

  T.listWeakTopics = function (history) {
    var byTopic = new Map();
    (Array.isArray(history) ? history : []).forEach(function (h) {
      var title = String(h && h.title || "General");
      var entry = byTopic.get(title) || { title: title, attempts: 0, answered: 0, correct: 0, missed: [] };
      entry.attempts++;
      entry.answered += Number(h.answered) || 0;
      entry.correct += Number(h.correct) || 0;
      if (Array.isArray(h.missed)) {
        h.missed.forEach(function (m) {
          if (entry.missed.length < 40) entry.missed.push(m);
        });
      }
      byTopic.set(title, entry);
    });
    return Array.from(byTopic.values())
      .map(function (e) {
        return Object.assign(e, {
          accuracy: e.answered ? Math.round((100 * e.correct) / e.answered) : 0
        });
      })
      .sort(function (a, b) { return a.accuracy - b.accuracy || b.missed.length - a.missed.length; });
  };

  /* ---------- Safe Credential-Free Workspace Backup ---------- */
  function scrubSecrets(val, depth) {
    if (depth > 12) return null;
    if (typeof val === "string") {
      return val.replace(SECRET_VALUE_RE, "[REDACTED]");
    }
    if (Array.isArray(val)) {
      return val.map(function (item) { return scrubSecrets(item, depth + 1); });
    }
    if (val && typeof val === "object") {
      var out = {};
      Object.keys(val).forEach(function (k) {
        if (SECRET_KEY_RE.test(k)) return;
        out[k] = scrubSecrets(val[k], depth + 1);
      });
      return out;
    }
    return val;
  }

  T.exportBackup = function (customStore) {
    var settings = readJson(LS_SETTINGS, null, customStore);
    var safeSettings = null;
    if (settings && typeof settings === "object") {
      // Explicit allowlist of non-secret settings ONLY (never settings.keys)
      safeSettings = {
        temperature: typeof settings.temperature === "number" ? settings.temperature : 0.7,
        maxTokens: typeof settings.maxTokens === "number" ? settings.maxTokens : 4096,
        brand: typeof settings.brand === "string" ? settings.brand.slice(0, 60) : "Verity",
        persona: typeof settings.persona === "string" ? scrubSecrets(settings.persona.slice(0, 1200), 0) : "",
        showSources: settings.showSources !== false
      };
    }

    var payload = {
      schema: BACKUP_SCHEMA,
      exportedAt: new Date().toISOString(),
      credentialsIncluded: false,
      data: {
        chats: scrubSecrets(readJson(LS_CHATS, [], customStore), 0),
        memory: scrubSecrets(readJson(LS_MEMORY, [], customStore), 0),
        skills: scrubSecrets(readJson(LS_SKILLS, null, customStore), 0),
        study: scrubSecrets(readJson(LS_STUDY, {}, customStore), 0),
        customCards: scrubSecrets(T.loadCustomCards(customStore), 0),
        quizHistory: scrubSecrets(readJson(LS_QUIZ_HISTORY, [], customStore), 0),
        preferences: safeSettings
      }
    };
    return payload;
  };

  T.parseBackup = function (jsonText) {
    var raw = String(jsonText || "");
    if (raw.length > MAX_BACKUP_BYTES) throw new Error("Backup file exceeds 8 MB limit");
    var parsed;
    try { parsed = JSON.parse(raw); } catch (_) { throw new Error("Invalid JSON backup file"); }
    if (!parsed || typeof parsed !== "object" || parsed.schema !== BACKUP_SCHEMA) {
      throw new Error("Unsupported backup format (expected " + BACKUP_SCHEMA + ")");
    }
    if (!parsed.data || typeof parsed.data !== "object") {
      throw new Error("Backup is missing data payload");
    }
    return {
      schema: BACKUP_SCHEMA,
      exportedAt: String(parsed.exportedAt || ""),
      data: {
        chats: Array.isArray(parsed.data.chats) ? scrubSecrets(parsed.data.chats.slice(0, 200), 0) : [],
        memory: Array.isArray(parsed.data.memory) ? scrubSecrets(parsed.data.memory.slice(0, 300), 0) : [],
        skills: parsed.data.skills && typeof parsed.data.skills === "object" ? scrubSecrets(parsed.data.skills, 0) : null,
        study: parsed.data.study && typeof parsed.data.study === "object" ? scrubSecrets(parsed.data.study, 0) : {},
        customCards: Array.isArray(parsed.data.customCards)
          ? parsed.data.customCards.map(sanitizeCard).filter(Boolean).slice(0, MAX_CUSTOM_CARDS)
          : [],
        quizHistory: Array.isArray(parsed.data.quizHistory) ? scrubSecrets(parsed.data.quizHistory.slice(0, MAX_QUIZ_SNAPSHOTS), 0) : [],
        preferences: parsed.data.preferences && typeof parsed.data.preferences === "object"
          ? {
              temperature: typeof parsed.data.preferences.temperature === "number" ? parsed.data.preferences.temperature : undefined,
              maxTokens: typeof parsed.data.preferences.maxTokens === "number" ? parsed.data.preferences.maxTokens : undefined,
              brand: typeof parsed.data.preferences.brand === "string" ? parsed.data.preferences.brand.slice(0, 60) : undefined,
              persona: typeof parsed.data.preferences.persona === "string" ? scrubSecrets(parsed.data.preferences.persona.slice(0, 1200), 0) : undefined,
              showSources: typeof parsed.data.preferences.showSources === "boolean" ? parsed.data.preferences.showSources : undefined
            }
          : null
      }
    };
  };

  T.importBackup = function (jsonText, mode, customStore) {
    var backup = T.parseBackup(jsonText);
    var importMode = mode === "replace" ? "replace" : "merge";
    var stats = { chats: 0, memory: 0, customCards: 0, quizHistory: 0 };

    // Chats
    var curChats = importMode === "replace" ? [] : readJson(LS_CHATS, [], customStore);
    var chatMap = new Map();
    (Array.isArray(curChats) ? curChats : []).forEach(function (c) { if (c && c.id) chatMap.set(c.id, c); });
    backup.data.chats.forEach(function (c) {
      if (!c || !c.id) return;
      if (!chatMap.has(c.id) || importMode === "replace") {
        chatMap.set(c.id, c);
        stats.chats++;
      }
    });
    writeJson(LS_CHATS, Array.from(chatMap.values()).slice(0, 200), customStore);

    // Memory
    var curMem = importMode === "replace" ? [] : readJson(LS_MEMORY, [], customStore);
    var memMap = new Map();
    (Array.isArray(curMem) ? curMem : []).forEach(function (m) {
      if (m && m.text) memMap.set(m.id || m.text, m);
    });
    backup.data.memory.forEach(function (m) {
      if (!m || typeof m.text !== "string") return;
      var k = m.id || m.text;
      if (!memMap.has(k) || importMode === "replace") {
        memMap.set(k, m);
        stats.memory++;
      }
    });
    writeJson(LS_MEMORY, Array.from(memMap.values()).slice(0, 300), customStore);

    // Custom flashcards
    var curCards = importMode === "replace" ? [] : T.loadCustomCards(customStore);
    var cardMap = new Map();
    curCards.forEach(function (c) { cardMap.set(c.id, c); });
    backup.data.customCards.forEach(function (c) {
      if (!cardMap.has(c.id) || importMode === "replace") {
        cardMap.set(c.id, c);
        stats.customCards++;
      }
    });
    T.saveCustomCards(Array.from(cardMap.values()), customStore);

    // Quiz history
    var curQuiz = importMode === "replace" ? [] : readJson(LS_QUIZ_HISTORY, [], customStore);
    var quizMap = new Map();
    (Array.isArray(curQuiz) ? curQuiz : []).forEach(function (q) { if (q && q.id) quizMap.set(q.id, q); });
    backup.data.quizHistory.forEach(function (q) {
      if (!q || !q.id) return;
      if (!quizMap.has(q.id) || importMode === "replace") {
        quizMap.set(q.id, q);
        stats.quizHistory++;
      }
    });
    writeJson(LS_QUIZ_HISTORY, Array.from(quizMap.values()).slice(0, MAX_QUIZ_SNAPSHOTS), customStore);

    // Study progress (merge progress keys without wiping local reviews unless replace)
    if (backup.data.study && typeof backup.data.study === "object") {
      var curStudy = importMode === "replace" ? {} : readJson(LS_STUDY, {}, customStore);
      var mergedProgress = Object.assign({}, curStudy.progress || {}, backup.data.study.progress || {});
      var nextStudy = Object.assign({}, curStudy, backup.data.study, { progress: mergedProgress });
      writeJson(LS_STUDY, nextStudy, customStore);
    }

    // Safe settings preferences — NEVER touch existing settings.keys!
    if (backup.data.preferences) {
      var curSettings = readJson(LS_SETTINGS, {}, customStore);
      var preservedKeys = curSettings && typeof curSettings.keys === "object" ? curSettings.keys : undefined;
      var nextSettings = Object.assign({}, curSettings);
      Object.keys(backup.data.preferences).forEach(function (k) {
        if (backup.data.preferences[k] !== undefined && !SECRET_KEY_RE.test(k)) {
          nextSettings[k] = backup.data.preferences[k];
        }
      });
      if (preservedKeys !== undefined) nextSettings.keys = preservedKeys;
      writeJson(LS_SETTINGS, nextSettings, customStore);
    }

    if (backup.data.skills) {
      writeJson(LS_SKILLS, backup.data.skills, customStore);
    }

    return stats;
  };

  /* ---------- Bilingual Study Export (Markdown & Printable HTML) ---------- */
  function renderWidgetAsMarkdown(w, answers) {
    if (!w) return "";
    if (w.type === "flashcards" && Array.isArray(w.items)) {
      var out = ["### " + (w.title || "Flashcards"), ""];
      w.items.forEach(function (it, i) {
        out.push((i + 1) + ". **" + String(it.front || "").trim() + "**");
        out.push("   - " + String(it.back || "").trim());
      });
      return out.join("\n");
    }
    if (w.type === "exam" && Array.isArray(w.questions)) {
      var lines = ["### " + (w.title || "Practice Exam"), ""];
      w.questions.forEach(function (q, i) {
        lines.push("**Q" + (i + 1) + ".** " + String(q.stem || "").trim());
        (q.options || []).forEach(function (opt, j) {
          var mark = answers && answers[i] === j ? " *(your choice)*" : "";
          lines.push("  - " + String.fromCharCode(65 + j) + ") " + String(opt.label || "").trim() + mark);
        });
        var corr = q.options && q.options[q.correct];
        if (corr) {
          lines.push("  > **Answer:** " + String.fromCharCode(65 + q.correct) + ") " + String(corr.label || "").trim() + (corr.why ? " — " + corr.why : ""));
        }
        if (q.sourceLabel) lines.push("  > *Source: " + q.sourceLabel + "*");
        lines.push("");
      });
      return lines.join("\n");
    }
    return "";
  }

  T.chatToMarkdown = function (chat, visuals) {
    if (!chat || typeof chat !== "object") return "";
    var title = String(chat.title || "Verity Study Session").trim();
    var lines = ["# " + title, "", "_Exported from Verity on " + new Date().toISOString().slice(0, 10) + "_", ""];
    (Array.isArray(chat.messages) ? chat.messages : []).forEach(function (m) {
      if (!m || m.error || !m.content) return;
      var roleLabel = m.role === "user" ? "Student" : "Verity";
      lines.push("## " + roleLabel);
      lines.push("");
      if (m.role === "assistant" && visuals && typeof visuals.segments === "function") {
        var wIdx = 0;
        visuals.segments(m.content).forEach(function (part) {
          if (part.widget) {
            var idx = wIdx++;
            var md = renderWidgetAsMarkdown(part.widget, (m.examAnswers || {})[idx]);
            if (md) lines.push(md, "");
          } else if (part.text && part.text.trim()) {
            lines.push(part.text.trim(), "");
          }
        });
      } else {
        lines.push(String(m.content).trim(), "");
      }
    });
    return lines.join("\n").trim() + "\n";
  };

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  T.chatToPrintableHtml = function (chat, visuals) {
    var md = T.chatToMarkdown(chat, visuals);
    var title = String((chat && chat.title) || "Verity Study Notes");
    var bodyHtml = md.split(/\n{2,}/).map(function (block) {
      var trimmed = block.trim();
      if (!trimmed) return "";
      var dir = T.detectDir(trimmed.replace(/^[#>*\-\d.\s]+/, ""));
      if (/^###\s+/.test(trimmed)) return '<h3 dir="' + dir + '">' + escapeHtml(trimmed.replace(/^###\s+/, "")) + "</h3>";
      if (/^##\s+/.test(trimmed)) return '<h2 dir="' + dir + '">' + escapeHtml(trimmed.replace(/^##\s+/, "")) + "</h2>";
      if (/^#\s+/.test(trimmed)) return '<h1 dir="' + dir + '">' + escapeHtml(trimmed.replace(/^#\s+/, "")) + "</h1>";
      return '<p dir="' + dir + '">' + escapeHtml(trimmed).replace(/\n/g, "<br>") + "</p>";
    }).join("\n");

    return [
      "<!doctype html>",
      '<html lang="en"><head><meta charset="utf-8">',
      "<title>" + escapeHtml(title) + " · Verity</title>",
      "<style>",
      "body{font-family:'IBM Plex Sans Arabic',system-ui,-apple-system,sans-serif;max-width:780px;margin:2rem auto;padding:0 1.25rem;line-height:1.75;color:#111;background:#fff}",
      "h1{border-bottom:2px solid #e5e7eb;padding-bottom:.4rem}h2{margin-top:1.8rem;color:#1f2937}p{margin:.75rem 0;unicode-bidi:plaintext}",
      "@media print{body{margin:0;max-width:none}}",
      "</style></head><body>",
      bodyHtml,
      "</body></html>"
    ].join("\n");
  };

  /* ---------- Browser Download Helper ---------- */
  function triggerDownload(filename, content, mime) {
    var blob = new Blob([content], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  /* ---------- Interactive UI Mount (study-export.html) ---------- */
  T.mount = function (doc, root) {
    var visuals = global.VerityVisuals || null;
    function el(tag, cls, text) {
      var node = doc.createElement(tag);
      if (cls) node.className = cls;
      if (text !== undefined) node.textContent = text;
      return node;
    }

    function readChats() {
      var c = readJson(LS_CHATS, []);
      return Array.isArray(c) ? c : [];
    }

    var chats = readChats();
    var quizHistory = T.syncQuizHistory(chats, visuals);

    /* 1. Flashcards & Anki Export Section */
    var cardSec = el("section", "dash-card toolkit-section");
    cardSec.appendChild(el("h2", "", "Flashcards & Anki Export"));
    var cardSummary = el("p", "toolkit-muted", "");
    var cardActions = el("div", "toolkit-row");
    var exportAnkiBtn = el("button", "btn btn--primary", "Export all cards to Anki (.tsv)");
    exportAnkiBtn.type = "button";
    cardActions.appendChild(exportAnkiBtn);

    var addForm = el("div", "toolkit-form");
    var frontInput = el("textarea", "input toolkit-textarea");
    frontInput.rows = 2;
    frontInput.placeholder = "Front (Question / Term)";
    frontInput.setAttribute("aria-label", "Flashcard front");
    var backInput = el("textarea", "input toolkit-textarea");
    backInput.rows = 2;
    backInput.placeholder = "Back (Answer / Explanation)";
    backInput.setAttribute("aria-label", "Flashcard back");
    var metaRow = el("div", "toolkit-row");
    var topicInput = el("input", "input");
    topicInput.placeholder = "Topic / Lecture (optional)";
    topicInput.setAttribute("aria-label", "Flashcard topic");
    var sourceInput = el("input", "input");
    sourceInput.placeholder = "Source page (e.g. Lecture 3 · p.12)";
    sourceInput.setAttribute("aria-label", "Flashcard source");
    var addBtn = el("button", "btn btn--ghost", "Add custom card");
    addBtn.type = "button";
    metaRow.append(topicInput, sourceInput, addBtn);
    addForm.append(frontInput, backInput, metaRow);

    var cardStatus = el("p", "toolkit-status", "");
    cardStatus.setAttribute("role", "status");
    var cardList = el("div", "toolkit-list");

    function paintCards() {
      var all = T.collectAllCards(readChats(), visuals);
      var customCount = all.filter(function (c) { return c.custom; }).length;
      cardSummary.textContent = all.length + " total cards (" + customCount + " custom, " + (all.length - customCount) + " from chats/missed exam items).";
      exportAnkiBtn.disabled = all.length === 0;
      exportAnkiBtn.onclick = function () {
        var tsv = T.toAnkiTSV(all, { deck: "Verity" });
        triggerDownload("verity-anki-cards.tsv", tsv, "text/tab-separated-values;charset=utf-8");
        cardStatus.textContent = "Exported " + all.length + " cards for Anki (File -> Import in Anki).";
      };

      cardList.replaceChildren();
      all.slice(0, 60).forEach(function (c) {
        var item = el("article", "toolkit-item");
        var head = el("div", "toolkit-item-head");
        var q = el("strong", "", c.front);
        q.dir = T.detectDir(c.front);
        var badge = el("span", "toolkit-badge", c.custom ? "Custom" : (c.title || "Auto"));
        head.append(q, badge);
        var ans = el("p", "", c.back);
        ans.dir = T.detectDir(c.back);
        var src = el("small", "toolkit-muted", c.source || "");
        item.append(head, ans, src);
        if (c.custom) {
          var del = el("button", "btn btn--ghost toolkit-sm", "Delete");
          del.type = "button";
          del.onclick = async function () {
            T.deleteCard(c.id);
            await flushHosted();
            paintCards();
          };
          item.appendChild(del);
        }
        cardList.appendChild(item);
      });
    }

    addBtn.onclick = async function () {
      try {
        T.addCard({
          front: frontInput.value,
          back: backInput.value,
          title: topicInput.value || "Custom",
          source: sourceInput.value || "Manual card"
        });
        await flushHosted();
        frontInput.value = "";
        backInput.value = "";
        sourceInput.value = "";
        cardStatus.textContent = "Custom card saved.";
        paintCards();
      } catch (e) {
        cardStatus.textContent = e.message || "Could not save card.";
      }
    };

    cardSec.append(cardSummary, cardActions, addForm, cardStatus, cardList);
    root.appendChild(cardSec);
    paintCards();

    /* 2. Quiz History & Weak Topics Section */
    var quizSec = el("section", "dash-card toolkit-section");
    quizSec.appendChild(el("h2", "", "Quiz History & Weak Topics"));
    var weak = T.listWeakTopics(quizHistory);
    if (!weak.length) {
      quizSec.appendChild(el("p", "toolkit-muted", "No completed exam attempts recorded yet."));
    } else {
      weak.forEach(function (t) {
        var row = el("div", "toolkit-item");
        var head = el("div", "toolkit-item-head");
        var titleEl = el("strong", "", t.title);
        titleEl.dir = T.detectDir(t.title);
        head.append(titleEl, el("span", "toolkit-badge", t.accuracy + "% (" + t.correct + "/" + t.answered + ")"));
        row.appendChild(head);
        if (t.missed.length) {
          var det = el("details", "");
          det.appendChild(el("summary", "", t.missed.length + " missed question(s) to review"));
          t.missed.slice(0, 15).forEach(function (m) {
            var p = el("p", "", m.stem + " → " + m.correct + (m.source ? " [" + m.source + "]" : ""));
            p.dir = T.detectDir(m.stem);
            det.appendChild(p);
          });
          row.appendChild(det);
        }
        quizSec.appendChild(row);
      });
    }
    root.appendChild(quizSec);

    /* 3. Bilingual Study Notes Export */
    var noteSec = el("section", "dash-card toolkit-section");
    noteSec.appendChild(el("h2", "", "Export Study Sessions (Markdown / Print PDF)"));
    if (!chats.length) {
      noteSec.appendChild(el("p", "toolkit-muted", "No saved chats yet."));
    } else {
      var select = el("select", "input");
      select.setAttribute("aria-label", "Select chat to export");
      chats.forEach(function (c, i) {
        var opt = el("option", "", (c.title || ("Session " + (i + 1))) + " (" + (c.messages ? c.messages.length : 0) + " msgs)");
        opt.value = String(i);
        select.appendChild(opt);
      });
      var expRow = el("div", "toolkit-row");
      var mdBtn = el("button", "btn btn--ghost", "Download Markdown (.md)");
      var htmlBtn = el("button", "btn btn--ghost", "Download Printable HTML (PDF)");
      mdBtn.type = htmlBtn.type = "button";
      mdBtn.onclick = function () {
        var c = chats[Number(select.value) || 0];
        if (!c) return;
        triggerDownload("verity-notes.md", T.chatToMarkdown(c, visuals), "text/markdown;charset=utf-8");
      };
      htmlBtn.onclick = function () {
        var c = chats[Number(select.value) || 0];
        if (!c) return;
        triggerDownload("verity-notes-print.html", T.chatToPrintableHtml(c, visuals), "text/html;charset=utf-8");
      };
      expRow.append(select, mdBtn, htmlBtn);
      noteSec.appendChild(expRow);
    }
    root.appendChild(noteSec);

    /* 4. Credential-Free Backup Export / Import */
    var bakSec = el("section", "dash-card toolkit-section");
    bakSec.appendChild(el("h2", "", "Safe Workspace Backup (No API Keys)"));
    bakSec.appendChild(el("p", "toolkit-muted", "Exports chats, memory, skills, study progress, custom cards and quiz history. API keys and vault secrets are strictly excluded."));
    var bakRow = el("div", "toolkit-row");
    var expBakBtn = el("button", "btn btn--primary", "Download Backup (.json)");
    expBakBtn.type = "button";
    var fileInput = el("input", "input");
    fileInput.type = "file";
    fileInput.accept = "application/json,.json";
    fileInput.setAttribute("aria-label", "Import backup JSON");
    var bakStatus = el("p", "toolkit-status", "");
    bakStatus.setAttribute("role", "status");

    expBakBtn.onclick = function () {
      var payload = T.exportBackup();
      triggerDownload("verity-backup-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
      bakStatus.textContent = "Backup downloaded (credentials excluded).";
    };

    fileInput.onchange = async function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      try {
        var text = await f.text();
        var stats = T.importBackup(text, "merge");
        await flushHosted();
        bakStatus.textContent = "Merged backup: +" + stats.chats + " chats, +" + stats.memory + " memory items, +" + stats.customCards + " cards, +" + stats.quizHistory + " quiz records.";
        paintCards();
      } catch (e) {
        bakStatus.textContent = "Import failed: " + (e.message || "invalid file");
      } finally {
        fileInput.value = "";
      }
    };

    bakRow.append(expBakBtn, fileInput);
    bakSec.append(bakRow, bakStatus);
    root.appendChild(bakSec);
  };

  global.VerityStudyTools = T;
  if (typeof module !== "undefined" && module.exports) module.exports = T;
})(typeof window !== "undefined" ? window : globalThis);
