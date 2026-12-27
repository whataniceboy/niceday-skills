// Builds the static site into dist/: every page in four languages, sitemap, robots, _headers.
// No framework. Run: node scripts/build.mjs
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname } from "node:path";

const ORIGIN = "https://skills.niceday-app.com";
const MAIN = "https://niceday-app.com";
const GITHUB = "https://github.com/whataniceboy/niceday-skills";
const BUY = "https://skillpay.alipay.com/shelf/product?productId=P0806000216870927&merchantCode=niceday";
const POST = "/blog/pixel-perfect-prototype-drift";
const UPDATED = "2026-12-09";
const LANGS = ["zh", "en", "ja", "ko"];
const HTML_LANG = { zh: "zh-CN", en: "en", ja: "ja", ko: "ko" };
const OG_LOCALE = { zh: "zh_CN", en: "en_US", ja: "ja_JP", ko: "ko_KR" };
const LANG_NAME = { zh: "中文", en: "English", ja: "日本語", ko: "한국어" };
const UI = {
  zh: { nav: "主导航", lang: "语言", footer: "页脚", light: "切换到浅色", dark: "切换到深色", theme: "切换明暗", crumb: "skills", home: "skill 小铺" },
  en: { nav: "Main navigation", lang: "Language", footer: "Footer", light: "Switch to light theme", dark: "Switch to dark theme", theme: "Toggle theme", crumb: "skills", home: "skill shop" },
  ja: { nav: "メインナビゲーション", lang: "言語", footer: "フッター", light: "ライトテーマに切り替え", dark: "ダークテーマに切り替え", theme: "テーマ切り替え", crumb: "skills", home: "skill ショップ" },
  ko: { nav: "주 내비게이션", lang: "언어", footer: "푸터", light: "밝은 테마로 전환", dark: "어두운 테마로 전환", theme: "테마 전환", crumb: "skills", home: "skill 상점" },
};

