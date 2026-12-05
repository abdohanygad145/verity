/* ============================================================
   search.js — طبقة البحث على الويب
   ------------------------------------------------------------
   بتشتغل من غير أي مفتاح: ويكيبيديا (REST) + DuckDuckGo (instant answers).
   ولو فيه مفتاح بحث اختياري (Serper) بتجيب نتايج جوجل كمان.

   الواجهة:
     WebSearch.buildQueries(question) -> [q1, q2]
     WebSearch.run({queries, keys}) -> Promise<{queries, results, usedKey, attempted}>
     results[i] = {title, url, site, snippet}
   ============================================================ */
(function (window) {
  "use strict";

  var W = {};
  var TIMEOUT = 9000;
  var MAX_RESULTS = 6;
  var AR = /[\u0600-\u06FF]/;

  function timedFetch(url, opts) {
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, TIMEOUT);
    var o = {};
    Object.keys(opts || {}).forEach(function (k) { o[k] = opts[k]; });
    o.signal = ctl.signal;
    return fetch(url, o)
      .then(function (res) {
        return res.json().catch(function () { return null; }).then(function (json) {
          return { ok: res.ok, status: res.status, json: json };
        });
      })
      .catch(function () { return { ok: false, status: 0, json: null }; })
      .then(function (r) { clearTimeout(timer); return r; });
  }

  function siteOf(url) {
    try { return new window.URL(url).hostname.replace(/^www\./, ""); } catch (e) { return ""; }
  }

  function clean(s) {
    return String(s || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'")
      .replace(/&amp;/g, "&")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* ---------- ويكيبيديا ---------- */
  function wiki(term) {
    var ar = AR.test(term);
    var host = ar ? "ar.wikipedia.org" : "en.wikipedia.org";
    var site = ar ? "ويكيبيديا" : "Wikipedia";
    var url = "https://" + host + "/w/rest.php/v1/search/page?q=" + encodeURIComponent(term) + "&limit=3";
    return timedFetch(url).then(function (r) {
      var pages = (r.json && r.json.pages) || [];
      return pages.slice(0, 3).map(function (p) {
        var key = p.key || p.title || "";
        return {
          title: clean(p.title || key),
          url: "https://" + host + "/wiki/" + encodeURIComponent(key),
          site: site,
          snippet: clean(p.description || p.excerpt || "").slice(0, 240)
        };
      });
    });
  }

  /* ---------- DuckDuckGo ---------- */
  function ddg(term) {
    var url = "https://api.duckduckgo.com/?q=" + encodeURIComponent(term) + "&format=json&no_html=1&skip_disambig=1&t=verity";
    return timedFetch(url).then(function (r) {
      var j = r.json || {};
      var out = [];
      if (j.AbstractText && j.AbstractURL) {
        out.push({
          title: clean(j.Heading || j.AbstractSource || "DuckDuckGo"),
          url: j.AbstractURL,
          site: siteOf(j.AbstractURL) || "DuckDuckGo",
          snippet: clean(j.AbstractText).slice(0, 240)
        });
      }
      (j.Results || []).slice(0, 2).forEach(function (x) {
        if (x && x.FirstURL) {
          out.push({ title: clean(x.Text).slice(0, 90), url: x.FirstURL, site: siteOf(x.FirstURL), snippet: clean(x.Text).slice(0, 240) });
        }
      });
      (j.RelatedTopics || []).forEach(function (x) {
        if (!x || out.length >= 4) return;
        if (x.FirstURL) {
          out.push({ title: clean(x.Text).slice(0, 90), url: x.FirstURL, site: siteOf(x.FirstURL), snippet: clean(x.Text).slice(0, 240) });
        } else if (x.Topics) {
          x.Topics.slice(0, 1).forEach(function (y) {
            if (y && y.FirstURL && out.length < 4) {
              out.push({ title: clean(y.Text).slice(0, 90), url: y.FirstURL, site: siteOf(y.FirstURL), snippet: clean(y.Text).slice(0, 240) });
            }
          });
        }
      });
      return out;
    });
  }

  /* ---------- Serper (مفتاح اختياري) ---------- */
  function serper(term, key) {
    return timedFetch("https://google.serper.dev/search", {
      method: "POST",
      headers: { "X-API-KEY": key, "Content-Type": "application/json" },
      body: JSON.stringify({ q: term, num: 5 })
    }).then(function (r) {
      var organic = (r.json && r.json.organic) || [];
      return organic.slice(0, 5).map(function (x) {
        return {
          title: clean(x.title),
          url: x.link,
          site: siteOf(x.link),
          snippet: clean(x.snippet).slice(0, 240)
        };
      });
    });
  }

  /* ---------- الاستعلامات ---------- */
  var STOP = /^(من|في|على|عن|إلى|الى|هو|هي|اللي|التي|الذي|ايه|إيه|ليه|ازاي|إزاي|امتى|إمتى|فين|كام|هل|ما|ماذا|كيف|متى|أين|لماذا|و|أو|ثم|ده|دي|بس|يعني|كده|عشان|لأن|لان|كان|كانت|يكون|بي|ب|the|a|an|is|are|was|were|of|to|in|on|for|and|or|what|how|why|when|where|which|who|do|does|did)$/i;

  W.buildQueries = function (question) {
    var q = clean(String(question || "").replace(/[#*_>`]/g, " ")).slice(0, 160);
    if (!q) return [];
    var out = [q];

    // الكلمات المفتاحية بعد شيل أدوات الاستفهام
    var words = q.split(/\s+/).filter(function (w) { return w.length > 2 && !STOP.test(w); });
    var key = words.slice(0, 8).join(" ").trim();
    if (key && key !== q && key.length > 3) out.push(key);

    // لو السؤال عربي وفيه مصطلح إنجليزي، ابحث بالمصطلح لوحده كمان
    var latin = (q.match(/[A-Za-z][A-Za-z0-9-]{2,}/g) || []).slice(0, 4).join(" ").trim();
    if (latin && latin.length > 3 && out.indexOf(latin) === -1) out.push(latin);

    return out.slice(0, 3);
  };

  W.hasKey = function (keys) {
    return !!(keys && String(keys.search || "").trim());
  };

  W.run = function (o) {
    o = o || {};
    var queries = (o.queries || []).filter(Boolean);
    if (!queries.length) return Promise.resolve({ queries: [], results: [], usedKey: false, attempted: false });
    var key = String((o.keys && o.keys.search) || "").trim();

    var tasks = [];
    queries.forEach(function (term) {
      tasks.push(wiki(term));
      tasks.push(ddg(term));
      if (key) tasks.push(serper(term, key));
    });

    return Promise.all(tasks.map(function (p) { return p.catch(function () { return []; }); }))
      .then(function (lists) {
        var seen = {}, out = [];
        lists.forEach(function (list) {
          (list || []).forEach(function (r) {
            if (!r || !r.url || seen[r.url]) return;
            seen[r.url] = 1;
            out.push(r);
          });
        });
        return { queries: queries, results: out.slice(0, MAX_RESULTS), usedKey: !!key, attempted: true };
      });
  };

  W.siteOf = siteOf;
  window.WebSearch = W;
})(window);
