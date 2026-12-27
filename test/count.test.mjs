// Page and buy-button counts, against the built site in a local Worker with an empty local D1. Run: npm test
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createTestHarness } from "wrangler";

const SITE = "https://skills.niceday-app.com";
const BROWSER = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";
const COUNT = JSON.parse(readFileSync("content/count.json", "utf8"));
const worker = secrets => createTestHarness({ workers: [{ configPath: "./wrangler.jsonc", secrets }] });
const server = worker({ ADMIN_KEY: "test-key" });
let db;

const get = (path, headers = {}) => server.fetch(SITE + path, { redirect: "manual", headers: { "user-agent": BROWSER, cookie: "nd-lang=zh", ...headers } });
const count = (fields, headers = {}) => server.fetch(`${SITE}/count`, { method: "POST", headers: { origin: SITE, "user-agent": BROWSER, ...headers }, body: new URLSearchParams(fields) });
const rows = async () => {
  try { return (await db.prepare("SELECT src, page, event, n FROM shop_counts ORDER BY src, page, event").all()).results.map(r => `${r.src} ${r.page} ${r.event} ${r.n}`); }
  catch (e) { if (/no such table/.test(String(e))) return []; throw e; }
};
const clear = () => db.prepare("DELETE FROM shop_counts").run();
const P = "/design-drift-guard";

before(async () => { await server.listen(); db = (await server.getWorker().getEnv()).DB; });
after(() => server.close());

test("nothing is written for a request that is not a count from our own page", async () => {
  const good = { event: "open", page: P, src: "ndg_x" };
  assert.equal((await count(good, { origin: "https://example.com" })).status, 403);
  assert.equal((await server.fetch(`${SITE}/count`, { method: "POST", headers: { "user-agent": BROWSER }, body: new URLSearchParams(good) })).status, 403);
  assert.equal((await count({ ...good, src: "x".repeat(2000) })).status, 413);
  for (const event of ["", "nope", "OPEN", "constructor", "__proto__", "toString"]) assert.equal((await count({ ...good, event })).status, 400, `event ${event}`);
  for (const page of ["", "/nope", "/en/", `${P}/`, `/fr${P}`, "//", "/admin", "design-drift-guard", `${P}?src=x`, "constructor"]) assert.equal((await count({ ...good, page })).status, 400, `page ${page}`);
  for (const ua of ["Googlebot/2.1", BROWSER.replace("Chrome/", "HeadlessChrome/"), "Chrome-Lighthouse"]) assert.equal((await count(good, { "user-agent": ua })).status, 204);
  assert.equal((await get("/count")).status, 404);
  assert.deepEqual(await rows(), []);
});

test("the first count makes the table; the same thing again adds one", async () => {
  await Promise.all([count({ event: "visitor", page: P }), count({ event: "open", page: P })]);
  assert.equal((await count({ event: "open", page: P })).status, 204);
  assert.deepEqual(await rows(), [`none ${P} open 2`, `none ${P} visitor 1`]);
  await clear();
});

test("tags: the list and self are kept, anything else is only “other”", async () => {
  for (const src of [...COUNT.sources, "self"]) await count({ event: "open", page: P, src });
  assert.deepEqual(await rows(), [...COUNT.sources, "self"].sort().map(s => `${s} ${P} open 1`));
  await clear();
  for (const src of [COUNT.sources[0].toUpperCase(), ` ${COUNT.sources[0]}）。`]) await count({ event: "open", page: P, src });
  for (const src of ["<script>", "x' OR 1=1", "constructor", "none", "other", "\0", "😀", `${COUNT.sources[0]}<b>`]) await count({ event: "open", page: P, src });
  for (const src of ["", "  "]) await count({ event: "open", page: P, src });
  assert.deepEqual(await rows(), [`${COUNT.sources[0]} ${P} open 2`, `none ${P} open 2`, `other ${P} open 8`]);
  await clear();
});

