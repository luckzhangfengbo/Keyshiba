# KeyShiba

> 一只守在桌面前敲键盘的桌面宠物。

KeyShiba 是开源的桌面宠物：透明置顶窗口，实时响应键盘与鼠标输入，提供
2D 矢量绘制与 3D 渲染两套表现，支持 OBS 免抠像直播源与 AI 编程伴侣（MCP）。

## 特性

- **实时输入响应**：按哪个键爪子落在哪，鼠标移动、点击均有对应动作
- **参数化皮肤**：毛色、花纹、脸型、耳形、瞳形由配置驱动，不需要额外美术资源
- **活的动画**：呼吸、眨眼、摆动、捂眼、蜷睡与互动均由程序形变生成
- **宠物挂饰**：针织小围巾，颜色随皮肤主题色变化
- **AI 编程伴侣**：MCP server，实时展示 Agent 任务状态
- **OBS 透明源**：免抠像直播
- **跨平台**：Windows / macOS / Linux / Android

## 快速开始

```bash
npm install
npm run dev              # 仅前端
npm run tauri:dev        # 桌面应用（开发模式）
npm run build            # 前端构建
```

## 项目结构

| 目录 | 内容 |
|---|---|
| `src/` | 前端与 2D/3D 渲染引擎 |
| `src-tauri/` | Rust / Tauri 桌面壳与原生输入 |
| `android/` | Android 端 |
| `locales/` | 多语言文案 |
| `scripts/` | 构建与打包脚本 |

## 许可

本项目采用 [MIT](LICENSE)。第三方代码的版权与许可信息见 [NOTICE.md](NOTICE.md)。
