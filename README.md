# skills.niceday-app.com

NiceDay 的 skill 小铺：介绍我自己在用、在支付宝 SkillPay 上架的 AI agent skill。四种语言（中文、English、日本語、한국어），样式和 [niceday-app.com](https://niceday-app.com)（[whataniceboy/niceday](https://github.com/whataniceboy/niceday)）一致。

独立的 Cloudflare Worker `niceday-skills`，只绑定 `skills.niceday-app.com`。页面是构建时生成的纯静态 HTML，没有框架、没有客户端渲染。

## 结构

| 文件 | 内容 |
|---|---|
| `content/home.json` | 首页文案，四种语言 |
| `content/detail.json` | skill 详情页文案（design-drift-guard），四种语言 |
| `content/count.json` | 计数用的来源标记和事件名，见「计数」 |
| `scripts/build.mjs` | 生成 `dist/`：每页四种语言、404、sitemap、robots、给 API 发布的 skill 用的页面模板 `dist/_tpl/<lang>.html`；内联样式；CSP 哈希写进 `src/csp.generated.ts`，界面短语写进 `src/strings.generated.ts` |
| `src/worker.ts` | 语言路由、安全头；渲染通过 API 发布的 skill（读 D1） |
| `src/counts.ts` | 计数：收 `/count`，出 `/admin` |
| `public/` | 图标、图片、`app.js`（主题切换、计数） |
| `test/` | `npm test`：在本地 Worker 上查计数和安全头 |

## 路由与语言

- 中文没有前缀（`/`、`/design-drift-guard`），其他语言在 `/en`、`/ja`、`/ko` 下。
- 打开无前缀页面时，先看 `nd-lang` cookie，再看 Cloudflare 给的时区：中国大陆、港澳台 → 中文，`Asia/Tokyo` → 日文，`Asia/Seoul` → 韩文，其他 → 英文。不是中文就 302。爬虫不跳转。
- 语言切换链接带 `?lang=xx`，Worker 写 `nd-lang` cookie（域名 `niceday-app.com`，主站和小铺共用）后 302 到干净地址。
- 每页有 canonical、四语 hreflang 和 `x-default`；sitemap 里每页四条。

## 常见改动

**改文案**：改 `content/*.json`，四种语言一起改。译文按意思写，不逐句直译。

**加一个 skill**：在 `content/` 加它的文案，在 `scripts/build.mjs` 里加详情页和首页卡片，在 `src/worker.ts` 的 `PAGES` 里加路径，CI 的检查列表里加上新页面。

## 用 API 发布 skill

除了上面手写的页面，skill 也可以通过主站的内容 API 发布，不用改这个仓库、不用重新部署：

```bash
curl -X PUT https://niceday-app.com/api/skills/my-skill \
  -H "Authorization: Bearer $NICEDAY_TOKEN" -H "content-type: application/json" \
  -d '{"price":"19.90","buy":"https://skillpay.alipay.com/shelf/product?...","badge":"new","cover":"/media/skills/my-skill/cover.webp",
       "t":{"zh":{"name":"中文名","kind":"写作 · 校对","short":"首页卡片上的一句话","kv":[["价格","¥19.90 买断"]],
                  "meta":"详情页标题下的一行","tldr":"先说结论","html":"<h2>为什么做这个</h2><p>正文</p>"},
            "en":{"name":"my-skill","short":"…","tldr":"…","html":"…"}}}'
```

- 数据存在 D1 `niceday-content` 的 `skills` 表（和主站同一个库，这张表这里只读）。接口和 token 见 [niceday 仓库 README 的「内容 API」](https://github.com/whataniceboy/niceday#内容-api)。
- 发布后最迟约 30 秒生效：详情页 `/<slug>`（以及 `/en`、`/ja`、`/ko`），首页「在售 skill」里排在手写卡片后面，sitemap 自动加上。
- 字段：`t.zh.name` 必填，其余都可选；`t.<lang>` 缺的字段用中文补。`price` + `currency`（默认 CNY）和 `buy` 决定购买框；`cover` 是分享图（可以用主站 `/media/...` 上传的图）；`html` 是详情页正文，可以用本站的样式类（`.cmp`、`.chips`、`.steps`、`.two` 等）。
- 手写页面优先：slug 和 `src/worker.ts` 里 `PAGES` 中的页面重名时，D1 那条不显示。
- `draft: true` 的不上站。首页顶部「在售 N 个」是手写文案，上新后记得改 `content/home.json`。

## 计数

页面打开和购买按钮的点击按天记总数，存在 D1 `niceday-content` 的 `shop_counts` 表，第一次计数时自动建表。一行是：日期（UTC）、来源标记、页面、事件、次数。不记 IP、浏览器信息和访客编号，不用 cookie；浏览器里只留一个日期，让同一个浏览器 30 天内只算一个访客。

- **按来源分开**：链接后面加 `?src=标记`。标记清单是 `content/count.json` 的 `sources`。不在清单里的只记成 `other`，原文不保存；没带标记的记成 `none`；自己检查时用 `?src=self`，不进合计。站内跳转会把标记带下去。
- **加一个标记**：写进 `sources`。
- **加一种点击**：在 `events` 里加名字和说明，再给那个链接写上 `data-count="名字"`。名字写错时构建会失败。正文里没写名字的 SkillPay 链接记成 `buy_text`。
- **看数**：`/admin`，用户名随便填，密码是 Worker secret `ADMIN_KEY`（`npx wrangler secret put ADMIN_KEY`，填一个长随机串，例如 `openssl rand -hex 24` 的输出）。没设密钥时没有这个页面，计数照常。也可以在 Cloudflare 后台的 D1 控制台里查 `SELECT * FROM shop_counts ORDER BY day DESC`。

Cloudflare Web Analytics 的脚本由 Cloudflare 自动插进页面，CSP 只为它放行 `static.cloudflareinsights.com` 和 `cloudflareinsights.com`。它不记录网址里的参数，所以分不出标记。

## 本地

```sh
npm ci
npm test         # 构建并检查计数和安全头
npm run dev      # 构建后 wrangler dev（本地 D1 是空的，只有手写页面；
                 # 要看 API 发布的 skill，在 niceday 仓库 wrangler dev 发布后，用 --persist-to 指向那边的 .wrangler/state）
```

## 部署

推到 `main` 后由 GitHub Actions 构建、检查并 `wrangler deploy`。需要仓库 Actions secrets：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`（和 niceday 仓库同一套）。Pull request 只构建检查，不部署。
