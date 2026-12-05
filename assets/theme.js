/* theme.js — بيحدد الوضع قبل أول رسم عشان مفيش وميض */
try {
  var th = JSON.parse(localStorage.getItem("zill.ui.v1") || "{}").theme;
  document.documentElement.setAttribute("data-theme", th === "light" ? "light" : "dark");
} catch (e) {
  document.documentElement.setAttribute("data-theme", "dark");
}
