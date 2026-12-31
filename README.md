# 职达 · 独立部署版（脱离 WorkBuddy 的源码副本）

这是「职达求职工作台」从 WorkBuddy 工作区导出的**独立源码包**：纯静态前端，无构建步骤、无后端依赖、无平台绑定。可直接推送到 GitHub，通过 GitHub Pages / Cloudflare Pages / EdgeOne Makers 等任意静态托管发布，其他同事打开网址即可使用。

已做的脱钩处理：

- 移除 `index.html` 中的 WorkBuddy 访问统计脚本（`@tencent-ai/workbuddy-analytics`）；
- `site.webmanifest` 的 `start_url` 去掉原分享码 `?sharecode=...`；
- 不包含 `.wbapp_*.genie`、`.workbuddy/applications.yaml` 等发布绑定文件；
- 不包含 `engine/data/`（登录态、投递账本、浏览器 profile）。

## 目录结构

```
.
├─ index.html                 单页应用入口（概览 / 写简历 / 打招呼 / 去投递 / 说明）
├─ site.webmanifest           PWA 清单
├─ favicon* / icon-* / apple-touch-icon.png
├─ assets/
│  ├─ css/app.css
│  └─ js/
│     ├─ app.js               主逻辑：导航、5 步编辑器、模板、投递配置、离线演练
│     ├─ data.js              示例数据、17 城、销售/传统岗位预设、10 款模板元数据
│     ├─ resume.js            10 款简历模板渲染、完整度、纯文本导出
│     ├─ exporter.js          PDF（html2canvas + jsPDF）/ Word（docx）导出
│     ├─ greeting.js          JD 匹配、招呼语生成、本地兜底
│     ├─ userscript.js        油猴辅助脚本编译
│     └─ vendor/              docx / html2canvas / jspdf 本地副本（无外链 CDN）
├─ engine/                    本地投递引擎（Python，可选）
│  ├─ server.py               静态服务 + /api/*，只监听 127.0.0.1:8765
│  ├─ boss_engine.py          Playwright 投递 / 离线演练
│  ├─ mock_site.py            离线演练模拟站
│  └─ requirements.txt
├─ start.bat / start.sh       本地引擎启动脚本
├─ .github/workflows/deploy-pages.yml   GitHub Pages 自动部署
├─ _headers                   Cloudflare Pages / Netlify 缓存与安全响应头
├─ docs/方案调研报告.md
└─ 部署与协作指南.md           推送、授权同事、托管平台选择、常见问题
```

## 本地预览

**只看静态页面（无需 Python 依赖）：**

```bash
python -m http.server 8000
# 打开 http://127.0.0.1:8000/
```

**完整功能（含本地投递引擎 / 离线演练）：**

```bash
python -m pip install -r engine/requirements.txt
python engine/server.py          # Windows 也可双击 start.bat
# 打开 http://127.0.0.1:8765/
```

`engine/server.py` 会自动把仓库根目录当作站点根目录，因此不需要任何构建或复制。

## 发布上线

- **GitHub Pages**：推送到 GitHub 后，在仓库 `Settings → Pages → Source` 选 `GitHub Actions`，`deploy-pages.yml` 会自动发布；地址形如 `https://<用户名>.github.io/<仓库名>/`。
- **EdgeOne Makers（原 EdgeOne Pages）**：导入 GitHub 仓库，构建命令留空、输出目录 `/`，国内访问更快。
- **Cloudflare Pages**：Connect to Git，Framework preset 选 `None`，Build command 留空，输出目录 `/`。

逐步骤说明、同事授权方式与平台对比见 [`部署与协作指南.md`](部署与协作指南.md)。

## 能力边界（重要）

| 能力 | 托管在 HTTPS 网站上的同事 | 本机运行 `engine/server.py` |
|---|---|---|
| 写简历、10 款模板预览、PDF / Word 导出 | ✅ | ✅ |
| 打招呼、JD 匹配、AI 摘要（自带 API Key） | ✅ | ✅ |
| 浏览器内离线演练 | ✅ | ✅ |
| 下载油猴辅助脚本 | ✅ | ✅ |
| 真实自动投递（Playwright 驱动本机浏览器） | ❌ | ✅ |

HTTPS 页面无法请求 `http://127.0.0.1:8765`（浏览器混合内容限制），且本地引擎的 CORS 白名单只允许 `http://127.0.0.1:8765` 与 `http://localhost:8765` 两个来源。因此真实投递需要在同事自己的电脑上运行本地引擎，并从 `http://127.0.0.1:8765/` 打开页面。

用户数据保存在各自浏览器的 `localStorage`，AI Key 存在 `sessionStorage`，不会上传到服务器；不同同事之间的简历与配置互不相通。

## 说明

本包未附带开源许可证文件。若计划公开仓库，请自行选择许可证（如 MIT）并添加 `LICENSE`；若为内部使用，保持私有仓库即可（注意 GitHub Pages 免费版要求公开仓库，私有仓库 + Pages 需付费计划，或改用 Cloudflare Pages / EdgeOne Makers 连接私有仓库）。
