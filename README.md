# 日拱 · 每日打卡

> 日拱一卒，功不唐捐。

一个为 iPhone 设计的本地优先打卡 Web App / PWA。  
打开先输入密码，数据只保存在当前设备的浏览器里；可以记录心情和想法，离线可用，并随时导出 Markdown 到本地文件。

**在线使用**：https://augustshayne.github.io/rigong-checkin/ （密码 `daizhiying`）  
**GitHub 仓库**：https://github.com/AugustShayne/rigong-checkin

<p align="center">
  <img src="docs/screenshots/lock.png" width="200" alt="锁屏" />
  <img src="docs/screenshots/today-fold.png" width="200" alt="今日打卡" />
  <img src="docs/screenshots/checkin.png" width="200" alt="记录心情与想法" />
  <img src="docs/screenshots/records-fold.png" width="200" alt="历史记录" />
</p>

<p align="center">
  <sub>锁屏 · 今日 · 打卡 · 记录（示例数据，完整长图见 <a href="docs/screenshots/today.png">今日页</a> 与 <a href="docs/screenshots/export.png">导出页</a>）</sub>
</p>

## 功能

- **打卡项管理**：添加自定义打卡项（名称、Emoji、颜色），编辑、删除；空状态提供「早起 / 阅读 / 运动 / 喝水」快捷添加。
- **每日打卡**：点击圆形按钮进入打卡弹层；已打卡的项目可以再次打开修改。
- **心情与想法**：每次打卡可选择 6 种心情之一（也可不选），并写下最多 500 字想法；之后可在「记录」里补记、修改。
- **取消打卡与撤销**：编辑已有打卡记录时可取消这次打卡，取消后 6 秒内可在底部提示中撤销。
- **统计**：
  - 今日完成进度环；
  - 每个打卡项的当前连续天数；
  - 当前连续、最长连续、累计打卡次数；
  - GitHub 风格贡献热力图（近 18 周，颜色深浅按当天完成比例计算）。
- **历史记录**：按日期倒序展示全部打卡、心情和时间，支持按打卡项筛选；点击热力图日期可查看当天记录。
- **本地持久化**：每次操作立即写入 `localStorage`，刷新或重新打开后数据仍在。
- **密码入口**：打开或刷新页面先输入密码 `daizhiying`；密码用加盐 SHA-256 校验，代码中不保存明文密码。
- **导出 Markdown**：生成包含项目总览与每日打卡、心情、想法的 `.md` 文件。
  - iPhone：通过系统分享面板选择「存储到文件」；
  - 桌面端 / 不支持文件分享的浏览器：直接下载 `.md`。
- **PWA**：可「添加到主屏幕」，Service Worker 缓存应用外壳，首次加载后断网也能打开。
- **外观**：浅色 / 深色 / 跟随系统三档主题。
- **iPhone 体验**：安全区适配、底部标签栏、底部弹层、输入框字号避免自动缩放、触控目标尺寸优化。
- **零依赖**：无框架、无第三方运行时依赖、无后端、无统计脚本。

## 快速开始

需要 Node.js 18+（仅用于本地静态服务器，不需要 `npm install`）。

```bash
npm start
# 打开 http://localhost:4173
```

打开后输入密码 `daizhiying`。

也可以使用任意静态服务器部署这些文件：

```text
index.html
css/
js/
icons/
manifest.webmanifest
sw.js
robots.txt
```

## 在 iPhone 上使用

1. 用 iPhone Safari 打开 https://augustshayne.github.io/rigong-checkin/。
2. 点击「分享 → 添加到主屏幕」。
3. 从主屏幕打开「日拱」，输入密码 `daizhiying` 即可使用。

说明：