const H = JSON.parse(readFileSync("content/home.json", "utf8"));
const D = JSON.parse(readFileSync("content/detail.json", "utf8"));
const COUNT = JSON.parse(readFileSync("content/count.json", "utf8"));

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pre = l => (l === "zh" ? "" : `/${l}`);
const at = (l, p) => (pre(l) + (p === "/" ? "" : p)) || "/";
const mainAt = (l, p) => `${MAIN}${pre(l)}${p}`;
const jsonLd = d => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, "\\u003c")}</script>`;

// Same palette and type as niceday-app.com (src/site.ts), trimmed to what these pages use.
const MONO_BASE = `ui-monospace,"SF Mono",SFMono-Regular,Menlo,Consolas,"Liberation Mono","DejaVu Sans Mono"`;
const BOOT = `(function(){var r=document.documentElement;r.classList.add("js");try{if(localStorage.getItem("nd-theme")==="light"){r.dataset.theme="light";document.querySelector('meta[name="theme-color"]').content="#FAFAF7"}}catch(e){}})()`;
const BOOT_HASH = createHash("sha256").update(BOOT).digest("base64");
const STYLE = `<style>
:root{--bg:#0B0C0C;--fg:#E8E6E1;--sub:#B9B7B1;--dim:#8A8A85;--line:#262726;--ac:#F5993B;--on-ac:#0B0C0C;--code:#111212;color-scheme:dark}
:root[data-theme=light]{--bg:#FAFAF7;--fg:#151515;--sub:#3F3F3C;--dim:#6B6B66;--line:#DEDED8;--ac:#B4530A;--on-ac:#FFFFFF;--code:#F1F0EA;color-scheme:light}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.8 ${MONO_BASE},"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",monospace}
:lang(ja) body{font-family:${MONO_BASE},"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo","Noto Sans CJK JP",monospace}
:lang(ko) body{font-family:${MONO_BASE},"Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR",monospace;word-break:keep-all;overflow-wrap:anywhere}
a{color:inherit;text-underline-offset:4px}a:hover{color:var(--ac)}
a:focus-visible,button:focus-visible{outline:2px solid var(--ac);outline-offset:3px}
h1,h2,h3,p,dl,dd,ol,ul,figure{margin:0}
img{max-width:100%}
.wrap{max-width:920px;margin:0 auto;padding:0 clamp(16px,4vw,24px)}
.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 24px;padding-top:22px;padding-bottom:22px}
.brand{display:inline-flex;align-items:center;gap:10px;min-height:44px;font-weight:700;font-size:16px;text-decoration:none}
.brand small{font-size:inherit;font-weight:400;color:var(--dim)}
.top nav{display:flex;flex-wrap:wrap;align-items:center;gap:0 4px;font-size:14px}
.top nav a{padding:11px 10px;text-decoration:none;color:var(--sub)}
.top nav a:hover,.top nav a[aria-current=page]{color:var(--ac)}
.lang{display:inline-flex;align-items:center;margin-left:6px;padding-left:10px;border-left:1px solid var(--line)}
.top nav .lang a{padding:11px 5px;font-size:13px;color:var(--dim)}
.top nav .lang a[aria-current]{color:var(--fg)}
.tbtn{display:none;align-items:center;justify-content:center;width:44px;height:44px;margin-right:-13px;padding:0;border:0;background:none;color:var(--sub);cursor:pointer}
.js .tbtn{display:inline-flex}.tbtn:hover{color:var(--ac)}
.tbtn svg{display:block;transition:transform .3s}:root[data-theme=light] .tbtn svg{transform:rotate(180deg)}
.prompt{font-size:14px;color:var(--dim);margin-bottom:28px}.prompt b{color:var(--ac);font-weight:400}
h1{font-size:clamp(30px,4.6vw,50px);line-height:1.22;font-weight:700;letter-spacing:-.01em;text-wrap:balance}
h2{font-size:26px;line-height:1.3;font-weight:700}
.hero{padding:64px 0 72px}.hero h1{margin-bottom:18px}
.lead{font-size:16px;color:var(--dim);margin-bottom:52px;max-width:62ch}
.kv{display:grid;grid-template-columns:96px minmax(0,1fr);gap:6px 20px;font-size:14.5px;max-width:680px}
.kv dt{color:var(--ac)}
.cur{display:inline-block;width:8px;height:16px;margin-left:3px;vertical-align:-2px;background:var(--fg)}
.sec{padding:72px 0;border-top:1px solid var(--line)}.sec>h2{margin-bottom:24px}
.rows{border-bottom:1px solid var(--line)}
.row{display:flex;flex-wrap:wrap;gap:6px 28px;padding:28px 0;border-top:1px solid var(--line)}
.row .kind{flex:0 0 96px;margin-top:3px;font-size:13px;color:var(--dim)}
.row .body{flex:999 1 380px;min-width:0;display:flex;flex-direction:column;gap:10px}
.row h3{font-size:20px;line-height:1.5}.row h3 a{text-decoration:none}
.slug{font-weight:400;color:var(--dim);font-size:15px}
.pin{font-size:12px;font-weight:500;color:var(--ac);border:1px solid var(--ac);border-radius:3px;padding:1px 6px;margin-left:8px;vertical-align:2px}
.row p{color:var(--sub);font-size:15px;max-width:62ch}
.row .kv{font-size:14px;gap:4px 20px}.row .kv dt{color:var(--dim)}
.links{display:flex;flex-wrap:wrap;gap:0 22px;font-size:14px}.links a{padding:10px 0}.links a:first-child{color:var(--ac)}
.more{margin-top:18px;font-size:14px;color:var(--dim)}.more a{color:var(--fg)}
.post{display:flex;flex-wrap:wrap;gap:20px 28px;align-items:flex-start;padding:24px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line);text-decoration:none}
.post img{flex:0 0 280px;width:280px;height:auto;aspect-ratio:16/9;object-fit:cover;border-radius:6px;border:1px solid var(--line)}
.post>span{flex:999 1 340px;min-width:0;display:flex;flex-direction:column;gap:8px}
.post .m{font-size:13px;color:var(--dim)}.post b{font-size:18px;line-height:1.5;color:var(--fg)}.post .d{font-size:15px;color:var(--sub)}.post .r{font-size:14px;color:var(--ac)}
.prose{font-size:16px;line-height:1.95;color:var(--sub);max-width:68ch;margin-bottom:28px}
.how{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:28px}
.how li{display:flex;flex-direction:column;gap:8px}.how i{font-style:normal;color:var(--ac);font-size:14px}.how b{font-size:16.5px}.how span{color:var(--sub);font-size:15px}
.faq{display:flex;flex-direction:column;gap:30px;max-width:68ch}
.faq h3{font-size:16.5px;line-height:1.6;margin-bottom:6px}.faq h3::before{content:"Q";color:var(--ac);margin-right:10px}
.faq p{color:var(--sub);font-size:15.5px;line-height:1.9}.faq a{color:var(--fg)}
.page{padding-top:56px;padding-bottom:88px;max-width:808px}
.crumb{font-size:14px;color:var(--dim);margin-bottom:20px}.crumb a{text-decoration:none;padding:10px 0}
.page h1{font-size:clamp(28px,4vw,40px);line-height:1.28;margin-bottom:12px;overflow-wrap:anywhere}
.meta{font-size:15px;color:var(--dim);margin-bottom:36px}
.buy{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px 28px;border:1px solid var(--line);border-radius:6px;padding:20px 24px;background:var(--code);margin-bottom:40px}
.buy p{font-size:13px;color:var(--dim)}.buy strong{display:block;font-size:28px;line-height:1.3}
.btns{display:flex;flex-wrap:wrap;gap:12px}
.btn{display:inline-flex;align-items:center;min-height:44px;padding:0 20px;border-radius:4px;background:var(--ac);color:var(--on-ac);font-weight:700;text-decoration:none}
.btn:hover{color:var(--on-ac);filter:brightness(1.08)}
.btn.ghost{background:none;border:1px solid var(--line);color:var(--fg);font-weight:400}.btn.ghost:hover{color:var(--ac);filter:none}
.tldr{border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:22px 0;margin-bottom:40px}
.tldr b{display:block;font-size:13px;font-weight:400;color:var(--ac);margin-bottom:6px}.tldr p{font-size:16px;line-height:1.95}
.md{display:flex;flex-direction:column;gap:20px;font-size:16px;line-height:1.95;color:var(--sub)}
.md h2{margin-top:28px;font-size:22px;line-height:1.4;color:var(--fg)}.md h2:first-child{margin-top:0}
.md h2::before{content:"##";color:var(--ac);margin-right:10px}
.md strong{color:var(--fg)}.md a{color:var(--fg)}
.md figure img{display:block;width:100%;height:auto;border-radius:6px;border:1px solid var(--line)}
.md figcaption{margin-top:8px;font-size:13px;line-height:1.7;color:var(--dim)}
.md .post{border:1px solid var(--line);border-radius:6px;padding:16px;background:var(--code)}
.md .post img{flex-basis:240px;width:240px}
.cmp{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
.cmp>div{border:1px solid var(--line);border-radius:6px;padding:22px 24px}.cmp>div.on{border-color:var(--ac)}
.cmp .t{font-size:13px;color:var(--dim)}.cmp .on .t{color:var(--ac)}
.cmp .n{font-size:56px;font-weight:700;line-height:1.2;color:var(--dim)}.cmp .on .n{color:var(--fg)}.cmp .n small{font-size:18px;margin-left:6px}
.cmp .s{font-size:14px;color:var(--dim)}.cmp .on .s{color:var(--sub)}
.cmp ul{list-style:none;padding:0;margin-top:16px;display:flex;flex-direction:column;gap:12px;font-size:14px}.cmp .on ul{color:var(--fg)}
.cmp ul i{font-style:normal;color:var(--dim);margin-right:6px}.cmp .on ul i{color:var(--ac)}
.three{display:grid;grid-template-columns:minmax(0,1fr) 72px minmax(0,1fr) 72px minmax(0,1fr);align-items:stretch;font-size:14px}
.three>div{border:1px solid var(--line);border-radius:6px;padding:16px 18px}.three>div.on{border-color:var(--ac);background:var(--code)}
.three b{color:var(--fg)}.three div p{margin-top:6px}
.three .ar{align-self:center;text-align:center;color:var(--ac);font-size:12px;line-height:1.5;word-break:keep-all}
.note{border:1px dashed var(--line);border-radius:6px;padding:14px 18px;font-size:14px}
.chips{display:flex;flex-wrap:wrap;gap:10px}.chips span{border:1px solid var(--line);border-radius:4px;padding:2px 10px;font-size:13.5px;background:var(--code)}
.say{list-style:none;padding:0;border-bottom:1px solid var(--line)}
.say li{display:flex;flex-wrap:wrap;gap:6px 24px;padding:20px 0;border-top:1px solid var(--line)}
.say li>span{flex:0 0 80px;color:var(--ac);font-size:14px}.say li>div{flex:999 1 400px;min-width:0}.say li p{margin-top:8px;font-size:15px}
code{font:inherit;font-size:.92em;color:var(--fg);background:var(--code);border:1px solid var(--line);border-radius:4px;padding:2px 8px}
.steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;font-size:14px;list-style:none;padding:0}
.steps li{border:1px solid var(--line);border-radius:6px;padding:12px 14px}.steps li.on{border-color:var(--ac);color:var(--fg)}.steps b{color:var(--ac);margin-right:10px}
.nums{display:grid;grid-template-columns:120px minmax(0,1fr);gap:10px 20px;font-size:15px}.nums dt{color:var(--ac)}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;font-size:15px}
.two>div{border:1px solid var(--line);border-radius:6px;padding:18px 20px}.two b{display:block;font-size:13px;font-weight:400;margin-bottom:6px;color:var(--ac)}.two .muted b{color:var(--dim)}
.small{font-size:15px}
.end{margin-top:56px;padding-top:24px;border-top:1px solid var(--line);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}
.end p{font-size:15px;color:var(--sub)}.end p a{color:var(--fg)}
.foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:6px 28px;padding-top:28px;padding-bottom:56px;border-top:1px solid var(--line);font-size:13px;color:var(--dim)}
.foot nav{display:flex;flex-wrap:wrap;gap:0 18px}.foot a{padding:11px 0;text-decoration:none}
@media(max-width:720px){.three{grid-template-columns:1fr}.three .ar{padding:4px 0}.three .ar br{display:none}}
@media(max-width:560px){.lang{margin-left:0;padding-left:0;border-left:0}.top{padding-top:14px;padding-bottom:6px}.top nav a{padding:11px 7px}.top nav a:first-child{padding-left:0}.hero{padding:40px 0 56px}.sec{padding:56px 0}.lead{margin-bottom:36px}.row .kind{flex-basis:100%}.kv{grid-template-columns:76px minmax(0,1fr);gap:6px 14px}.nums{grid-template-columns:76px minmax(0,1fr);gap:8px 14px}.post img,.md .post img{flex-basis:100%;width:100%}.buy .btns,.buy .btn{width:100%;justify-content:center}.page{padding-top:32px}.top nav{gap:0}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}html{scroll-behavior:auto}}
</style>`;

const logo = `<svg aria-hidden="true" width="26" height="26" viewBox="0 0 64 64" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M10,26 V9 L25,19 H39 L54,9 V40 A14,14 0 0 1 40,54 H24 A14,14 0 0 1 10,40 Z" stroke="currentColor" stroke-width="5"/><polyline points="21,30 28,35.5 21,41" stroke="var(--ac)" stroke-width="5.5"/><rect x="35" y="37" width="11" height="5.5" rx="1" fill="var(--ac)"/></svg>`;
const themeBtn = u => `<button class="tbtn" id="theme" type="button" aria-label="${u.light}" title="${u.theme}" data-to-light="${u.light}" data-to-dark="${u.dark}"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M9 2a7 7 0 0 1 0 14z" fill="currentColor"/></svg></button>`;

