# skills.niceday-app.com

NiceDay 的 skill 小铺：介绍我自己在用、在支付宝 SkillPay 上架的 AI agent skill。四种语言（中文、English、日本語、한국어），样式和 [niceday-app.com](https://niceday-app.com)（[whataniceboy/niceday](https://github.com/whataniceboy/niceday)）一致。

独立的 Cloudflare Worker `niceday-skills`，只绑定 `skills.niceday-app.com`。页面是构建时生成的纯静态 HTML，没有框架、没有客户端渲染。

## 结构

| 文件 | 内容 |
|---|---|
| `content/home.json` | 首页文案，四种语言 |
| `content/detail.json` | skill 详情页文案（design-drift-guard），四种语言 |
| `scripts/build.mjs` | 生成 `dist/`：每页四种语言、404、sitemap、robots；内联样式；CSP 哈希写进 `src/csp.generated.ts` |
| `src/worker.ts` | 只做语言路由和安全头，其余交给静态资源 |
| `public/` | 图标、图片、`app.js`（主题切换） |

## 路由与语言

- 中文没有前缀（`/`、`/design-drift-guard`），其他语言在 `/en`、`/ja`、`/ko` 下。
- 打开无前缀页面时，先看 `nd-lang` cookie，再看 Cloudflare 给的时区：中国大陆、港澳台 → 中文，`Asia/Tokyo` → 日文，`Asia/Seoul` → 韩文，其他 → 英文。不是中文就 302。爬虫不跳转。
- 语言切换链接带 `?lang=xx`，Worker 写 `nd-lang` cookie（域名 `niceday-app.com`，主站和小铺共用）后 302 到干净地址。
- 每页有 canonical、四语 hreflang 和 `x-default`；sitemap 里每页四条。

## 常见改动

**改文案**：改 `content/*.json`，四种语言一起改。译文按意思写，不逐句直译。

**加一个 skill**：在 `content/` 加它的文案，在 `scripts/build.mjs` 里加详情页和首页卡片，在 `src/worker.ts` 的 `PAGES` 里加路径，CI 的检查列表里加上新页面。

## 本地

```sh
npm ci
npm run dev      # 构建后 wrangler dev
```

## 部署

推到 `main` 后由 GitHub Actions 构建、检查并 `wrangler deploy`。需要仓库 Actions secrets：`CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`（和 niceday 仓库同一套）。Pull request 只构建检查，不部署。
