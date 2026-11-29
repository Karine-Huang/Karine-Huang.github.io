# Kaiyi Huang · 黄开艺

个人学术主页，基于 Next.js、React 和 PRISM，支持中英文切换、论文视频预览、Google Scholar 引用数及 GitHub stars。

首页展示代表作，`All Publications ↗` 直接打开 Google Scholar 的完整论文列表；网站不再生成独立的 Publications 页面。

默认使用英文和浅色主题；访客仍可手动切换语言及主题，并记住之后的选择。

## 本地预览

需要 Node.js 22、npm；指标更新和静态预览使用 Python 3。

```sh
npm ci
npm run dev
```

打开 http://localhost:3000。

```sh
npm run lint
npm run typecheck
npm run build
npm start
```

构建结果输出到 `out/`，`npm start` 在 http://localhost:3000 预览该目录。

## 内容维护

| 内容 | 文件 |
| --- | --- |
| 个人信息、社交账号、头像、导航 | `content/config.toml` |
| About、News、奖项、教学和服务 | `content/` |
| 中文内容 | `content_zh/`，未覆盖的配置继承英文版本 |
| 论文及首页展示顺序 | `content/publications.bib` 的 `selected` / `selectedorder` |
| 论文演示素材 | `public/papers/` |
| 当前头像 | `public/bio-illustration-v6.png` |
| 指标来源配置 | `content/publication-metrics.json` |
| 独立实时数据源 | `codex/metrics` 分支的 `publication-metrics.json` |

主页打开时直接查询 GitHub API 获取 stars，停留期间每 5 分钟重新查询。
Google Scholar 引用数由独立工作流每小时尝试同步，网页读取最新数据，无需重新部署网站。
页面不再使用源码内的固定计数。GitHub API 限额时使用两小时内自动核实的 stars 作为备用。
指标是纯文字，不带跳转链接或更新时间。没有可用的新数据时不显示旧数字；超过 24 小时未成功更新的引用数不会继续显示。

本地检查数据同步：

```sh
python3 scripts/update_publication_metrics.py
```

生成 `.metrics/publication-metrics.json`（不提交到源码仓库）。详细说明见 [research-metrics.md](docs/research-metrics.md)。

## Git 与部署

这是一个独立本地仓库，没有继承上游仓库历史。根据提供的账号，本地 `origin` 预设为：

```text
https://github.com/Karine-Huang/Karine-Huang.github.io.git
```

仓库名采用 [GitHub Pages 个人主页的标准命名](https://docs.github.com/en/pages/quickstart)，网站地址为 **https://karine-huang.github.io/**。

后续更新可提交到 `main` 并推送，GitHub Actions 会自动构建和发布：

```sh
git remote -v
git push -u origin main
```

如果使用其他仓库地址，可先运行 `git remote set-url origin <你的仓库URL>`。

当前网站使用域名根路径；如部署到 `username.github.io/repository/` 子路径，需要先调整资源路径和 Next.js 的 `basePath`。

GitHub Pages 工作流在推送到 `main` 时自动触发，同时保留手动触发。Pages 的发布来源应为 GitHub Actions。
独立的 `metrics.yml` 每小时第 17 分钟尝试更新引用数，并发布到只有公开指标 JSON 的 `codex/metrics` 分支，不重建网站、不修改 `main`。GitHub 的定时任务可能延迟；长期无活动的公开仓库可能被暂停定时运行。

## 来源

基于 [PRISM](https://github.com/xyjoey/PRISM) 修改，保留其 [MIT 许可证](LICENSE) 和页面署名。仓库包含当前页面所需的源码和素材；不包含 CV、头像试稿、依赖目录、本地工具环境或构建产物。