const SOURCE_NOTE = `<!--
   /\\_/\\     NiceDay skills
  ( >_  )    纯静态页面，由 scripts/build.mjs 生成；源码在 ${GITHUB}
   ~~~~~
-->`;

function shell(o) {
  const { lang, path } = o, u = UI[lang], url = ORIGIN + at(lang, path);
  const alt = LANGS.map(l => `<link rel="alternate" hreflang="${HTML_LANG[l]}" href="${ORIGIN}${at(l, path)}">`).join("\n") + `\n<link rel="alternate" hreflang="x-default" href="${ORIGIN}${path}">`;
  const sw = LANGS.map(l => l === lang
    ? `<a href="${at(l, path)}" lang="${HTML_LANG[l]}" title="${LANG_NAME[l]}" aria-current="true">${l}</a>`
    : `<a href="${at(l, path)}?lang=${l}" lang="${HTML_LANG[l]}" hreflang="${HTML_LANG[l]}" title="${LANG_NAME[l]}">${l}</a>`).join("");
  const graph = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebSite", "@id": `${ORIGIN}/#website`, url: `${ORIGIN}/`, name: "NiceDay skills", inLanguage: LANGS.map(l => HTML_LANG[l]), publisher: { "@id": `${MAIN}/#person` } },
    { "@type": "Person", "@id": `${MAIN}/#person`, name: "NiceDay", url: `${MAIN}/`, sameAs: ["https://github.com/whataniceboy", "https://x.com/whataniceb2n"] },
    ...(o.ld ?? []) ] };
  const nav = (k, href, label) => `<a href="${href}"${o.active === k ? ' aria-current="page"' : ""}>${label}</a>`;
  return `<!doctype html>
${SOURCE_NOTE}
<html lang="${HTML_LANG[lang]}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.desc)}">
<meta name="robots" content="${o.noindex ? "noindex,follow" : "index,follow,max-image-preview:large,max-snippet:-1"}">
${o.noindex ? "" : `<link rel="canonical" href="${url}">\n${alt}\n`}<meta name="theme-color" content="#0B0C0C">
<script>${BOOT}</script>
<meta property="og:type" content="${o.ogType ?? "website"}">
<meta property="og:site_name" content="NiceDay skills">
<meta property="og:locale" content="${OG_LOCALE[lang]}">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${ORIGIN}${o.og}">
<meta property="og:image:width" content="1600"><meta property="og:image:height" content="900">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:site" content="@whataniceb2n">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
${STYLE}
${jsonLd(graph)}
<script src="/app.js" defer></script></head>
<body${o.noindex ? "" : ` data-page="${at(lang, path)}"`}>
<header class="wrap top">
<a class="brand" href="${at(lang, "/")}">${logo}<span>NiceDay<small>/skills</small></span></a>
<nav aria-label="${u.nav}">${nav("skills", at(lang, "/"), "skills")}<a href="${at(lang, "/")}#how">how</a><a href="${at(lang, "/")}#faq">faq</a><a href="${MAIN}${pre(lang)}/">niceday-app.com ↗</a><a href="${GITHUB}" rel="noopener">github ↗</a><span class="lang" role="group" aria-label="${u.lang}">${sw}</span>${themeBtn(u)}</nav>
</header>
${o.body}
<footer class="wrap foot">
<p>© 2026 NiceDay · <a href="${MAIN}${pre(lang)}/">niceday-app.com</a></p>
<nav aria-label="${u.footer}"><a href="${mainAt(lang, "/about")}">about</a><a href="${mainAt(lang, "/privacy")}">privacy</a><a href="${mainAt(lang, "/terms")}">terms</a><a href="${mainAt(lang, "/contact")}">contact</a><a href="${GITHUB}" rel="noopener">github</a></nav>
</footer>
</body></html>
`;
}

