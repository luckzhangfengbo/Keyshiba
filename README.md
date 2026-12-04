# KeyShiba 码字柴

> 一只趴在你键盘上陪你码字的桌面柴犬。

KeyShiba（中文名「码字柴」）是一个开源桌面宠物：透明置顶窗口，
实时响应你的键盘与鼠标输入——按哪个键，爪子就落在哪个键上。
提供 2D 矢量手绘与 3D 体积光影两套渲染，内置多只可换班登场的角色，
支持 OBS 免抠像直播源与 AI 编程伴侣（MCP）。

## 特性

- **实时键鼠响应**：按键即动作，鼠标移动、点击、拖拽都有对应反馈
- **双渲染引擎**：2D 矢量手绘（极简省电）与 3D 真立体（Three.js 体积光影）随时切换
- **角色换班**：多只猫狗伙伴轮流上岗，换班自带动画与叫声
- **参数化皮肤**：毛色、花纹、脸型、耳形、瞳形全部由配置驱动，无需额外美术资源
- **专属绣字与围巾**：给伙伴起名字、换围巾配色，常驻桌面的仪式感
- **AI 编程伴侣**：内置 MCP server，实时展示 Agent 任务状态
- **OBS 透明源**：免抠像直接作为直播浏览器源
- **防反作弊保护**：进游戏一键暂停监听并隐藏
- **多语言**：简/繁中文、英语、日语、韩语、德语、西班牙语、葡萄牙语、俄语
- **跨平台**：Windows / macOS / Linux（含麒麟 Deb 包）/ Android

## 快速开始

```bash
npm install
npm run dev              # 仅前端（浏览器预览）
npm run tauri:dev        # 桌面应用（开发模式）
npm run build            # 前端构建
npm run tauri:build      # 桌面应用打包
```

平台专用打包：Windows 用 `build.bat`，macOS / Linux 用 `build.sh`，
麒麟（Kylin）Deb 包见 `scripts/build-kylin-v10-deb.sh`。

## 项目结构

| 目录 | 内容 |
|---|---|
| `src/` | 前端与 2D/3D 渲染引擎 |
| `src-tauri/` | Rust / Tauri 桌面壳与原生键鼠捕获 |
| `src-kylin/` | 麒麟 Linux 适配 |
| `android/` | Android 端 |
| `locales/` | 多语言文案 |
| `scripts/` | 构建、图标与测试脚本 |

## 作者与许可

作者：**橙虚得猿**

本项目基于 [MIT](LICENSE) 许可开源，包含源自 KuroCat（MIT）的代码，
第三方版权与许可信息见 [NOTICE.md](NOTICE.md)。
