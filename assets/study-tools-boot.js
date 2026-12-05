(async function () {
  "use strict";
  try {
    if (window.VerityStorage && typeof window.VerityStorage.start === "function") {
      await window.VerityStorage.start();
    }
    var root = document.getElementById("studyToolkitRoot");
    if (root && window.VerityStudyTools) {
      window.VerityStudyTools.mount(document, root);
    }
  } catch (_) {
    var p = document.createElement("p");
    p.textContent = "Could not load Study Toolkit. Reload or return to chat.";
    p.setAttribute("role", "alert");
    document.body.prepend(p);
  }
})();
