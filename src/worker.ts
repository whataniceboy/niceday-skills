// skills.niceday-app.com: hand-made pages are static files in dist/. This Worker does language routing
// (same rules as niceday-app.com), adds security headers, and renders skills published through the
// niceday-app.com content API (D1 table `skills`, shared database niceday-content): their detail pages
// come from the dist/_tpl/<lang>.html template, and their cards are added to the home page.
// It also keeps the page and buy-button counts (src/counts.ts).
import { handleAdmin, handleCount } from "./counts";
import { CSP } from "./csp.generated";
import { STRINGS } from "./strings.generated";

interface Env { ASSETS: Fetcher; DB?: D1Database; ADMIN_KEY?: string }

const LANGS = ["zh", "en", "ja", "ko"] as const;
type Lang = (typeof LANGS)[number];
const isLang = (s: string | null): s is Lang => !!s && (LANGS as readonly string[]).includes(s);
// Pages that exist in every language; only these get the time-zone redirect.
const PAGES = new Set(["/", "/design-drift-guard"]);
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|embedly|preview|google|bing|baidu|yandex|duckduck|gpt|claude|perplexity|anthropic|curl|wget|python|go-http/i;

// Default language by visitor time zone: mainland China, HK, Macau, Taiwan → zh; Tokyo → ja; Seoul → ko; else en.
function langFromTz(tz: string | undefined): Lang {
  if (!tz) return "en";
  if (/^Asia\/(Shanghai|Chongqing|Harbin|Urumqi|Kashgar|Hong_Kong|Macau|Taipei)$/.test(tz) || tz === "PRC") return "zh";
  if (tz === "Asia/Tokyo") return "ja";
  if (tz === "Asia/Seoul") return "ko";
  return "en";
}

const cookieLang = (req: Request): Lang | null => {
  const m = /(?:^|;\s*)nd-lang=(zh|en|ja|ko)\b/.exec(req.headers.get("cookie") ?? "");
  return m ? (m[1] as Lang) : null;
};

const prefixed = (lang: Lang, path: string) => (lang === "zh" ? path : `/${lang}${path === "/" ? "" : path}`);

// ---------- skills from D1 ----------
// Fields (all optional except t.zh.name); t.<lang> falls back to t.zh:
//   price "39.90", currency "CNY" (default), buy (purchase URL), cover (image URL, /media/... on niceday-app.com is fine),
//   badge ("new"), t.<lang>: { name, kind, short, kv: [[k, v]], meta, tldr, html, buyNote, buyLabel }
interface SkillText { name: string; kind?: string; short?: string; kv?: Array<[string, string]>; meta?: string; tldr?: string; html?: string; buyNote?: string; buyLabel?: string }
interface Skill { slug: string; price?: string; currency?: string; buy?: string; cover?: string; badge?: string; t: Partial<Record<Lang, SkillText>> & { zh: SkillText } }

const ORIGIN = "https://skills.niceday-app.com";
const MAIN = "https://niceday-app.com";
const FRESH_MS = 30_000;
let skills: Skill[] = [];
let loadedAt = 0;
let inflight: Promise<void> | null = null;

async function loadSkills(db: D1Database) {
  try {
    const { results } = await db.prepare("SELECT data FROM skills WHERE draft = 0 ORDER BY position ASC, slug ASC").all<{ data: string }>();
    skills = results.map(r => JSON.parse(r.data) as Skill).filter(s => s?.slug && s.t?.zh?.name && !PAGES.has(`/${s.slug}`));
  } catch (e) {
    // The table is created by niceday-app.com on first use; until then there is nothing to show.
    if (!/no such table/i.test(String(e))) console.error("skills: D1 read failed, keeping the previous list", e);
  }
  loadedAt = Date.now();
}

