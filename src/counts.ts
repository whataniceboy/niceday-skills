// Page opens and clicks on the buy buttons, kept in D1 (table shop_counts) as totals per UTC day, tag, page and event,
// and shown on /admin. No address, browser string or visitor id is stored.
// Tags and events are listed in content/count.json; public/app.js sends them.
import COUNT from "../content/count.json";

const SOURCES: readonly string[] = COUNT.sources;
const EVENTS: Record<string, string> = COUNT.events;
// Crawlers that run scripts. Narrower than BOT in worker.ts, which also matches browsers real people use (Baidu, DuckDuckGo).
const CRAWLER = /bot|crawl|spider|slurp|headless|lighthouse|inspectiontool|prerender|phantomjs/i;

const CREATE = `CREATE TABLE IF NOT EXISTS shop_counts (
  day TEXT NOT NULL, src TEXT NOT NULL, page TEXT NOT NULL, event TEXT NOT NULL, n INTEGER NOT NULL,
  PRIMARY KEY (day, src, page, event)
) WITHOUT ROWID`;
const ADD = `INSERT INTO shop_counts (day, src, page, event, n) VALUES (?1, ?2, ?3, ?4, 1)
  ON CONFLICT (day, src, page, event) DO UPDATE SET n = n + 1`;
const noTable = (e: unknown) => /no such table/i.test(String(e));
const utcDay = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);

// A tag from the list, "self" for our own checks, "none" for a link without a tag, "other" for anything else.
// What the visitor sent is only compared, never stored.
function sourceOf(raw: string): string {
  if (!raw.trim()) return "none";
  const tag = raw.trim().toLowerCase().replace(/[^a-z0-9_-]+$/, ""); // punctuation that stuck to a pasted link
  return tag === "self" || SOURCES.includes(tag) ? tag : "other";
}

export async function handleCount(req: Request, db: D1Database | undefined, pageExists: (path: string) => Promise<boolean>): Promise<Response> {
  const answer = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  // Browsers put Origin on every POST, so another site cannot make its visitors count here.
  if (req.headers.get("origin") !== new URL(req.url).origin) return answer(403);
  if (CRAWLER.test(req.headers.get("user-agent") ?? "")) return answer(204);
  if (Number(req.headers.get("content-length")) > 1000) return answer(413);
  const sent = new URLSearchParams(await req.text());
  const event = sent.get("event") ?? "", page = sent.get("page") ?? "";
  if (!Object.hasOwn(EVENTS, event) || !(await pageExists(page))) return answer(400);
  if (!db) return answer(503);
  const add = () => db.prepare(ADD).bind(utcDay(), sourceOf(sent.get("src") ?? ""), page, event).run();
  try {
    await add().catch(async e => {
      if (!noTable(e)) throw e;
      await db.prepare(CREATE).run(); // the first count ever
      await add();
    });
  } catch (e) {
    console.error("counts: D1 write failed", e);
    return answer(503);
  }
  return answer(204);
}

// ---------- /admin ----------

interface Row { day: string; src: string; page: string; event: string; n: number }

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const anyLang = (page: string) => page.replace(/^\/(en|ja|ko)(?=\/|$)/, "") || "/";
const NAMES: Record<string, string> = { none: "没带标记", other: "标记不在清单里", self: "self（自己人）" };

const ADMIN_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "private, no-store, no-transform", // no-transform also keeps Cloudflare from adding its analytics script
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

// The browser asks for a user name and a password: any name, and ADMIN_KEY as the password.
async function keyOk(req: Request, key: string): Promise<boolean> {
  const m = /^Basic\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  if (!m) return false;
  let given: string;
  try { given = atob(m[1]).replace(/^[^:]*:/, ""); } catch { return false; }
  const [a, b] = await Promise.all([given, key].map(s => crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))));
  return crypto.subtle.timingSafeEqual(a, b);
}

