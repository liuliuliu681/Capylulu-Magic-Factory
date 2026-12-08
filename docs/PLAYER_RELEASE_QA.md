# v5.6.0 玩家发布验收

## Windows 免安装试玩包

检查了原 V5.6 ZIP。旧包早于公开源码中的轻雪更新，所以沿用原启动器与打包脚本，从公开源码的生产构建重新打包。新 ZIP 通过 CRC 检查，解出的 328 个站点文件与 GitHub Pages 的游戏生产产物逐文件 SHA-256 一致。原包仍保留。

在 Windows 上解压到含中文和空格的全新目录，从真实的 .NET 启动器开始运行，资源自检与固定端口服务通过。以 `--no-browser` 启动自动化验收，再由独立 Edge 打开启动器提供的入口。启动服务无需 Node.js，浏览器验证从本机 EXE 提供的站点入口执行。启动器未签名。Windows 10 未在本轮单独复验。

在未登录状态通过 Release 直链分段下载完整 257,418,445 字节，合并后 SHA-256 与本地验收包及 GitHub 返回的 digest 完全一致。

浏览器完成 30 轮发布包回归（12 单抽、18 三连），覆盖 56 张卡和 14 页卡册、两个挂载 canvas、重开卡片、旧档兼容、JSON 导入导出及跨标签页继续收纳。

[下载与 SHA-256](https://github.com/liuliuliu681/Capylulu-Magic-Factory/releases/tag/v5.6.0) · [包校验记录](test-evidence/v5.6.0-publication/windows-package.json) · [浏览器回归记录](test-evidence/v5.6.0-publication/windows-workshop.json)

## GitHub Pages

实际 HTTPS 站点使用 `gh-pages` 分支，游戏与 Windows ZIP 同源于公开版的白名单生产构建。Edge 158.0.4370.61 / ANGLE D3D11 / RTX 5070 Laptop GPU 验证了初始资源、全息 WebGL、单抽与三连、收藏、晴雪、刷新恢复及雪声设置。390×844、DPR 2 的 Edge 触屏模拟完成单抽、翻面和入册。两次流转均无页面异常；手机实机、Safari 仍未覆盖。

单独测试在线音频与存档，确认四个 MP3 文件成功响应、Web Audio context 为 running、产生非零音频采样且静音降至检查阈值以下。浏览器下载导出的 JSON，刷新后继续识别已拥有卡，并通过 UI 成功导入。

[在线试玩](https://liuliuliu681.github.io/Capylulu-Magic-Factory/) · [Pages 部署记录](https://github.com/liuliuliu681/Capylulu-Magic-Factory/actions/runs/48088696006) · [桌面](test-evidence/v5.6.0-publication/preview-desktop.json) · [触屏模拟](test-evidence/v5.6.0-publication/preview-mobile.json) · [音频与存档](test-evidence/v5.6.0-publication/audio-save.json)

## README 与宣传媒体

双语首页嵌入实机封面、三个稀有度代表卡、五段动图、昼夜/雪景、窄屏截图与视频封面。原三段 GIF 合计约 34.62 MB，现五段合计约 10.16 MB。首页封面采用 146 KB WebP。用未登录 Edge 打开仓库首页及英文 README，确认两页各 27 项渲染图片均可解码、三个首屏入口均指向对外地址。技术架构、运行说明、性能口径和 MIT/独立素材版权仍可从文档访问。

宣传片从与线上相同的生产构建录屏，47.77 秒、1280×800、30 FPS，剪辑包括工坊环绕、夜雪、单抽完整演出、三连、高稀有度全息翻面、卡片飞入与卡册。使用原游戏星夜配乐，选卡结果固定以便复现。视频无额外绘制游戏画面。在线播放器可加载、解码、跳转至尾段并播放至结束。

[实录播放器](https://liuliuliu681.github.io/Capylulu-Magic-Factory/trailer.html) · [播放器验证记录](test-evidence/v5.6.0-publication/trailer.json) · [原技术验收报告](TEST_REPORT.md)
