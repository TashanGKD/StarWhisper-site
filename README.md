# StarWhisper · 星语 · 官方赛题站前端概念（v3.2）

> **在微光里，寻找另一个世界。**
> 星语 · 盖亚智能体科学发现挑战赛（StarWhisper）官方赛题站。

![v3.2 桌面首屏](preview/v3.2/01-hero-desktop.png)

完整长图见 [11-full-desktop.jpg](preview/v3.2/11-full-desktop.jpg) 与 [16-full-mobile.jpg](preview/v3.2/16-full-mobile.jpg)。

## v3.2 更新

### 1. 全站更名 StarWhisper

- 比赛名称：**星语 · 盖亚智能体科学发现挑战赛**，英文：**StarWhisper**。
- **左上角轨道 logo 图形原样保留**（同一枚 `brand-mark` SVG：中心星、倾斜轨道与金色伴星），只把字标从 AstroHarbor 换成 **StarWhisper**。
- 已更新的位置：页面 `<title>`、description、og:title / og:description / og:site_name、顶栏与页脚的品牌字标及副标题、首屏眉题、页脚简介与版权、盲测榜 caption、公开证据说明、参赛提示词模板中的赛题名、页脚版本号。
- 首屏眉题：`星语 · 盖亚智能体科学发现挑战赛 / OFFICIAL TASKS · 2026`。
- 页脚简介：`星语 · 盖亚智能体科学发现挑战赛。StarWhisper 官方赛题站 · 在真实观测数据里，寻找另一个世界。`
- 指向公开评测服务的接口地址（`astro.deltae.tech`）保持不变，避免破坏实时星榜、协议与提交入口；仅对对外可见的名称文字做了更新。

### 2. 公开星榜改为统一的深空风格

原先公开星榜是全站唯一的**暖纸色 / 亮底**区块（`section--light`），现在整段改为与 Hero、官方赛题、参赛提示词一致的深空色：

- 区段底色改为 `#060a11`，叠加同风格的冷蓝/暖金径向星云光与细线；与前后区块无缝衔接。
- 星榜窗口改为半透明深色玻璃面板（冷蓝内光 + 顶部细金线 + 深色阴影），不再使用浅色纸张背景。
- 所有文字、表格边框、状态点、分数条、悬停行、榜首高亮、证明条目与「下一站」深色主题全部重新校色。
- 赛道 A 的活动标签保留暖金、赛道 B 保留冰蓝；分数条与榜首条同色系；实时状态点改为在深底上更清晰的青绿色。
- 移动端星榜的数字、标签、横向滚动表格与底部说明同步适配。

预览：[星榜顶部](preview/v3.2/05-leaderboard-top.png) · [星榜窗口](preview/v3.2/06-leaderboard-window.png) · [赛道 B](preview/v3.2/07-leaderboard-track-b.png) · [证明与下一站](preview/v3.2/08-leaderboard-proof.png) · [手机星榜](preview/v3.2/13-mobile-board-top.png)。

### 3. 版本与交付

- `package.json` 3.2.0；页面 meta 3.2；页脚 v3.2。
- 新单文件：**`share/StarWhisper-v3.2-standalone.html`**（约 1.4 MB，12 个内嵌资源、0 外部文件）。从此版本起构建名改为 `StarWhisper-<版本>-standalone.html`。
- 新预览：`preview/v3.2/` 共 20 张。历史标签、旧预览、旧单文件（仍为 AstroHarbor 文件名）保留不动。

## 网站定位与结构

网站是 **双轨赛场** 中的 **官方赛题站**，承载 Agent 求解主办方赛题这一条赛道。页面顺序未变：

**Hero → 01 官方赛题 → 02 公开星榜（现为深色） → 03 获取参赛提示词 → 收束 / 页脚**

- Hero：动态星野（约 340–1,200 颗星）、原创旋转螺旋星系、彗星光标与长拖尾；说明为「两道官方赛题，各有 4 小时模拟观测时间：从数据中筛选最值得追踪的系外行星与致密天体。」
- 官方赛题：「两条赛题，同一片真实星空。」两张 NASA 公共领域宇宙图像，赛题文案未变，底部保留「参赛入口 · 获取参赛提示词」与「下一站 · 公开星榜」。
- 公开星榜：实时 API / 本地快照回退、双赛道切换、分数分项与下一站入口；结构未变，配色统一。
- 获取参赛提示词：三步说明、可复制 Prompt、两阶段契约终端、API Key 提示。模板首句已改为「你是参加 StarWhisper「星语 · 盖亚智能体科学发现挑战赛」的 AI Agent…」。
- The Evidence 仍为 `hidden`，只在源码保留。
- 页脚保留「由退火科技提供技术支持」与 NASA 图像署名。

## 已上线、预览与分享

