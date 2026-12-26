# StarWhisper 官方赛题站 · 部署说明与当前状态

更新：2026-12-26

## 当前状态：尚未上线

本轮检查了以下环境，确认**目前无法把站点实际发布到 TashanGKD 的服务器**：

- GitHub 公共组织 [TashanGKD](https://github.com/TashanGKD) 存在（组织名 Tashan），公开站点为 `https://tashan.ac.cn/`，并有 GitHub Pages 用法（例如 `https://tashangkd.github.io/cc_plugins/`）。
- 进一步发现 Tashan 已有一个公开的 Gaia 站点：`https://gaia.tashan.ac.cn/`（标题「Gaia · 他山天文科学验证赛」，nginx 上的 React 单页应用，页面仍用旧 AstroHarbor 文案）。它很可能就是本次建议的部署目标；该站当前公开可读，但本机没有它的仓库、SSH、管理后台或发布入口。
- 公开仓库列表中没有 StarWhisper / 星语赛题站仓库，也没有公开写明可用于静态站发布的服务器地址或上传入口。
- 本机没有 `gh` CLI、`GITHUB_TOKEN` / `GH_TOKEN` 环境变量、SSH 私钥，也没有为这个仓库配置 Git remote。Git 凭据管理器未保存 GitHub 凭据（读取时只弹出了要求交互登录的窗口，已取消并关闭）。
- 因此本轮**没有创建仓库、没有 push、没有向任何服务器上传文件，也没有修改 TashanGKD、`gaia.tashan.ac.cn` 的任何内容**。

站点工程已经完整准备好，下面任选一种授权方式后即可发布。

## 需要你提供 / 确认的内容

发布前请确定目标仓库或服务器；具体的凭据 **不要直接贴在对话里**，放在这台机器可用的安全位置，或由你在界面里登录。

### 路线 A：TashanGKD 的 GitHub 仓库 + GitHub Pages（最简单的静态发布）

需要你做：

1. 用你的 GitHub 账号在 TashanGKD 下创建一个空仓库（例如 `StarWhisper-site`），或告诉我们已有的目标仓库名与分支。
2. 在这台机器上登录一个有写入权限的 GitHub 账号，或让仓库可被当前凭据推送（若使用 PAT，请用本地凭据管理器保存，不要发到聊天里）。
3. 告知是否接受 GitHub Pages 地址 `https://tashangkd.github.io/<仓库名>/` 作为公网地址；如果你要自定义域名（例如 `starwhisper.tashan.ac.cn`），还需要该域名解析到 GitHub Pages 的 CNAME。

之后我们可以：

```bash
# 仅示意：在确认目标仓库后执行
git remote add origin https://github.com/TashanGKD/<仓库名>.git
git push -u origin main
# 在 GitHub → Settings → Pages 选择 main / root
```

注意：GitHub Pages 只有静态文件。页面会显示内嵌的榜单快照（或直连上游 API，若浏览器允许跨域），**不会运行 `server.mjs` 的同源代理**；如需实时榜单的稳定代理，请使用路线 B 或另外加服务端代理。

### 路线 B：Tashan 的自用服务器（Nginx / Node）

需要你提供：

- 服务器域名或 IP、SSH 主机别名（在 `~/.ssh/config` 中配置好，且本机可无交互登录）；
- 希望部署到服务器上的目录；
- 谁负责 DNS 与 HTTPS（若已有 Nginx 站点，需要允许新增一个 server block / 反代）；
- 是否希望启用实时榜单代理（`node server.mjs`，默认 `127.0.0.1:4173`）。

发布内容可以是整个 `astroharbor-redesign` 目录（静态文件 + 可选 Node 代理）：

```bash
cd astroharbor-redesign
node server.mjs          # 预览 / 可选服务端口（零依赖）
```

或只部署静态文件并把 `/api/v1/leaderboard` 反代到 `https://astro.deltae.tech/api/v1/leaderboard`。

如果只想要一个文件，也可以直接上传
[share/StarWhisper-v3.2-standalone.html](share/StarWhisper-v3.2-standalone.html) 作为独立页面——它不依赖任何其他文件。

## 发布验证清单（上线后）

- [ ] 首页返回 200，标题为 `StarWhisper · 星语 · 盖亚智能体科学发现挑战赛`；
- [ ] 顶栏与页脚显示 StarWhisper，轨道 logo 保留；
- [ ] 公开星榜为深空色，可在 A / B 赛道间切换；
- [ ] 单文件版或静态路径下的字体、赛题图片、星图与星系动画正常；
- [ ] 页脚「由退火科技提供技术支持」与图像署名可见；
- [ ] 若启用实时代理，`/api/v1/leaderboard` 返回 200；否则确认页面回退到设计快照的提示可见。
