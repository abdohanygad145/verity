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
  function serverSearch(){return !!(window.Server&&window.Server.canSearch&&window.Server.canSearch());}
  function googleRequest(term,key,medical,body){
    if(!key&&serverSearch())return window.Server.search(term,medical).then(function(r){return {json:r.ok?r.data:null};});
    return timedFetch("https://google.serper.dev/search",{method:"POST",headers:{"X-API-KEY":key,"Content-Type":"application/json"},body:JSON.stringify(body)});
  }
  function serper(term, key) {
    return googleRequest(term,key,false,{q:term,num:5}).then(function (r) {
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

  /* ---------- PubMed (للأسئلة الطبية) ---------- */
  var MED = /(troponin|myocard|infarct|cardiac|heart|renal|kidney|hepat|liver|dos(e|age)|therapy|treat|diagnos|syndrome|disease|cancer|tumou?r|infect|antibiotic|insulin|diabet|thyroid|an(a)?emia|stroke|sepsis|clinical|patient|pathophys|physiolog|anatom|enzym|receptor|hormon|neuron|muscle|bone|lung|blood|surg|drug|mechanism|guideline|ecg|ekg|arter|ven|pressure|volume|preload|afterload|قلب|كلى|كبد|جرع|علاج|تشخيص|مرض|سرطان|عدوى|مضاد حيوي|أنسولين|انسولين|سكر|غدة|أنيميا|انيميا|جلطة|تسمم|فسيولوج|تشريح|هرمون|عصب|عضل|عضم|رئة|دم|جراح|دواء|ضغط|حجم|بطين)/i;

  function isMedical(question) { return MED.test(String(question || "")); }

  function pubmed(term) {
    var es = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=3&sort=relevance&term=" +
      encodeURIComponent(term);
    return timedFetch(es).then(function (r) {
      var ids = (r.json && r.json.esearchresult && r.json.esearchresult.idlist) || [];
      if (!ids.length) return [];
      var sm = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=" + ids.join(",");
      return timedFetch(sm).then(function (r2) {
        var res = (r2.json && r2.json.result) || {};
        return ids.map(function (id) {
          var it = res[id];
          if (!it) return null;
          var authors = (it.authors || []).slice(0, 2).map(function (a) { return a.name; }).join(", ");
          var meta = [it.source, it.pubdate, authors].filter(Boolean).join(" · ");
          return {
            title: clean(it.title || ""),
            url: "https://pubmed.ncbi.nlm.nih.gov/" + id + "/",
            site: "PubMed",
            snippet: clean(meta + ". " + (it.title || "")).slice(0, 240)
          };
        }).filter(Boolean);
      });
    });
  }

  /* ---------- ملخص ويكيبيديا الحقيقي ---------- */
  function wikiSummary(hit) {
    var m = /^https:\/\/([a-z]+)\.wikipedia\.org\/wiki\/(.+)$/.exec(hit.url || "");
    if (!m) return Promise.resolve(hit);
    var host = m[1] + ".wikipedia.org";
    var title = decodeURIComponent(m[2]);
    var url = "https://" + host + "/api/rest_v1/page/summary/" + encodeURIComponent(title.replace(/ /g, "_"));
    return timedFetch(url).then(function (r) {
      var j = r.json || {};
      if (j.extract) hit.snippet = clean(j.extract).slice(0, 320);
      if (j.description && !hit.title) hit.title = clean(j.description);
      return hit;
    }).catch(function () { return hit; });
  }

  /* ---------- فلترة الصلة: أي نتيجة لازم تشترك في كلمة مع السؤال ---------- */
  function termsOf(question) {
    var q = clean(String(question || ""));
    var words = q.split(/\s+/).filter(function (w) {
      return w.length >= 4 && !STOP.test(w);
    });
    return words.map(function (w) { return w.toLowerCase(); }).slice(0, 14);
  }

  function isRelevant(r, terms) {
    if (!terms.length) return true;
    var hay = ((r.title || "") + " " + (r.snippet || "") + " " + (r.site || "")).toLowerCase();
    for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) !== -1) return true;
    return false;
  }

  W.run = function (o) {
    o = o || {};
    var queries = (o.queries || []).filter(Boolean);
    if (!queries.length) return Promise.resolve({ queries: [], results: [], usedKey: false, attempted: false });
    var key = String((o.keys && o.keys.search) || "").trim();
    var question = String(o.question || queries[0] || "");
    var terms = termsOf(question);
    var medical = isMedical(question);

    var tasks = [];
    queries.forEach(function (term) {
      tasks.push(wiki(term));
      tasks.push(ddg(term));
      if (!o.localOnly && (key || serverSearch())) tasks.push(serper(term, key));
    });
    if (medical) tasks.push(pubmed(queries[0]));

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
        // أي نتيجة مش بتشترك في كلمة مع السؤال بتتشال
        out = out.filter(function (r) { return isRelevant(r, terms); });
        // نوسّع ملخص أول نتيجة ويكيبيديا بملخص المقال الحقيقي
        var firstWiki = out.filter(function (r) { return /wikipedia\.org/.test(r.url); })[0];
        var enrich = firstWiki ? wikiSummary(firstWiki) : Promise.resolve(null);
        return enrich.then(function () {
          // أقل من نتيجتين معناه إن مفيش بحث يستحق إنه يتعرض
          if (out.length < 2) out = [];
          return { queries: queries, results: out.slice(0, MAX_RESULTS), usedKey: !!key, attempted: true, medical: medical };
        });
      });
  };


  // Clinical retrieval uses a separate, conservative evidence channel.
  var CLINICAL_DOMAINS = ["who.int","cdc.gov","nih.gov","fda.gov","nice.org.uk","nhs.uk","escardio.org","acc.org","heart.org","idsociety.org","diabetesjournals.org","kdigo.org","ginasthma.org","goldcopd.org","acog.org","aap.org","cochrane.org","aafp.org","msdmanuals.com"];
  function trustedClinical(url) {
    try {
      var u = new window.URL(url);
      return u.protocol === "https:" && CLINICAL_DOMAINS.some(function (host) {
        return u.hostname === host || u.hostname.endsWith("." + host);
      });
    } catch (_) { return false; }
  }

  function clinicalGoogle(term, key) {
    var sites = "(site:who.int OR site:nih.gov OR site:cdc.gov OR site:nice.org.uk OR site:nhs.uk OR site:escardio.org OR site:heart.org OR site:idsociety.org OR site:kdigo.org OR site:diabetesjournals.org OR site:msdmanuals.com)";
    return googleRequest(term,key,true,{q:term+" "+sites,num:8}).then(function (r) {
      return ((r.json && r.json.organic) || []).filter(function (x) {
        return trustedClinical(x.link) && clean(x.snippet).length >= 40;
      }).map(function (x) {
        return { title: clean(x.title), url: x.link, site: siteOf(x.link),
          snippet: clean(x.snippet).slice(0, 900), evidenceType: "search excerpt", date: clean(x.date || "") };
      });
    });
  }

  function clinicalPubMed(term) {
    var base = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
    var url = base + "esearch.fcgi?db=pubmed&retmode=json&retmax=5&sort=relevance&term=" + encodeURIComponent(term);
    return timedFetch(url).then(function (r) {
      var ids = ((r.json && r.json.esearchresult && r.json.esearchresult.idlist) || []).filter(function (id) { return /^\d+$/.test(id); });
      if (!ids.length) return [];
      var ctl = new AbortController();
      var timer = setTimeout(function () { ctl.abort(); }, TIMEOUT);
      return fetch(base + "efetch.fcgi?db=pubmed&retmode=xml&id=" + ids.join(","), { signal: ctl.signal })
        .then(function (response) { if (!response.ok) throw Error("PubMed fetch"); return response.text(); })
        .then(function (xml) {
          var doc = new DOMParser().parseFromString(xml, "application/xml");
          if (doc.querySelector("parsererror")) return [];
          return Array.from(doc.querySelectorAll("PubmedArticle")).map(function (article) {
            function get(selector) { var n = article.querySelector(selector); return n ? clean(n.textContent) : ""; }
            var id = get("MedlineCitation > PMID");
            var abs = Array.from(article.querySelectorAll("Article > Abstract > AbstractText")).map(function (n) {
              return clean((n.getAttribute("Label") || "") + " " + n.textContent);
            }).join(" ");
            if (!/^\d+$/.test(id) || abs.length < 80) return null;
            return { title: get("ArticleTitle"), url: "https://pubmed.ncbi.nlm.nih.gov/" + id + "/", site: "PubMed",
              snippet: abs.slice(0, 2400), evidenceType: "abstract", date: get("JournalIssue PubDate Year") || get("JournalIssue PubDate MedlineDate") };
          }).filter(Boolean);
        }).catch(function () { return []; }).finally(function () { clearTimeout(timer); });
    });
  }

  W.runClinical = function (o) {
    o = o || {};
    var queries = (o.queries || []).filter(function (q) { return typeof q === "string" && q.trim(); }).slice(0, 3);
    var key = String((o.keys && o.keys.search) || "").trim();
    var tasks = [];
    // Sequential PubMed queries reduce load on the public NCBI endpoint.
    var pub = Promise.resolve([]);
    queries.slice(0, 2).forEach(function (q) {
      pub = pub.then(function (previous) { return clinicalPubMed(q).then(function (next) { return previous.concat(next); }); });
    });
    tasks.push(pub);
    if (!o.localOnly && (key || serverSearch())) queries.slice(0, 2).forEach(function (q) { tasks.push(clinicalGoogle(q, key)); });
    return Promise.all(tasks.map(function (p) { return p.catch(function () { return []; }); })).then(function (groups) {
      var seen = new Set(), out = [];
      // Keep both official search excerpts and actual abstracts; neither is full-text review.
      var ordered = groups.slice(1).concat(groups.slice(0, 1));
      ordered.forEach(function (group) {
        group.forEach(function (r) {
          if (!trustedClinical(r.url) || !r.snippet || seen.has(r.url)) return;
          seen.add(r.url); out.push(r);
        });
      });
      var google = out.filter(function (r) { return r.evidenceType === "search excerpt"; }).slice(0, 4);
      var pubmed = out.filter(function (r) { return r.evidenceType === "abstract"; }).slice(0, 4);
      return { queries: queries, results: google.concat(pubmed), attempted: true,
        googleConfigured: !o.localOnly && (!!key || serverSearch()), googleResults: google.length, pubmedResults: pubmed.length };
    });
  };
  // Public documentation and health-topic search. No credentials required.
  W.documentation = function(term) {
    return timedFetch("https://developer.mozilla.org/api/v1/search?locale=en-US&q="+encodeURIComponent(term)).then(function(r){
      return (Array.isArray(r.json?.documents)?r.json.documents:[]).slice(0,5).filter(function(d){return typeof d.mdn_url==="string"&&/^\/en-US\/docs\//.test(d.mdn_url);}).map(function(d){return {url:"https://developer.mozilla.org"+d.mdn_url,title:clean(d.title),site:"MDN Web Docs",snippet:clean(d.summary||"").slice(0,900),evidenceType:"documentation excerpt"};});
    });
  };
  var medlineCache=new Map(),lastMedline=0;
  W.medline = async function(term) {
    var t=Date.now(),cached=medlineCache.get(term);
    // NLM asks callers to cache search results for 12–24 hours. PubMed and other enabled search still run.
    if(cached&&t-cached.at<12*3600000)return cached.rows.map(r=>({...r,cached:true}));
    if(t-lastMedline<1500)return [];
    lastMedline=t;
    try {
      const res=await fetch("https://wsearch.nlm.nih.gov/ws/query?db=healthTopics&rettype=brief&retmax=4&tool=verity&term="+encodeURIComponent(term),{signal:AbortSignal.timeout(9000),credentials:"omit"});
      if(!res.ok)return [];
      const doc=new DOMParser().parseFromString(await res.text(),"application/xml");if(doc.querySelector("parsererror"))return [];
      const rows=[...doc.querySelectorAll("document")].map(d=>({url:d.getAttribute("url"),title:clean(d.querySelector('content[name="title"]')?.textContent),site:"MedlinePlus, National Library of Medicine",snippet:clean(d.querySelector('content[name="FullSummary"],content[name="fullSummary"]')?.textContent).slice(0,1500),evidenceType:"health-topic summary"})).filter(r=>r.snippet.length>=60&&/^https:\/\/medlineplus\.gov\/[a-z0-9]+\.html$/i.test(r.url||""));
      medlineCache.set(term,{at:t,rows});if(medlineCache.size>25)medlineCache.delete(medlineCache.keys().next().value);return rows;
    }catch(_){return [];}
  };
  W.trustedClinical = trustedClinical;

  W.isMedical = isMedical;
  W.siteOf = siteOf;
  window.WebSearch = W;
})(window);