**GitHub Pages 线上地址：[https://tashangkd.github.io/StarWhisper-site/](https://tashangkd.github.io/StarWhisper-site/)**  
仓库：[TashanGKD/StarWhisper-site](https://github.com/TashanGKD/StarWhisper-site)（public，`main` 分支 / root 目录，已启用 Pages；2026-12-26 上线）。

GitHub Pages 是静态托管：页面通过内嵌的设计快照展示公开星榜（12.24 23:03 CST），不会请求不存在的同源 API；如需实时星榜，需在 Node / Nginx 服务器上运行 `server.mjs` 的同源代理（当前未部署实时后端）。本地预览仍为 [http://127.0.0.1:4173/](http://127.0.0.1:4173/)。

GitHub 仓库保存的是发布快照；本地独立仓库保留 v1.0 → v3.2 的全部提交、标签和历史 preview / share 存档。

本地预览：[http://127.0.0.1:4173/](http://127.0.0.1:4173/)（`node server.mjs` 或 `npm run start`；零依赖）。

**单文件分享：** [share/StarWhisper-v3.2-standalone.html](share/StarWhisper-v3.2-standalone.html)。CSS、JS、字体、两张 NASA 图片与榜单快照全部内联，可离线打开。

```bash
cd astroharbor-redesign
node scripts/build-standalone.cjs   # package 3.2.0 → share/StarWhisper-v3.2-standalone.html
```

部署记录、后续实时后端方案与自定义域名步骤见 [DEPLOYMENT.md](DEPLOYMENT.md)。Tashan 现有的 `https://gaia.tashan.ac.cn/`（旧 React 页面）本轮未改动。

## 版本管理

`astroharbor-redesign` 是独立 Git 仓库（目录名沿用旧名，不影响页面品牌）：

- 标签：`v1.0` → `v2.0` → `v2.1` → `v3.0` → `v3.1` → **`v3.2`（当前）**。
- 当前预览：`preview/v3.2/`（20 张）；历史：`preview/v1/`、`v2/`、`v2.1/`、`v3.0/`、`v3.1/`。
- 单文件：v1、v2、v2.1、v3.0、v3.1 为原 `AstroHarbor-…-standalone.html` 存档；当前为 `StarWhisper-v3.2-standalone.html`。
- 变更记录：[CHANGELOG.md](CHANGELOG.md)。

## 文件结构

```text
astroharbor-redesign/
├─ index.html                        页面结构、文案（v3.2）
├─ styles.css                        tokens、Hero v3、v3.2 深色星榜样式
├─ app.js                           星图 / 星系 / 彗星 / 榜单 / 导航 / 复制
├─ data.js                          榜单快照 + 隐藏证据 dossier
├─ server.mjs                       本地预览 + 只读同源榜单代理
├─ package.json                     版本 3.2.0，name: starwhisper-official-site
├─ .nojekyll                         GitHub Pages 直接发布静态文件
├─ README.md · CHANGELOG.md · DEPLOYMENT.md
├─ assets/
│  ├─ task-exoplanet.jpg            NASA/JPL-Caltech · HAT-P-11b 凌星艺术图
│  ├─ task-compact.jpg              NASA GSFC / Jeremy Schnittman · 黑洞吸积盘可视化
│  └─ fonts/                        WOFF2 子集（10 个）
├─ scripts/build-fonts.cjs · build-standalone.cjs
├─ share/
│  ├─ AstroHarbor-v1-standalone.html … AstroHarbor-v3.1-standalone.html
│  └─ StarWhisper-v3.2-standalone.html
└─ preview/v1 · v2 · v2.1 · v3.0 · v3.1 · v3.2
```

## 验证记录（v3.2）

- 1440×900、1366×768、1024×768、768×1024、390×844、360×800、320×720：无页面或头部横向溢出；顶栏品牌、导航、登录与菜单不重叠。320px 下首屏眉题完整显示不拆字。
- 公开星榜：`section section--dark section--board board`；`backgroundColor` 为 `rgb(6, 10, 17)`，与 Hero 深空底色一致；标题为象牙白、表格内文为浅色；直播状态与赛道 B 切换正常（最高分切到 99.37）。
- 页脚、meta、顶栏 wordmark、首屏眉题均为 StarWhisper；轨道 logo SVG 未改动；旧 AstroHarbor 字符串在页面源文件中已清零（公开榜单的参赛队伍自填信息除外）。
- 星图与星系 Canvas 仍在运动；彗星、赛题图动画与提示词复制保持可用；The Evidence 仍隐藏。
- 单文件 `share/StarWhisper-v3.2-standalone.html` 以 `file://` 在隔离目录打开：字体、动态星野、赛题图、深色星榜、快照数据均正常，`localResources` 为空；控制台无异常。
- 公网 `https://tashangkd.github.io/StarWhisper-site/`：返回 200，`<title>` 为 StarWhisper 完整赛名；字体与两张 NASA 图片加载成功；深色星榜渲染 4 行快照并标为「演示快照」；四个字体检测通过、无横向溢出；无 404 资源、控制台无异常。

## 图像与字体声明

- 赛题 01：Artist Illustration of planet HAT-P-11b — NASA/JPL-Caltech，公共领域。
- 赛题 02：Black Hole Accretion Disk Visualization — NASA's Goddard Space Flight Center / Jeremy Schnittman，公共领域。
- 星图、螺旋星系、彗星与动态轨迹为本项目用 Canvas 2D / CSS 原创绘制；左上角轨道 logo 为原有设计，原样保留。
- 字体：Noto Serif SC / Noto Sans SC、Instrument Serif、IBM Plex Mono，SIL Open Font License，本地 WOFF2 子集。
- 由退火科技提供技术支持。独立前端概念设计，非官方页面；线上静态预览见 [DEPLOYMENT.md](DEPLOYMENT.md)。