- Service Worker 与离线能力需要 HTTPS（`localhost` 例外）；上面的 GitHub Pages 地址已经启用 HTTPS。用 `npm start` 通过局域网 `http://<电脑IP>:4173` 访问只能临时调试，不会启用离线缓存。
- **iOS 上 Safari 标签页与主屏幕 Web App 可能拥有彼此独立的本地存储。** 建议一开始就确定一个入口并一直使用（推荐主屏幕 App）。如果已经在 Safari 里记录了数据、之后又切换入口，数据不会自动带过去；当前版本没有导入功能，所以请从一开始就在最终入口里使用。可以先导出 Markdown 留档，但它不能一键恢复回应用。

## 部署到 GitHub Pages

仓库已配置 [GitHub Actions 部署工作流](.github/workflows/deploy-pages.yml)，并已启用 Pages（Source：GitHub Actions）。每次推送到 `main` 时，工作流会：

1. 检出仓库；
2. 只把运行应用所需的静态文件放入 `_site`（`index.html`、`css/`、`js/`、`icons/`、`manifest.webmanifest`、`sw.js`、`robots.txt`）；
3. 上传并发布到 GitHub Pages。

`tests/`、`docs/`、`README.md`、`server.mjs` 不会进入 Pages 站点。

当前设置：

- 仓库：https://github.com/AugustShayne/rigong-checkin （公开）
- Pages 地址：https://augustshayne.github.io/rigong-checkin/
- Pages Source：Settings → Pages → Build and deployment → **GitHub Actions**

如果要在自己的 fork 或新仓库重新部署：

1. 把代码推送到 `main`；
2. 进入仓库 **Settings → Pages**，把 **Source** 选为 **GitHub Actions**；
3. 推送到 `main` 会自动触发 `Deploy to GitHub Pages`；也可以在 **Actions** 页面点 **Run workflow** 手动触发；
4. 等待工作流成功，页面地址会显示在部署步骤和仓库的 Pages 设置中。

## 导出 Markdown

入口：右上角下载图标、页面底部的「导出 Markdown」、或「设置 → 导出 Markdown」。

导出文件的结构：

```markdown
# 日拱 · 打卡记录

> 导出时间：2026-12-17 10:45
> 记录范围：2026-08-21 至 2026-12-17
> 项目数量：4 个 · 累计打卡：236 次

## 项目总览

| 项目 | 当前连续 | 最长连续 | 累计打卡 | 最近打卡 |
| --- | ---: | ---: | ---: | --- |
| 📚 阅读 | 13 天 | 17 天 | 111 次 | 2026-12-17 |

## 每日记录

### 2026-12-17 周四

- ✅ **📚 阅读** · 08:12
  - 心情：😄 开心
  - 想法：读完《深度工作》第二章，脑子很清醒。
```

- 文件名：`日拱打卡记录-YYYY-MM-DD.md`。
- iPhone 上建议点击「分享 / 存储到文件」，在系统面板中选择「存储到文件」；应用也保留了「下载 .md 文件」作为兜底。
- 用户输入中的 Markdown 特殊字符和 HTML 标签会被转义，避免导出内容被误解析。
- 导出文件用于阅读、归档和迁移到其它工具；当前版本不提供导入恢复。

## 数据与隐私边界

- **数据位置**：单个状态对象保存在当前浏览器该站点的 `localStorage` 中（键名 `rigong.state.v1`）；主题偏好保存在 `rigong.theme.v1`。
- **应用不上传数据**：没有后端接口、账号系统或第三方请求；打卡、心情、想法全部留在设备端。网络只用于加载静态页面资源，托管服务器看不到你的打卡内容。
- **密码是入口锁，不是数据加密**：校验在浏览器内完成，懂技术的人可以通过开发者工具绕过界面或直接读取 `localStorage`。它适合防止随手打开查看，不适合存放高敏感机密。
- **数据丢失风险**：清除 Safari 网站数据、使用无痕浏览、更换域名 / 浏览器 / 设备，都可能导致数据不可见。请定期导出 Markdown 留档；当前版本只支持导出、不支持从 Markdown 导入恢复，清除数据后无法一键还原。
- **密码行为**：页面每次重新加载（打开、刷新、从浏览器前进后退缓存恢复）都需要重新输入密码；PWA 从后台切回同一页面时保持解锁，可在「设置」中点击「立即锁定」。
- **更换密码**：修改 [js/core.js](js/core.js) 中的 `PASSWORD_HASH`，值为 `SHA-256("rigong-local-v1:" + 新密码)`；同时更新浏览器测试 [tests/e2e.html](tests/e2e.html) 中使用的测试密码。

