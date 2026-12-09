// skills.niceday-app.com: every page is a static file in dist/. This Worker only does language routing
// (same rules as niceday-app.com) and adds security headers; everything else goes to the static assets.
import { CSP } from "./csp.generated";

interface Env { ASSETS: Fetcher }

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
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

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
    if (PAGES.has(path) && !BOT.test(req.headers.get("user-agent") ?? "")) {
      const cf = (req as Request & { cf?: { timezone?: string } }).cf;
      const lang = cookieLang(req) ?? langFromTz(cf?.timezone);
      if (lang !== "zh") {
        return new Response(null, { status: 302, headers: { Location: prefixed(lang, path) + url.search, Vary: "Cookie", "Cache-Control": "private, no-store" } });
      }
    }

    const res = await env.ASSETS.fetch(req);
    const out = secure(res, path);
    if (PAGES.has(path)) out.headers.set("Vary", "Cookie");
    return out;
  },
};
