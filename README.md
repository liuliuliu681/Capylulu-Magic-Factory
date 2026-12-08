# 水豚噜噜 · 快乐魔法工坊

[English](README.en.md) · [技术与测试报告](docs/TEST_REPORT.md) · [素材版权](ASSET_LICENSE.md) · [求职项目说明](PROJECT_RESUME.md)

**一座可以游玩的 3D 橘子工坊。** 投入快乐币，沿着造卡机的机械机关见证蓄能、绽放与出卡，再用鼠标或触屏转动有厚度、视差和动态箔光的收藏卡。项目为非官方、非商业同人二创与个人技术展示。

![白昼工坊实机画面](docs/showcase/cover.png)

| 单抽与全息鉴赏 | 三连与粒子演出 | 收藏册 |
| --- | --- | --- |
| [单抽、翻面与动态箔光 GIF](docs/showcase/single-draw.gif) | [三卡逐张揭晓与飞入卡册 GIF](docs/showcase/triple-draw.gif) | [切换章节 GIF](docs/showcase/collection-album.gif) |
| [UR 闪卡截图](docs/showcase/holo-card.png) | [R / XR / UR 三连截图](docs/showcase/triple-reveal.png) | [双页收藏册截图](docs/showcase/collection.png) |

实录来自生产构建，单抽、三连的稀有度通过自动化输入固定，以便复现画面。另有[星夜](docs/showcase/workshop-night.png)、[雪景](docs/showcase/workshop-snow.png)和[窄屏](docs/showcase/mobile-card.png)截图。

## 功能

- 自由环绕、预设机位与抽卡运镜。投币触发螺旋轨道、机械机关、分阶段魔法蓄能和橘子宝盒开盖。
- 单抽与独立三连。三张卡可逐张翻面、聚焦和返回排列视图，收纳使用实际收藏按钮的屏幕坐标。
- 56 张原生 WebGL 多层闪卡。收藏册按稀有度分 3 章、14 页，支持筛选、重新鉴赏、JSON 导入导出和待领卡恢复。
- 白昼与星夜、晴天与下雪、Web Audio 环境声，以及画质、减弱动效和减弱闪光选项。

## 快速开始

需要 Node.js 22 或更新版本，以及支持 WebGL 2 的浏览器。仓库包含运行所需图层、模型和音频。请用 HTTP 服务进入页面。

```bash
npm ci
npm run dev
```

开发入口为 `http://127.0.0.1:5173/`，特效实验台为 `/vfx-lab.html`。构建及本地预览：

```bash
npm run build
npm run preview:dist
```

面向部署的白名单构建使用 `npm run build -- --release`，产物在 `.tmp/portable-build/site/`。Windows 中文用户目录环境也经同一构建脚本使用项目内临时目录。存档按浏览器站点地址隔离，换端口或站点可通过 JSON 导入之前的进度。部署和复验命令见[部署指南](docs/DEPLOYMENT.md)。

## 架构

```mermaid
flowchart LR
    Input["桌面与触屏输入"] --> App["MagicFactoryApp"]
    App --> Flow["造卡状态机"]
    Flow --> Scene["Three.js 场景、相机、VFX"]
    Flow --> Reveal["CardRevealOverlay"]
    App --> Store["GachaService / StorageService"]
    Store --> Save["待领记录、LocalStorage、Web Locks"]
    Catalog["5 份分层目录与纹理"] --> Normalizer["Worker 标准化与四卡 LRU"]
    Normalizer --> GL["共享原生 WebGL 卡牌画布"]
    Reveal --> GL
    Store --> Album["静态 WebP 收藏册"]
    Album --> Reveal
    Reveal -. "弹层暂停背景循环" .-> Scene
```

**技术栈**：TypeScript、Vite、Three.js、three.quarks、GSAP、原生 WebGL / GLSL、Web Audio、Playwright。

| 工程问题 | 实现 |
| --- | --- |
| 3D 到卡牌弹层的连续演出 | 状态机推进投币、滚动、蓄能和绽放。主应用协调相机和粒子，弹层在卡牌纹理就绪后显示。后台暂停按原因计数，避免多个叠层交错开关时恢复过早。 |
| 多张异形卡共享渲染 | 标准化阶段裁切、对齐背景、主体、边框与箔光，UR 还可使用自发光与前景。GLSL 用视角驱动视差、光带和闪粉，对脸部降低遮盖。单卡与三卡都复用同一个鉴赏画布。 |
| 懒加载与 GPU 开销 | 并发请求合并、Worker / OffscreenCanvas 标准化与主线程回退、四卡 LRU、失效释放、画质分档与粒子预算。收藏册用 WebP 图片，工坊页保留两个挂载画布。 |
| 刷新和跨标签页恢复 | 抽取后先持久化待领奖励，收纳按槽位记账。使用 Web Locks 的浏览器会串行执行存档更新，导入进行结构校验。相同奖励可继续领取，刷新后无需再次抽取。 |
| 资源和发布路径 | 首屏等待场景装配、卡牌目录、共享卡背和首帧，图层按抽取结果加载。发布构建将资源指纹化，限定产物，保留相对路径用于仓库子路径部署。 |

抽卡配置使用 R 60%（32 张，每张 1.875%）、XR 28%（16 张，每张 1.75%）、UR 12%（8 张，每张 1.5%）。三连每张独立取样，允许重复。验证见[测试报告](docs/TEST_REPORT.md)。

```text
src/core/            应用调度、状态机、画质
src/scene/           场景、光照、相机、昼夜与天气
src/machine/         机关与造卡机
src/cards/           目录、图层规范化、GLSL 与 GPU 资源
src/vfx/             粒子、运镜演出和稀有度特效
src/collection/      概率映射、奖励与存档
src/ui/              HUD、鉴赏、收藏册与设置
public/              图层、模型、音频与调参工作台
scripts/             安全构建与预览
tests/               浏览器与像素回归
docs/                授权、测试、部署和实录
```

原创程序源码采用 [MIT License](LICENSE)。角色、品牌、插画、模型、音频及展示媒体适用独立的[素材版权声明](ASSET_LICENSE.md)。版权或署名反馈可通过[仓库 Issues](https://github.com/liuliuliu681/Capylulu-Magic-Factory/issues)联系维护者。