export async function handleAdmin(req: Request, db: D1Database | undefined, key: string, pages: string[]): Promise<Response> {
  if (!(await keyOk(req, key))) {
    return new Response("需要密钥。\n", { status: 401, headers: { ...ADMIN_HEADERS, "Content-Type": "text/plain; charset=utf-8", "WWW-Authenticate": 'Basic realm="skills counts", charset="UTF-8"' } });
  }
  const q = new URL(req.url).searchParams;
  const day = (name: string, otherwise: string) => (/^\d{4}-\d{2}-\d{2}$/.test(q.get(name) ?? "") ? q.get(name)! : otherwise);
  const from = day("from", utcDay(Date.now() - 29 * 864e5)), to = day("to", utcDay());
  let rows: Row[] = [];
  try {
    if (db) rows = (await db.prepare("SELECT day, src, page, event, n FROM shop_counts WHERE day BETWEEN ?1 AND ?2 ORDER BY day DESC, page, src, event").bind(from, to).all<Row>()).results;
  } catch (e) {
    if (!noTable(e)) throw e; // no table: nothing has been counted yet
  }

  const sum = (page: string, events: string[], src?: string) => rows.reduce((n, r) =>
    n + (anyLang(r.page) === page && events.includes(r.event) && (src ? r.src === src : r.src !== "self") ? r.n : 0), 0);
  const sources = [...new Set([...SOURCES, "none", "other", ...rows.map(r => r.src).filter(s => s !== "self"), "self"])];
  const buys = Object.keys(EVENTS).filter(e => e.startsWith("buy_")), others = Object.keys(EVENTS).filter(e => !buys.includes(e));
  const one = (event: string): [string, string[]] => [EVENTS[event].replace("购买 · ", ""), [event]];
  const table = (page: string) => {
    // A click on a home page card counts for the skill it sells, so the home page itself has no buy columns.
    const cols = page === "/" ? others.map(one) : [...others.map(one), ["点购买", buys] as [string, string[]], ...buys.map(one)];
    const line = (name: string, src?: string) => `<tr><th scope="row">${esc(name)}</th>${cols.map(([, events]) => `<td>${sum(page, events, src)}</td>`).join("")}</tr>`;
    return `<h2>${page === "/" ? "首页" : esc(page)}</h2>
<div class="scroll"><table><tr><th>来源标记</th>${cols.map(([label]) => `<th>${esc(label)}</th>`).join("")}</tr>
${line("合计（不含 self）")}
${sources.map(s => line(NAMES[s] ?? s, s)).join("\n")}</table></div>`;
  };
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>计数 · NiceDay skills</title>
<style>:root{color-scheme:light dark}body{margin:0 auto;max-width:960px;padding:16px;font:15px/1.7 ui-monospace,Menlo,Consolas,"PingFang SC",monospace}h1{font-size:22px}h2{font-size:17px;margin:32px 0 8px}
.scroll{overflow-x:auto}table{border-collapse:collapse;font-size:14px}th,td{padding:6px 12px 6px 0;border-bottom:1px solid #8886;text-align:right;white-space:nowrap}th:first-child{text-align:left}.log th,.log td{text-align:left}
form{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center}input,button{font:inherit;padding:6px 8px}p{max-width:62ch}</style></head><body>
<h1>计数</h1>
<form method="get" action="/admin"><label>从 <input type="date" name="from" value="${from}"></label><label>到 <input type="date" name="to" value="${to}"></label><button>查看</button></form>
${[...new Set([...pages, ...rows.map(r => anyLang(r.page))])].sort((a, b) => Number(a === "/") - Number(b === "/")).map(table).join("\n")}
<h2>说明</h2>
<p>日期按 UTC。访客：打开过这个页面的浏览器数，同一个浏览器 30 天内只算一次，四种语言算同一个页面。打开：页面每载入一次记一次，刷新、换语言也算。点购买：点了去付款页的按钮，不等于付款；后面几列是各个按钮。关掉 JavaScript 的人记不到。</p>
<h2>逐日明细</h2>
${rows.length ? `<div class="scroll"><table class="log"><tr><th>日期</th><th>页面</th><th>标记</th><th>事件</th><th>次数</th></tr>
${rows.map(r => `<tr><td>${esc(r.day)}</td><td>${esc(r.page)}</td><td>${esc(r.src)}</td><td>${esc(EVENTS[r.event] ?? r.event)}</td><td>${r.n}</td></tr>`).join("\n")}</table></div>` : "<p>这段时间没有记录。</p>"}
</body></html>
`;
  return new Response(html, { headers: ADMIN_HEADERS });
}
