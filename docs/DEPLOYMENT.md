# 静态部署

## 当前在线站点

[在线试玩](https://liuliuliu681.github.io/Capylulu-Magic-Factory/) 的 Pages 发布源为 `gh-pages` 分支根目录。该分支只包含生产构建、`.nojekyll` 和宣传视频页。来源提交及部署验收见 [发布验收](PLAYER_RELEASE_QA.md)。

更新线上游戏时，从明确的源码提交执行 `npm ci` 和 `npm run build -- --release`，在独立的 `gh-pages` 检出更新生产产物，保留 `.nojekyll` 和宣传视频页。先核验产物再推送，等待 Pages 构建成功后进行浏览器复验。

## 本地生产预览

```bash
npm ci
npm run build -- --release
npm run preview -- --outDir .tmp/portable-build/site
```

构建验证清单覆盖发行资源、打包文件和各依赖许可。站点使用相对 base，无需将仓库名写入程序。支持 WebGL 2，HTTPS 可用 Web Locks，必须按目录 URL 访问入口并保留结尾斜杠。

## GitHub Pages

1. 在仓库 Settings → Pages 将部署源设置为 GitHub Actions。
2. 将 [Pages 工作流模板](pages.yml.example) 复制到 `.github/workflows/pages.yml`。模板可从 Actions 手动启动。用 Ubuntu runner 与 Node.js 24 执行 `npm ci`、`npm run build -- --release`。
3. 使用 Pages 自定义流程上传 `.tmp/portable-build/site` 并部署，部署 job 使用 `pages: write` 与 `id-token: write` 权限。仓库源码和普通 `dist/` 留在相应目录。
4. 用 Actions 返回的 URL 复验入口、全尺寸图层、卡册、同源存档和资源请求。打开站点前保留资源许可文件。部署步骤参见 [GitHub Pages 自定义工作流](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)。

## Vercel

导入仓库，安装命令使用 `npm ci`，构建命令使用 `npm run build -- --release`，输出目录设置为 `.tmp/portable-build/site`。Node.js 使用 24。项目没有服务器 API 或构建密钥。保留带内容哈希的资产路径与短缓存 HTML。参见 [Vite 静态部署说明](https://vite.dev/guide/static-deploy)。

## 浏览器回归

- 普通构建服务启动后用 `CAPYLULU_TEST_URL` 指向其地址，执行 `node tests/verify_v56_cards.mjs`。该脚本含原工作台像素对照，GPU 断言与本次 RTX 5070 Laptop / Direct3D11 测试环境绑定。
- 生产站点服务启动后将 `CAPYLULU_TEST_URL` 指向生产入口。执行 `npm run test:release-preview`，加 `-- --mobile-only` 启用 Edge 触屏模拟。测试使用本机 Microsoft Edge。
- `node tests/verify_v56_workshop.mjs` 执行完整稀有度、待领、收藏册和存档测试，包含同样的 D3D11 环境断言。产物写入被忽略的本地测试目录。
