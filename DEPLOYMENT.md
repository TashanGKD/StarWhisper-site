# StarWhisper 官方赛题站 · 部署记录

最后更新：2026-12-26（v3.2 已上线）

## 已上线地址

- **站点：** [https://tashangkd.github.io/StarWhisper-site/](https://tashangkd.github.io/StarWhisper-site/)
- **仓库：** [TashanGKD/StarWhisper-site](https://github.com/TashanGKD/StarWhisper-site)（public，默认分支 `main`）
- **部署方式：** GitHub Pages，Source = `main` / root，已添加 `.nojekyll`。
- **状态：** 已上线；首页返回 200，标题为 `StarWhisper · 星语 · 盖亚智能体科学发现挑战赛`，字体与 NASA 赛题图片正常加载，深色星榜正常。

### 发布方式与环境备注

- 用户 GitHub 账号（`UCAS2026`）已通过 Git Credential Manager 授权（`repo`、`workflow`、`gist` scope），对 `TashanGKD/StarWhisper-site` 有 admin 权限。
- 当前环境直连 `github.com` 的 Git HTTPS 连接会被重置（全局还把 GitHub URL 改写到了 `ghfast.top`），因此初次发布与后续更新使用 **GitHub REST / Git Data API** 上传同一份文件树并更新 `main`，没有把 OAuth 凭据发送到第三方代理。
- 远程仓库是发布快照（含全部站点文件、预览、单文件与文档，共 121 个文件，约 53 MB）；本地 `astroharbor-redesign` 独立仓库保留完整 v1.0 → v3.2 提交与标签历史。
- 2026-12-26 上线时首页 `main` 指向发布提交 `043216e18b1a455c57ea4ac82ec6cd4fe4d32d2c`；之后若更新页面，该 SHA 会前进。

### 静态托管的边界

GitHub Pages 不运行 `server.mjs`，所以公网静态站**没有实时榜单代理**：

- `app.js` 在 `file:` 与 `*.github.io` 环境下直接使用内嵌的设计快照（2026-12-24 23:03 CST），**不再请求同源 `/api/v1/leaderboard`**，控制台不会出现 404。
- 顶栏星榜状态显示「演示快照」，手动点击刷新会提示「当前为 GitHub Pages 静态预览，榜单使用内置快照」。
- 其余功能（星图、螺旋星系、彗星、赛题画面动画、提示词复制、双赛道切换）都是前端本地逻辑，静态托管下正常。
- 如需实时星榜：把站点部署到运行 `node server.mjs` 的服务器（同源 `/api/v1/leaderboard` 代理）并让 Nginx 反代到 4173；或另外提供对 `https://astro.deltae.tech/api/v1/leaderboard` 的同源代理 / CORS 方案（上游当前没有 `Access-Control-Allow-Origin`，浏览器不能直连）。

### 关于其他 Tashan 站点

- `https://tashan.ac.cn/` 为 Tashan 公开社区站点。
- `https://gaia.tashan.ac.cn/` 是现有公开的「Gaia · 他山天文科学验证赛」React 页面（仍为旧 AstroHarbor 文案），**本轮没有修改它**，也没有它的发布权限；本次上线在 GitHub Pages 的 StarWhisper-site，而非替换该域名。
- 如需自定义域名（如 `starwhisper.tashan.ac.cn`）：在 GitHub 仓库 Settings → Pages → Custom domain 添加；在 DNS 添加 CNAME 指向 `tashangkd.github.io`；开启 Enforce HTTPS。可另行请你提供域名与 DNS 权限后执行。

## 本地预览与单文件

```bash
cd astroharbor-redesign
node server.mjs            # http://127.0.0.1:4173/  （实时榜单同源代理，仅本地/Node 服务器）
node scripts/build-fonts.cjs
node scripts/build-standalone.cjs   # → share/StarWhisper-v3.2-standalone.html
```

单文件可直接打开、下载或作为独立静态页上传；不依赖其他文件。

## 后续更新页面（GitHub API 路线）

若本机仍无法直接 `git push`，可用已登录账号的 GCM 凭据读 `git credential fill`，通过 GitHub Git Data API：

1. `POST /git/blobs` 上传改动文件内容；
2. `POST /git/trees`（带 `base_tree` = 当前远程 main tree）只覆盖改动路径；
3. `POST /git/commits`（`parents` = 当前远程 main commit）；
4. `PATCH /git/refs/heads/main` 更新引用。

也可在 GitHub 网页上传改动，或先在网络可直连 GitHub 的环境执行 `git push`。推送后 Pages 通常 30–60 秒重新构建。

## 上线验证记录

- 公网 URL 200；`<title>`、`meta version=3.2`、StarWhisper 顶栏、完整中文赛名眉题与深色星榜类名正确。
- 页面资源：`styles.css` / `app.js` / `data.js` / 两幅 NASA 图片 / 10 个字体文件 / 单文件下载均返回 200。
- 1440×900 的 Edge 真实渲染：4 项字体检测通过、无横向溢出、星榜显示 4 行快照、`data-source=snapshot`。
- 修复后公网无 404 资源请求；控制台无 error。
