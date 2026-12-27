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

// Counts page opens and clicks on the buy buttons (see README「计数」). No cookie and no visitor id: the browser only
// keeps the day it was first counted on a page, so that one person is not counted as two visitors.
(function () {
  var page = document.body.dataset.page;
  if (!page || navigator.webdriver) return;
  var src = new URLSearchParams(location.search).get("src") || "";

  function count(event, about) {
    var body = new URLSearchParams({ event: event, page: about || page, src: src.slice(0, 64) });
    if (navigator.sendBeacon) navigator.sendBeacon("/count", body);
    else fetch("/count", { method: "POST", body: body, keepalive: true });
  }

  // The first time this browser opens this page, in any language, in 30 days.
  function isNew() {
    var key = "nd-seen:" + (page.replace(/^\/(en|ja|ko)(?=\/|$)/, "") || "/"), today = Math.floor(Date.now() / 864e5);
    try {
      var last = Number(localStorage.getItem(key));
      if (last && today - last < 30) return false;
      localStorage.setItem(key, today);
    } catch (e) {}
    return true;
  }
  function opened() {
    if (isNew()) count("visitor");
    count("open");
  }
  if (document.prerendering) document.addEventListener("prerenderingchange", opened, { once: true });
  else opened();

  // Links to our own pages pass the tag on, so a later click on a buy button still shows where the visit came from.
  if (/^[\w-]{1,40}$/.test(src)) document.querySelectorAll('a[href^="/"]').forEach(function (a) {
    var to = new URL(a.href);
    if (to.origin !== location.origin) return;
    to.searchParams.set("src", src);
    a.href = to.pathname + to.search + to.hash;
  });

  // data-count names the button. A SkillPay link without a name, in the text of a skill, counts as "buy_text".
  function clicked(e) {
    if (e.type === "auxclick" && e.button !== 1) return; // the middle button opens a new tab, the right one a menu
    if (e.detail > 1) return; // the second half of a double click
    var a = e.target.closest('a[data-count],a[href^="https://skillpay.alipay.com/"]');
    if (a) count(a.dataset.count || "buy_text", a.dataset.page);
  }
  document.addEventListener("click", clicked);
  document.addEventListener("auxclick", clicked);
})();