const cover = l => (l === "zh" ? "/img/cover.webp" : `/img/cover-${l}.webp`);
const kv = rows => rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("");
const fill = (s, l) => s.replace("{rss}", `${MAIN}${pre(l)}/feed.xml`).replace("{contact}", mainAt(l, "/contact"));

function home(l) {
  const h = H[l], d = D[l];
  const name = l === "zh" ? "原型验收官 · 防走样" : "design-drift-guard";
  const ld = [
    { "@type": "CollectionPage", "@id": `${ORIGIN}${at(l, "/")}#page`, url: ORIGIN + at(l, "/"), name: h.title, description: h.desc, inLanguage: HTML_LANG[l], isPartOf: { "@id": `${ORIGIN}/#website` } },
    { "@type": "ItemList", itemListElement: [{ "@type": "ListItem", position: 1, url: ORIGIN + at(l, "/design-drift-guard"), name }] },
    { "@type": "FAQPage", mainEntity: h.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: fill(a, l).replace(/<[^>]+>/g, "") } })) },
  ];
  const body = `<main class="wrap">
<section class="hero">
<p class="prompt"><b>~</b> $ ls ~/skills</p>
<h1>${h.h1}</h1>
<p class="lead">${h.lead}</p>
<dl class="kv">${kv(h.kv.slice(0, -1))}<dt>${h.kv.at(-1)[0]}</dt><dd>${h.kv.at(-1)[1]}<span class="cur" aria-hidden="true"></span></dd></dl>
</section>
<section class="sec" id="skills">
<h2>${h.skillsH}</h2>
<div class="rows"><article class="row">
<p class="kind">${h.kind}</p>
<div class="body">
<h3><a href="${at(l, "/design-drift-guard")}">${name}</a>${l === "zh" ? ' <span class="slug">design-drift-guard</span>' : ""}<span class="pin">new</span></h3>
<p>${h.cardDesc}</p>
<dl class="kv">${kv(h.cardKv)}</dl>
<p class="links"><a href="${at(l, "/design-drift-guard")}">${h.more}</a><a href="#why">${h.whyLink}</a><a href="${BUY}" rel="noopener" data-count="buy_card" data-page="${at(l, "/design-drift-guard")}">${h.buy}</a></p>
</div>
</article></div>
<p class="more">${fill(h.next, l)}</p>
</section>
<section class="sec" id="why">
<h2>${h.whyH}</h2>
<p class="prose">${h.whyLead}</p>
<a class="post" href="${mainAt(l, POST)}">
<img src="${cover(l)}" alt="${esc(d.coverAlt)}" width="1600" height="900" loading="lazy" decoding="async">
<span><span class="m">${h.postMeta}</span><b>${h.postTitle}</b><span class="d">${h.postDesc}</span><span class="r">${h.read}</span></span>
</a>
</section>
<section class="sec" id="how">
<h2>${h.howH}</h2>
<ol class="how">${h.how.map(([t, s], i) => `<li><i>0${i + 1}</i><b>${t}</b><span>${s}</span></li>`).join("")}</ol>
</section>
<section class="sec" id="faq">
<h2>${h.faqH}</h2>
<div class="faq">${h.faq.map(([q, a]) => `<div><h3>${q}</h3><p>${fill(a, l)}</p></div>`).join("")}</div>
</section>
</main>`;
  return shell({ lang: l, path: "/", title: h.title, desc: h.desc, body, active: "skills", og: cover(l), ld });
}

