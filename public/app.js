// Theme toggle (dark by default, choice kept in localStorage "nd-theme", synced across tabs).
// Pages work fine without this script.
(function () {
  var root = document.documentElement, btn = document.getElementById("theme");
  var meta = document.querySelector('meta[name="theme-color"]');
  function apply(light) {
    if (light) root.dataset.theme = "light"; else delete root.dataset.theme;
    if (meta) meta.content = light ? "#FAFAF7" : "#0B0C0C";
    if (btn) btn.setAttribute("aria-label", light ? btn.dataset.toDark : btn.dataset.toLight);
  }
  apply(root.dataset.theme === "light");
  if (btn) btn.addEventListener("click", function () {
    var light = root.dataset.theme !== "light";
    apply(light);
    try { localStorage.setItem("nd-theme", light ? "light" : "dark"); } catch (e) {}
  });
  window.addEventListener("storage", function (e) { if (e.key === "nd-theme") apply(e.newValue === "light"); });
})();