// Returns the refresh promise when one was started in the background, so a caller that found nothing can wait for it.
async function ensureSkills(env: Env, ctx: ExecutionContext): Promise<Promise<void> | null> {
  if (!env.DB) return null;
  const stale = Date.now() - loadedAt > FRESH_MS;
  if (!stale) return null;
  const p = (inflight ??= loadSkills(env.DB).finally(() => { inflight = null; }));
  if (loadedAt === 0) { await p; return null; }
  ctx.waitUntil(p);
  return p;
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const text = (s: Skill, l: Lang): SkillText => ({ ...s.t.zh, ...(s.t[l] ?? {}) });
const money = (s: Skill) => (s.price ? `${(s.currency ?? "CNY") === "CNY" ? "¥" : `${s.currency} `}${s.price}` : "");
const absUrl = (u: string) => (u.startsWith("/media/") ? MAIN + u : u.startsWith("/") ? ORIGIN + u : u);
const plain = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

function card(s: Skill, l: Lang): string {
  const t = text(s, l), u = STRINGS[l], href = prefixed(l, `/${s.slug}`);
  const kv = t.kv?.length ? `<dl class="kv">${t.kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` : "";
  return `<article class="row">
<p class="kind">${t.kind ?? ""}</p>
<div class="body">
<h3><a href="${href}">${esc(t.name)}</a>${l === "zh" && t.name !== s.slug ? ` <span class="slug">${esc(s.slug)}</span>` : ""}${s.badge ? `<span class="pin">${esc(s.badge)}</span>` : ""}</h3>
${t.short ? `<p>${t.short}</p>` : ""}
${kv}
<p class="links"><a href="${href}">${u.more}</a>${s.buy ? `<a href="${esc(s.buy)}" rel="noopener" data-count="buy_card" data-page="${href}">${t.buyLabel ?? u.buy}</a>` : ""}</p>
</div>
</article>`;
}

function detailBody(s: Skill, l: Lang): string {
  const t = text(s, l), u = STRINGS[l], price = money(s);
  const buyBtn = (place: string) => (s.buy ? `<a class="btn" href="${esc(s.buy)}" rel="noopener" data-count="${place}">${t.buyLabel ?? u.buy}</a>` : "");
  return `<main class="wrap page">
<p class="crumb"><a href="${prefixed(l, "/")}">skills</a> / ${esc(s.slug)}</p>
<h1>${esc(t.name)}</h1>
${t.meta ? `<p class="meta">${t.meta}</p>` : ""}
${price || s.buy ? `<div class="buy"><div><p>${t.buyNote ?? u.buyNote}</p>${price ? `<strong>${esc(price)}</strong>` : ""}</div><div class="btns">${buyBtn("buy_top")}</div></div>` : ""}
${t.tldr ? `<div class="tldr"><b>TL;DR</b><p>${t.tldr}</p></div>` : ""}
${t.html ? `<div class="md">\n${t.html}\n</div>` : ""}
${s.buy ? `<div class="end"><p></p>${buyBtn("buy_end")}</div>` : ""}
</main>`;
}

async function renderDetail(s: Skill, l: Lang, env: Env, req: Request): Promise<Response | null> {
  const tpl = await env.ASSETS.fetch(new Request(new URL(`/_tpl/${l}.html`, req.url)));
  if (!tpl.ok) return null;
  const t = text(s, l), url = ORIGIN + prefixed(l, `/${s.slug}`);
  const desc = plain(t.tldr ?? t.short ?? t.name).slice(0, 160);
  const ld = [
    { "@type": "WebPage", "@id": `${url}#page`, url, name: t.name, isPartOf: { "@id": `${ORIGIN}/#website` } },
    { "@type": "Product", name: t.name, description: desc, ...(s.cover ? { image: absUrl(s.cover) } : {}), brand: { "@type": "Brand", name: "NiceDay" }, category: "AI agent skill",
      ...(s.price && s.buy ? { offers: { "@type": "Offer", price: s.price, priceCurrency: s.currency ?? "CNY", availability: "https://schema.org/InStock", url: s.buy } } : {}) },
    { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: STRINGS[l].home, item: ORIGIN + prefixed(l, "/") }, { "@type": "ListItem", position: 2, name: s.slug, item: url }] },
  ].map(x => JSON.stringify(x).replace(/</g, "\\u003c")).join(",");
  const html = (await tpl.text())
    .split("__SKILL_PATH__").join(s.slug)
    .split("__TITLE__").join(esc(`${t.name} · NiceDay skills`))
    .split("__DESC__").join(esc(desc))
    .replace("https://skills.niceday-app.com__OG__", esc(s.cover ? absUrl(s.cover) : `${ORIGIN}${l === "zh" ? "/img/cover.webp" : `/img/cover-${l}.webp`}`))
    .replace('"__LD__"', ld)
    .replace("__BODY__", () => detailBody(s, l));
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
}

// Which skill (if any) a path like /foo or /en/foo points at.
function skillAt(path: string): [Skill, Lang] | null {
  const m = /^(?:\/(en|ja|ko))?\/([a-z0-9]+(?:[.-][a-z0-9]+)*)$/.exec(path);
  if (!m) return null;
  const s = skills.find(x => x.slug === m[2]);
  return s ? [s, (m[1] as Lang | undefined) ?? "zh"] : null;
}