function detail(l) {
  const d = D[l], h = H[l];
  const name = l === "zh" ? "原型验收官 · 防走样（design-drift-guard）" : "design-drift-guard";
  const title = l === "zh" ? "原型验收官 · 防走样（design-drift-guard）· NiceDay skills" : `design-drift-guard · ${h.h1}`;
  const url = ORIGIN + at(l, "/design-drift-guard");
  const ld = [
    { "@type": "WebPage", "@id": `${url}#page`, url, name: title, inLanguage: HTML_LANG[l], isPartOf: { "@id": `${ORIGIN}/#website` } },
    { "@type": "Product", name, description: d.tldr, image: ORIGIN + cover(l), brand: { "@type": "Brand", name: "NiceDay" }, category: "AI agent skill",
      offers: { "@type": "Offer", price: "39.90", priceCurrency: "CNY", availability: "https://schema.org/InStock", url: BUY } },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: UI[l].home, item: ORIGIN + at(l, "/") }, { "@type": "ListItem", position: 2, name: "design-drift-guard", item: url }] },
  ];
  const body = `<main class="wrap page">
<p class="crumb"><a href="${at(l, "/")}">skills</a> / design-drift-guard</p>
<h1>${d.h1}</h1>
<p class="meta">${d.meta}</p>
<div class="buy"><div><p>${d.buyNote}</p><strong>¥39.90</strong></div><div class="btns"><a class="btn" href="${BUY}" rel="noopener" data-count="buy_top">${d.buyBtn}</a><a class="btn ghost" href="#how">${d.howBtn}</a></div></div>
<div class="tldr"><b>TL;DR</b><p>${d.tldr}</p></div>
<div class="md">
<h2>${d.whyH}</h2>
<p>${d.why1}</p>
<p>${d.why2}</p>
<figure><img src="/img/fig-captcha.webp" alt="${esc(d.capAlt)}" width="1600" height="1099" loading="lazy" decoding="async"><figcaption>${d.capFig}</figcaption></figure>
<p>${d.why3a}<strong>${d.why3b}</strong>${d.why3c}</p>
<a class="post" href="${mainAt(l, POST)}">
<img src="${cover(l)}" alt="${esc(d.coverAlt)}" width="1600" height="900" loading="lazy" decoding="async">
<span><span class="r">blog · 2026-12-08 · niceday-app.com</span><b>${d.blogTitle}</b><span class="d">${d.blogMeta}</span></span>
</a>
<h2>${d.cmpH}</h2>
<p>${d.cmpSub}</p>
<div class="cmp">
<div><p class="t">${d.lPill}</p><p class="n">16<small>${d.unit}</small></p><p class="s">${d.lDesc}</p><ul><li><i>✕</i>${d.l1}</li><li><i>✕</i>${d.l2}</li><li><i>✕</i>${d.l3}</li></ul></div>
<div class="on"><p class="t">${d.rPill}</p><p class="n">29<small>${d.unit}</small></p><p class="s">${d.rDesc}</p><ul><li><i>✓</i>${d.r1}</li><li><i>✓</i>${d.r2}</li><li><i>✓</i>${d.r3}</li></ul></div>
</div>
<h2>${d.threeH}</h2>
<p>${d.threeSub}</p>
<div class="three">
<div><b>${d.b1t}</b><p>${d.b1}</p></div>
<p class="ar">${d.a1t}<br>→<br>←<br>${d.a1b}</p>
<div class="on"><b>${d.b2t}</b><p>${d.b2}</p></div>
<p class="ar">${d.a2t}<br>→<br>→<br>${d.a2b}</p>
<div><b>${d.b3t}</b><p>${d.b3}</p></div>
</div>
<p class="note"><strong>${d.onceT}</strong>${l === "zh" ? "" : " "}${d.onceD}</p>
<h2>${d.evH}</h2>
<div class="chips">${[d.c1, d.c2, d.c3, d.c4, d.c5, d.c6, d.c7, d.c8].map(c => `<span>${c}</span>`).join("")}</div>
<h2 id="how">${d.useH}</h2>
<ol class="say">${[[d.s1, d.s1d], [d.s2, d.s2d], [d.s3, d.s3d]].map(([s, t]) => `<li><span>${d.youSay}</span><div><code>${s}</code><p>${t}</p></div></li>`).join("")}</ol>
<h2>${d.stepsH}</h2>
<ol class="steps">${[d.st1, d.st2, d.st3, d.st4, d.st5, d.st6].map((s, i) => `<li${i === 1 ? ' class="on"' : ""}><b>${i + 1}</b>${s}</li>`).join("")}</ol>
<h2>${d.numH}</h2>
<dl class="nums"><dt>11 + 59</dt><dd>${d.n1}</dd><dt>7 → 16</dt><dd>${d.n2}</dd><dt>4′40″</dt><dd>${d.n3}</dd><dt>${d.n4v}</dt><dd>${d.n4}</dd></dl>
<h2>${d.fitH}</h2>
<div class="two"><div><b>${d.fitT}</b>${d.fitD}</div><div class="muted"><b>${d.honestT}</b>${d.honestD}</div></div>
<p class="small">${d.pencil}</p>
<h2>${d.buyH}</h2>
<p>${d.buyD}</p>
<h2>${d.pkgH}</h2>
<p>${d.pkgD}</p>
</div>
<div class="end"><p>${d.foot1}${l === "zh" ? "" : " "}<a href="${mainAt(l, POST)}">${d.foot2}</a>${d.foot3}${l === "zh" ? "" : " "}<a href="${mainAt(l, "/contact")}">${d.foot4}</a>${d.foot5}</p><a class="btn" href="${BUY}" rel="noopener" data-count="buy_end">${d.ctaBtn}</a></div>
</main>`;
  return shell({ lang: l, path: "/design-drift-guard", title, desc: d.tldr.slice(0, 160), body, og: cover(l), ogType: "product", ld });
}