test("every page names itself, and every SkillPay link has a name", async () => {
  for (const lang of ["", "/en", "/ja", "/ko"]) for (const path of ["", P]) {
    const address = lang + path || "/", html = await (await get(address)).text();
    assert.ok(html.includes(`<body data-page="${address}">`), address);
    const links = [...html.matchAll(/<a [^>]*href="https:\/\/skillpay\.alipay\.com\/[^>]*>/g)].map(m => m[0]);
    assert.deepEqual(links.map(a => /data-count="(\w+)"/.exec(a)?.[1]), path ? ["buy_top", "buy_end"] : ["buy_card"], address);
    if (!path) assert.ok(links[0].includes(`data-page="${lang}${P}"`), address);
    for (const event of ["open", ...(path ? ["buy_top", "buy_end"] : [])]) assert.equal((await count({ event, page: address })).status, 204);
  }
  assert.doesNotMatch(readFileSync("dist/404.html", "utf8"), /data-page/);
  await clear();
});

test("a skill published through the content API is counted too", async () => {
  const other = worker({}); // a second Worker: it reads the list of skills on its first request, and it has no ADMIN_KEY
  await other.listen();
  try {
    const env = await other.getWorker().getEnv();
    await env.DB.prepare("CREATE TABLE skills (slug TEXT PRIMARY KEY, position INTEGER DEFAULT 0, draft INTEGER DEFAULT 0, data TEXT)").run();
    await env.DB.prepare("INSERT INTO skills (slug, data) VALUES ('my-skill', ?1)").bind(JSON.stringify({ slug: "my-skill", price: "1", buy: "https://skillpay.alipay.com/x", t: { zh: { name: "测试" } } })).run();
    const page = async path => (await other.fetch(SITE + path, { headers: { "user-agent": BROWSER, cookie: "nd-lang=zh" } })).text();
    const detail = await page("/en/my-skill");
    assert.ok(detail.includes('<body data-page="/en/my-skill">'));
    assert.deepEqual([...detail.matchAll(/data-count="(\w+)"/g)].map(m => m[1]), ["buy_top", "buy_end"]);
    assert.match(await page("/"), /data-count="buy_card" data-page="\/my-skill"/);
    const res = await other.fetch(`${SITE}/count`, { method: "POST", headers: { origin: SITE, "user-agent": BROWSER }, body: new URLSearchParams({ event: "buy_top", page: "/en/my-skill" }) });
    assert.equal(res.status, 204);
    assert.equal((await other.fetch(`${SITE}/admin`)).status, 404); // no key set, no page
  } finally { await other.close(); }
});

test("/admin needs the key and leaves self out of the total", async () => {
  const login = key => ({ authorization: `Basic ${Buffer.from(`me:${key}`).toString("base64")}` });
  assert.equal((await get("/admin")).status, 401);
  for (const key of ["", "wrong", "test-key "]) assert.equal((await get("/admin", login(key))).status, 401, key);
  assert.equal((await get("/admin", { authorization: "Basic %%%" })).status, 401);
  assert.equal((await get("/admin", login("test-key"))).status, 200); // before the first count of the day as well
  for (const [event, src, page] of [["open", COUNT.sources[0], P], ["open", COUNT.sources[0], `/en${P}`], ["open", "self", P], ["buy_top", COUNT.sources[0], P], ["buy_end", "", P], ["buy_top", "self", P]]) await count({ event, src, page });
  const res = await get("/admin", login("test-key")), html = await res.text();
  assert.match(res.headers.get("cache-control"), /no-store, no-transform/);
  assert.match(res.headers.get("x-robots-tag"), /noindex/);
  // The first table is the skill page. Read each row by column name, so that a new event does not move the numbers.
  const cols = [.../<tr><th>来源标记<\/th>((?:<th>[^<]+<\/th>)+)<\/tr>/.exec(html)[1].matchAll(/<th>([^<]+)</g)].map(m => m[1]);
  const line = name => {
    const n = new RegExp(`<th scope="row">${name}</th>((?:<td>\\d+</td>)+)`).exec(html)[1].match(/\d+/g).map(Number);
    assert.equal(n.length, cols.length);
    return Object.fromEntries(n.map((v, i) => [cols[i], v]).filter(([, v]) => v));
  };
  assert.deepEqual(line("合计（不含 self）"), { 打开: 2, 点购买: 2, 页首按钮: 1, 页尾按钮: 1 });
  assert.deepEqual(line(COUNT.sources[0]), { 打开: 2, 点购买: 1, 页首按钮: 1 });
  assert.deepEqual(line("self（自己人）"), { 打开: 1, 点购买: 1, 页首按钮: 1 });
  assert.match(await (await get("/admin?from=2020-01-01&to=2020-01-31", login("test-key"))).text(), /这段时间没有记录/);
  await clear();
});

test("the security header lets in Cloudflare's analytics and nothing else", async () => {
  const csp = Object.fromEntries((await get("/")).headers.get("content-security-policy").split("; ").map(d => [d.split(" ")[0], d.split(" ").slice(1).join(" ").replace(/'sha256-[^']+'/, "HASH")]));
  assert.deepEqual(csp, {
    "default-src": "'self'",
    "script-src": "'self' HASH https://static.cloudflareinsights.com",
    "connect-src": "'self' https://cloudflareinsights.com",
    "style-src": "'self' 'unsafe-inline'",
    "img-src": "'self' data: https://niceday-app.com",
    "base-uri": "'none'",
    "form-action": "'none'",
    "frame-ancestors": "'none'",
  });
});
