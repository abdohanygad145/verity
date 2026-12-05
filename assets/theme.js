// Scope local study state to the signed-in account. Not an encryption boundary.
window.verityStorageKey=function(key){var scope=document.documentElement.getAttribute("data-account-scope");return scope?"verity.account."+scope+"."+key:key;};
/* theme.js — بيحدد الوضع قبل أول رسم عشان مفيش وميض */
try {
  var th = JSON.parse(localStorage.getItem(window.verityStorageKey("zill.ui.v1")) || "{}").theme;
  document.documentElement.setAttribute("data-theme", th === "light" ? "light" : "dark");
} catch (e) {
  document.documentElement.setAttribute("data-theme", "dark");
}