// True for the exact address of a page, such as /design-drift-guard or /en/design-drift-guard.
const pageExists = (path: string) => LANGS.some(l => [...PAGES].some(p => prefixed(l, p) === path)) || !!skillAt(path);

function secure(res: Response, path: string): Response {
  const r = new Response(res.body, res);
  const type = r.headers.get("content-type") ?? "";
  if (type.includes("text/html")) {
    r.headers.set("Content-Security-Policy", CSP);
    r.headers.set("Cache-Control", "public, max-age=0, must-revalidate");
  }
  if (path.startsWith("/img/")) r.headers.set("Cache-Control", "public, max-age=31536000, immutable");
  r.headers.set("X-Content-Type-Options", "nosniff");
  r.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  r.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  return r;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (path === "/_tpl" || path.startsWith("/_tpl/")) return env.ASSETS.fetch(new Request(new URL("/404-not-here", req.url)));
    if (path === "/admin" && env.ADMIN_KEY) return handleAdmin(req, env.DB, env.ADMIN_KEY, [...PAGES]);
    const refreshing = await ensureSkills(env, ctx);
    if (path === "/count" && req.method === "POST") {
      return handleCount(req, env.DB, async page => {
        if (!pageExists(page) && refreshing) await refreshing;
        return pageExists(page);
      });
    }
    let dyn = skillAt(path);
    // A skill published a moment ago: the list in memory may be stale, so wait for the refresh before giving a 404.
    if (!dyn && refreshing && !PAGES.has(path) && /^(?:\/(en|ja|ko))?\/[a-z0-9.-]+$/.test(path)) { await refreshing; dyn = skillAt(path); }
    const localized = PAGES.has(path) || (!!dyn && dyn[1] === "zh");

    // Language switch links carry ?lang=xx: remember the choice for a year, then go to the clean address.
    const pick = url.searchParams.get("lang");
    if (isLang(pick)) {
      url.searchParams.delete("lang");
      const domain = url.hostname.endsWith("niceday-app.com") ? "; Domain=niceday-app.com" : "";
      return new Response(null, {
        status: 302,
        headers: { Location: url.pathname + url.search, "Set-Cookie": `nd-lang=${pick}; Path=/; Max-Age=31536000; SameSite=Lax; Secure${domain}`, "Cache-Control": "no-store" },
      });
    }

    // Unprefixed page: send non-Chinese visitors to their language. Crawlers stay put.
    if (localized && !BOT.test(req.headers.get("user-agent") ?? "")) {
      const cf = (req as Request & { cf?: { timezone?: string } }).cf;
      const lang = cookieLang(req) ?? langFromTz(cf?.timezone);
      if (lang !== "zh") {
        return new Response(null, { status: 302, headers: { Location: prefixed(lang, path) + url.search, Vary: "Cookie", "Cache-Control": "private, no-store" } });
      }
    }

    if (dyn && (req.method === "GET" || req.method === "HEAD")) {
      const page = await renderDetail(dyn[0], dyn[1], env, req);
      if (page) {
        const out = secure(page, path);
        if (localized) out.headers.set("Vary", "Cookie");
        return req.method === "HEAD" ? new Response(null, out) : out;
      }
    }

    let res = await env.ASSETS.fetch(req);
    const home = /^(?:\/(en|ja|ko))?\/?$/.exec(path);
    if (home && skills.length && res.ok && (res.headers.get("content-type") ?? "").includes("text/html")) {
      // Add the D1 skills after the hand-made cards on the home page.
      const l = (home[1] as Lang | undefined) ?? "zh";
      const cards = skills.map(s => card(s, l)).join("\n");
      res = new HTMLRewriter().on("div.rows", { element: el => { el.append(cards, { html: true }); } }).transform(res);
    } else if (path === "/sitemap.xml" && skills.length && res.ok) {
      const today = new Date().toISOString().slice(0, 10);
      const HL = { zh: "zh-CN", en: "en", ja: "ja", ko: "ko" } as const;
      const urls = skills.flatMap(s => LANGS.map(l => `<url><loc>${ORIGIN}${prefixed(l, `/${s.slug}`)}</loc><lastmod>${today}</lastmod>${LANGS.map(x => `<xhtml:link rel="alternate" hreflang="${HL[x]}" href="${ORIGIN}${prefixed(x, `/${s.slug}`)}"/>`).join("")}<xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}/${s.slug}"/></url>`)).join("\n");
      res = new Response((await res.text()).replace("</urlset>", `${urls}\n</urlset>`), res);
    }
    const out = secure(res, path);
    if (localized) out.headers.set("Vary", "Cookie");
    return out;
  },
};