// 从 D1 读出来的 skill 用的页面模板：Worker 运行时把 __SKILL_PATH__、__TITLE__ 等占位换成真实内容（见 src/worker.ts）。
// 直接访问 /_tpl/ 会被 Worker 拦成 404。
function skillTemplate(l) {
  return shell({ lang: l, path: "/__SKILL_PATH__", title: "__TITLE__", desc: "__DESC__", body: "__BODY__", og: "__OG__", ogType: "product", ld: ["__LD__"] });
}

function notFound() {
  const blocks = LANGS.map(l => `<p lang="${HTML_LANG[l]}">${H[l].notFound} <a href="${at(l, "/")}">${H[l].back} →</a></p>`).join("\n");
  const body = `<main class="wrap page"><p class="prompt"><b>~</b> $ cd ~/skills/??? </p><h1>404</h1><div class="md">${blocks}</div></main>`;
  return shell({ lang: "zh", path: "/404", title: "404 · NiceDay skills", desc: "404", body, og: cover("zh"), noindex: true });
}

// The Worker drops a tag or a button name that is not in content/count.json, so a slip there must stop the build.
for (const tag of COUNT.sources) {
  if (!/^[a-z0-9_-]{1,40}$/.test(tag) || ["self", "none", "other"].includes(tag)) throw new Error(`content/count.json: "${tag}" cannot be a source tag`);
}
const counted = html => {
  for (const [, name] of html.matchAll(/data-count="([^"]*)"/g)) {
    if (!Object.hasOwn(COUNT.events, name)) throw new Error(`data-count="${name}" is not in content/count.json`);
  }
  return html;
};

