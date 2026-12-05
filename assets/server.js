/* Verity — the server seam.

   Phase 1 is a static page with no server. Every call that will one day hit the
   Worker lives here, so the server phase only has to set SERVER_BASE and keep
   the same shapes. Nothing else in the app talks to a network endpoint.

   Shapes:
     Server.linkTelegram(phone) -> { ok: true, data: { code, url } }
                                | { ok: false, reason: "no-server" | "network" | "http", status?, message? }
*/
(function (global) {
  "use strict";

  // Set this to the Worker origin once the server exists, e.g. "https://api.verity.app".
  var SERVER_BASE = "";

  function configured() { return !!SERVER_BASE; }

  function post(path, body) {
    if (!configured()) return Promise.resolve({ ok: false, reason: "no-server" });
    return fetch(SERVER_BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body || {})
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          return { ok: false, reason: "http", status: res.status, message: data && data.message };
        }
        return { ok: true, data: data || {} };
      });
    }).catch(function () {
      return { ok: false, reason: "network" };
    });
  }

  // POST /api/telegram/link  { phone }  ->  { code, url }
  function linkTelegram(phone) {
    return post("/api/telegram/link", { phone: phone });
  }

  global.Server = {
    configured: configured,
    linkTelegram: linkTelegram,
    base: function () { return SERVER_BASE; }
  };
})(window);