## 设计与参考项目

界面视觉采用 GitHub 的 Primer 设计语言：中性画布、细边框卡片、绿色主操作、等宽小标签、圆角矩形，以及 GitHub 贡献热力图。产品功能上主要参考了 GitHub 上成熟的开源习惯追踪项目：

- [iSoron/uhabits](https://github.com/iSoron/uhabits)（Loop Habit Tracker）：用连续天数、历史记录和统计图帮助用户建立长期习惯；本项目借鉴其「以习惯为单位 + 强调连续性」的产品思路。
- [FriesI23/mhabit](https://github.com/FriesI23/mhabit)：本地优先、隐私友好、支持数据备份的开源习惯追踪器；本项目借鉴其本地优先、可导出的产品方向。
- [GitHub Primer](https://primer.style/) 与 GitHub 贡献图：借鉴其配色、间距、层级、按钮和热力图表达。

以上项目仅作为产品与设计参考，本项目为独立实现，没有复制它们的代码。

## 验证情况

已完成的验证：

- `npm test`：26 项单元测试通过，覆盖加盐 SHA-256 / 密码校验、日期与本地时区、状态规范化、打卡项增删改、打卡记录、连续天数、热力图、Markdown 导出与转义。
- 浏览器端到端测试（Edge，真实页面交互）：20 组流程通过，覆盖错误密码、正确密码、快捷添加、自定义打卡项、重名校验、编辑 / 删除打卡项、记录心情和想法、刷新后要求密码且数据保留、记录筛选、编辑记录、撤销取消打卡、主题切换、立即锁定、Markdown 文件导出内容与文件名、清空数据。
- 移动视口验证：以 390 × 844 视口检查，无横向溢出。
- 离线验证：Service Worker 激活并缓存应用外壳；断网重载后锁屏可正常显示。
- GitHub Pages 在线验证：Actions 工作流部署成功；在线页面在 390 × 844 视口无横向溢出，Service Worker 作用域为 `/rigong-checkin/`，缓存了全部应用外壳文件，断网重载后仍能显示锁屏并正常解锁。

应用已部署到 https://augustshayne.github.io/rigong-checkin/。尚未在实体 iPhone / iOS Safari 真机上逐项手测，建议在真机上走一遍「添加到主屏幕 → 打卡 → 导出到文件 → 离线打开」流程。

开发测试入口（会清空当前站点的 `localStorage`，请勿在存放真实数据的浏览器环境里运行）：

- `http://localhost:4173/tests/e2e.html`：浏览器端到端流程，结果中应出现 `ALL E2E TESTS PASSED`。
- `http://localhost:4173/tests/preview.html?view=records&h=844&theme=dark`：带示例数据的界面预览 / 截图辅助页。

## 项目结构

```text
.
├─ index.html                  页面骨架与内联 SVG 图标
├─ css/styles.css              Primer 风格样式、响应式与安全区适配
├─ js/core.js                  纯函数：密码哈希、日期、状态、统计、热力图、Markdown
├─ js/app.js                   界面渲染、弹层、事件与导出交互
├─ icons/                      PWA 图标与 favicon
├─ manifest.webmanifest        PWA 清单
├─ sw.js                       离线缓存 Service Worker
├─ robots.txt                  禁止搜索引擎抓取（配合页面 noindex）
├─ server.mjs                  零依赖本地静态服务器
├─ .github/workflows/          GitHub Actions 自动部署到 GitHub Pages
├─ tests/
│  ├─ core.test.mjs            核心逻辑单元测试
│  ├─ e2e.html                 浏览器端到端测试
│  └─ preview.html             示例数据预览页（用于截图）
├─ docs/screenshots/           界面截图
├─ package.json
└─ README.md
```