// ---------- write ----------
rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true });
const out = (p, s) => { mkdirSync(dirname(`dist${p}`), { recursive: true }); writeFileSync(`dist${p}`, s); };
for (const l of LANGS) {
  out(`${pre(l)}/index.html`, counted(home(l)));
  out(`${pre(l)}/design-drift-guard/index.html`, counted(detail(l)));
}
out("/404.html", notFound());
for (const l of LANGS) out(`/_tpl/${l}.html`, skillTemplate(l));

// Worker 渲染 D1 里的 skill 时用的界面短语，取自 content/*.json。
const STRINGS = Object.fromEntries(LANGS.map(l => [l, { more: H[l].more, buy: H[l].buy, buyNote: D[l].buyNote, home: UI[l].home }]));
writeFileSync("src/strings.generated.ts", `// Generated by scripts/build.mjs. Do not edit.\nexport const STRINGS = ${JSON.stringify(STRINGS, null, 1)} as const;\n`);

const urls = ["/", "/design-drift-guard"].flatMap(p => LANGS.map(l => `<url><loc>${ORIGIN}${at(l, p)}</loc><lastmod>${UPDATED}</lastmod>${LANGS.map(x => `<xhtml:link rel="alternate" hreflang="${HTML_LANG[x]}" href="${ORIGIN}${at(x, p)}"/>`).join("")}<xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}${p}"/></url>`));
out("/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`);
out("/robots.txt", `User-agent: *\nAllow: /\nDisallow: /*?lang=\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);
// Cloudflare adds its Web Analytics script to every page: the script comes from static.cloudflareinsights.com, and it reports
// to /cdn-cgi/rum on this site ('self') or, when set up by hand, to cloudflareinsights.com.
const CSP = `default-src 'self'; script-src 'self' 'sha256-${BOOT_HASH}' https://static.cloudflareinsights.com; connect-src 'self' https://cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://niceday-app.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
writeFileSync("src/csp.generated.ts", `// Generated by scripts/build.mjs. Do not edit.\nexport const CSP = ${JSON.stringify(CSP)};\n`);
out("/_headers", `/*\n  Content-Security-Policy: ${CSP}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n/img/*\n  Cache-Control: public, max-age=31536000, immutable\n`);
console.log("built", LANGS.length * 2 + 1, "pages");
