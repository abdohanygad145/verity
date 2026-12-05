/* Verity — the server seam.

   Guest chat and the browser live here. Nothing else in the app talks to the
   server, so the whole backend can move without touching the UI.

   Shapes:
     Server.chat({messages, mode, lang, search, temperature, maxTokens})
       -> {ok:true, text, sources, guest, deep}
       -> {ok:false, code:"daily_limit"|"forbidden"|"network"|"http"|"bad", message, status}
     Server.browse({url})
       -> {ok:true, url, title, text}
       -> {ok:false, code, message, status}
     Server.linkTelegram(phone) -> same idea (not live yet)
*/
(function (global) {
  "use strict";

  var SERVER_BASE = "https://verity.verity-study.workers.dev";

  function configured() { return !!SERVER_BASE; }

  function post(path, body) {
    if (!configured()) return Promise.resolve({ ok: false, code: "no-server", message: "The server is not set up yet." });
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, 60000);
    return fetch(SERVER_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {}),
      signal: ctl.signal
    }).then(function (res) {
      return res.text().then(function (t) {
        var data = null;
        try { data = t ? JSON.parse(t) : {}; } catch (e) { data = null; }
        if (res.ok) return { ok: true, data: data || {} };
        var code = "http";
        if (res.status === 429) code = "daily_limit";
        else if (res.status === 403) code = "forbidden";
        else if (res.status === 413) code = "too_big";
        else if (res.status >= 500) code = "unavailable";
        return {
          ok: false, code: code, status: res.status,
          message: (data && (data.message || data.error)) || ""
        };
      });
    }).catch(function (err) {
      clearTimeout(timer);
      if (err && err.name === "AbortError") return { ok: false, code: "timeout", message: "The server took too long to answer." };
      return { ok: false, code: "network", message: "Could not reach the server." };
    }).then(function (r) { clearTimeout(timer); return r; });
  }

  function chat(o) {
    o = o || {};
    var body = {
      messages: (o.messages || []).map(function (m) { return { role: m.role, content: String(m.content || "") }; }),
      mode: o.mode === "deep" ? "deep" : (o.mode === "fast" ? "fast" : "auto"),
      lang: o.lang || "ar"
    };
    if (typeof o.search === "boolean") body.search = o.search;
    if (typeof o.temperature === "number") body.temperature = o.temperature;
    if (typeof o.maxTokens === "number") body.maxTokens = o.maxTokens;
    return post("/api/chat", body).then(function (r) {
      if (!r.ok) return r;
      var d = r.data || {};
      return {
        ok: true,
        text: String(d.text || ""),
        sources: Array.isArray(d.sources) ? d.sources : [],
        guest: !!d.guest,
        deep: !!d.deep,
        tier: d.tier || null
      };
    });
  }

  function browse(o) {
    return post("/api/browse", { url: (o && o.url) || "" }).then(function (r) {
      if (!r.ok) return r;
      var d = r.data || {};
      return { ok: true, url: d.url || "", title: d.title || "", text: String(d.text || "") };
    });
  }

  function linkTelegram(phone) {
    return post("/api/telegram/link", { phone: phone }).then(function (r) {
      if (!r.ok) return { ok: false, reason: r.code, status: r.status, message: r.message };
      return { ok: true, data: r.data };
    });
  }

  global.Server = {
    configured: configured,
    chat: chat,
    browse: browse,
    linkTelegram: linkTelegram,
    base: function () { return SERVER_BASE; }
  };
})(window);
