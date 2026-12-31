<div align="center">
  <img src="src-tauri/icons/128x128.png" alt="KeyShiba 码字柴 · 奶黄团子柴头像" width="96" height="96" />

  <h1>KeyShiba 码字柴 — 开源 2D / 3D 桌面打字伙伴 · AI 编程伴侣 &amp; 角色鼠标指针皮肤</h1>

  <a href="#workshop"><img src="docs/screenshots/workshop-hero.png" alt="宠物工坊：实时捏猫、佩戴饰品、社区预设与键鼠广场" width="820" /></a>
  <p><sub>上图：浏览器打开 <a href="https://luckzhangfengbo.github.io/Keyshiba/workshop/">宠物工坊</a> 即可捏猫、试戴社区饰品、一键换上广场作品；改完导出 <code>.kspet</code> 拖到桌面宠物身上即生效</sub></p>

  <p>
    <strong>免费开源的透明置顶桌面宠物 · 按哪个键爪子就落在哪个键上 · 🧪 宠物工坊在线捏猫 + 121 预设 / 116 饰品 · 🖱️ 桌面光标一键换上角色 Windows 系统指针 · 实时显示 AI Agent 任务进度 · 输密码自动捂眼 · OBS 免抠像直播源</strong><br />
    <sub>轻量 Rust + Tauri v2 打造 · 2D 矢量手绘 / 3D 体积光影双引擎 · 65 / 98 / 108 / MacBook 四套真实键位 · 19 套 128 px 高清动态角色指针 · 浏览器捏完拖张 .kspet 就上桌 · 右键即复制 MCP 配置 · 键盘敲满 500 下出海钓鱼</sub>
  </p>

  <p>
    <strong>界面内置 9 种语言</strong>：简体中文 · 繁體中文 · English · 日本語 · 한국어 · Español · Português (BR) · Русский · Deutsch
  </p>

  <p><sub>🐕 应用图标、托盘图标与安装包图标统一采用「奶黄团子柴」头像：珊瑚橘围巾 + 薄荷绿键帽，16px 也能一眼认出</sub></p>

  <p>
    <a href="https://gitee.com/zhang_fengbo/keyshiba"><img src="https://img.shields.io/badge/Gitee-zhang_fengbo%2Fkeyshiba-C71D23?style=flat-square" alt="Gitee 仓库" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-22c55e?style=flat-square" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/version-1.0.11-orange?style=flat-square" alt="Version 1.0.11" />
    <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square" alt="Tauri v2" />
    <img src="https://img.shields.io/badge/Platform-Win%20%7C%20Mac-818cf8?style=flat-square" alt="Cross Platform" />
    <img src="https://img.shields.io/badge/i18n-9%20languages-a78bfa?style=flat-square" alt="9 languages" />
  </p>

  <p>
    <a href="#workshop"><strong>🧪 宠物工坊</strong></a> &nbsp;·&nbsp;
    <a href="#overview"><strong>🎬 一眼看懂</strong></a> &nbsp;·&nbsp;
    <a href="#fishing"><strong>⛵ 帆船钓鱼</strong></a> &nbsp;·&nbsp;
    <a href="#mcp"><strong>✦ AI 伴侣 / MCP</strong></a> &nbsp;·&nbsp;
    <a href="#features"><strong>✨ 核心特性</strong></a> &nbsp;·&nbsp;
    <a href="#skins"><strong>🎨 皮肤套装</strong></a> &nbsp;·&nbsp;
    <a href="#cursor"><strong>🖱️ 桌面光标</strong></a> &nbsp;·&nbsp;
    <a href="#install"><strong>📥 安装</strong></a> &nbsp;·&nbsp;
    <a href="#obs"><strong>🎥 OBS 源</strong></a> &nbsp;·&nbsp;
    <a href="#dev"><strong>🛠️ 开发者</strong></a> &nbsp;·&nbsp;
    <a href="#community"><strong>💬 交流群</strong></a> &nbsp;·&nbsp;
    <a href="#support"><strong>☕ 支持作者</strong></a> &nbsp;·&nbsp;
    <a href="#license"><strong>📄 许可</strong></a>
  </p>
</div>

> 🚨 **请只以本仓库与 [Gitee Releases](https://gitee.com/zhang_fengbo/keyshiba/releases) 作为获取渠道**。第三方打包的二进制不可信，安全公告与漏洞上报方式见 [`SECURITY.md`](.github/SECURITY.md)。
>
> 💡 **零门槛试玩**：`npm run dev` 直接在浏览器里敲键盘看 2D 版，`npm run tauri:dev` 看桌面 3D 版，不需要下载任何预编译包。

---

<a id="overview"></a>

## 🎬 一眼看懂

桌面上发生什么，取决于你正在做什么：

| 你做的事 | KeyShiba 的反应 |
| --- | --- |
| 敲下任意按键 | 爪子落到对应键位，按键气泡 + 音效，左右手独立响应；攒满 **500 次**自动多一根鱼竿 |
| 移动 / 点击 / 拖拽鼠标 | 视线跟随、爪子扑点、被拎起来会扑腾，松手落回键盘 |
| 插上手柄 / 用 MacBook 触控板 | 自动切到手柄模式或触控板布局，尾巴也会跟着拍键 |
| 在 2D / 3D 之间切换 | 矢量手绘 ↔ Three.js 体积光影、毛发着色与立体键盘模型 |
| 在密码框里输入 | 自动双手捂眼，并暂停按键计数与记录 |
| 进全屏游戏 / 打开重型 CAD | 自动识别前台应用；一键「暂停监听并隐藏」卸载底层钩子，护航强反作弊网游 |
| 让 AI 写代码 | 头顶气泡实时显示 `💻 写代码` · `🧠 思考` · `⏳ 等你确认` · `✅ 完工` · `❌ 报错` |
| 打开菜单换装 | 十一位伙伴换班 + 圣诞套装一键穿戴/一键脱下，键盘、鼠标、桌垫、挂饰、围巾、名牌全套可换 |
| 打开菜单「光标」页 | 选一套角色指针点「应用」，直接替换 Windows 系统鼠标指针；点「还原系统指针」即可恢复原样 |
| 打开 OBS | 添加浏览器源即享原生 Alpha 透明通道，免绿幕抠像 |

> 想立刻验证上面的每一种行为，跑一遍 [开发者指南](#dev) 里的两条 dev 命令即可。

---

<a id="fishing"></a>

## ⛵ 桌面帆船钓鱼 & 鲜鱼猫条

打字本身就是玩法，不需要额外打开一个游戏窗口：

- **打字攒竿出海**：菜单开启「按键攒次数」后，每敲满 **500 次键盘**自动 +1 次抛竿，2D / 3D 两套帆船表现通用，含水花与收线音效。
- **自动挂机 & 手动控竿双模式**：上班时挂机自动甩竿收鱼，想亲手过瘾可点击 / 空格介入拉竿。
- **现钓现喂猫条**：钓获直接变成 **金枪鱼 · 鸡肉 · 三文鱼 · 鲣鱼 · 鲜龙虾** 五种口味猫条，喂下去抱爪狂炫。
- **皇冠幸运加持**：触发皇冠彩蛋一次额外 **+20 次**抛竿。
- **隐私优先**：密码框输入期间自动暂停计数，密码永远不参与任何玩法统计。

---

<a id="mcp"></a>

## ✦ AI 编程伴侣 & 一键定制你家毛孩子

### 📡 连接 Agent，桌面实时显示任务进度

- **多会话状态气泡**：`working` / `thinking` / `waiting` / `done` / `error` 状态由原生 Hooks 直推桌面，切出 IDE 也不会漏掉「等你批准」和「完工」提醒。
- **零手动配置接入**：右键菜单 → **复制 MCP 配置** / **复制 Hooks 配置**，粘贴给 `Claude Code` · `Cursor` · `Codex` · `WorkBuddy` · `Windsurf` · `Trae` · `Gemini CLI` · `DeepSeek` · `Qwen` · `豆包工作版` · `Antigravity` · `OpenCode` 即可接通。
- **双模式 MCP Server**：桌宠运行即自动开启本机 **Streamable HTTP**（默认 `http://127.0.0.1:27420/mcp`），同时支持 **Stdio**（`KeyShiba.exe --mcp`），无需额外安装 Node.js / Python 运行时。

### 📸 一条指令，把自家毛孩子放上桌

不用折腾 JSON 配置文件，不分 Windows / macOS / Linux。复制下面这段发给支持 MCP 的桌面 AI 客户端：

```text
请看我发给你的这张我家毛孩子的照片，帮我把它定制成一只专属 KeyShiba 桌面宠物并立刻切换上桌：
1. 本机 KeyShiba 正在运行，已默认开启跨平台本地 MCP 服务（http://127.0.0.1:27420/mcp）；若当前客户端尚未接入 MCP，请直接向该地址发送标准 JSON-RPC 2.0 请求调用工具。
2. 先调用 get_cat_schema 获取最新皮肤参数；再观察照片里的毛色底色、耳尖与鼻尖、瞳色、虎斑/三花/斑块位置与键盘高亮色。
3. 调用 upsert_cat（设置 activate: true）保存并自动切换上桌（无需重启）；完成后告诉我名字、ID 与还原细节，方便我继续微调！
```

🐾 **捏完还想微调？** 直接继续对 AI 说 *「把耳朵调粉一点」* / *「左眼改成琥珀色异瞳」* / *「键盘换成 108 键」*，用 `patch_cat` 局部改完立即上屏。纯网页聊天窗无法访问本机 `127.0.0.1`，请使用桌面 AI 客户端。

**🛠 加宠物用什么技术**：现在是「**本地 MCP + 参数化皮肤**」——桌面 AI 客户端通过本机 MCP（`http://127.0.0.1:27420/mcp` 或 `--mcp` Stdio）调用 `get_cat_schema` / `upsert_cat` / `patch_cat`，把毛色、耳尖、瞳色、虎斑/三花斑块、键盘高亮色等写进 `CatSkinConfig`；2D 由 Canvas 绘制、3D 由 Three.js 程序化几何 + `furShader3d` 毛发着色实时生成角色（`src/catEngine3d.ts`、`src/catSkins.ts`）。**照片只给 AI 客户端识别用，KeyShiba 收到的是皮肤参数而不是模型文件，当前不依赖 VRM。**

> 📌 **VRM 技术选型记录**：若后续新增「导入 3D 模型当宠物」的需求，加载与驱动层优先用 MIT 许可的 **`@pixiv/three-vrm`**（支持 VRM 0.0 / 1.0，仓库：`https://github.com/pixiv/three-vrm`），`.vrm` 模型资产及其授权需单独处理；现有参数化皮肤链路保持可用，项目当前**不引入** VRM 依赖。

### 🧭 后续高级宠物（付费）构想

现有 11 位伙伴和参数化皮肤定位为**基础版**；高级付费角色走「独立模型资产 + 完整表演」路线，现有免费链路不做破坏性替换。

- **高精度角色建模**：用 `@pixiv/three-vrm` 加载 VRM 0.0 / 1.0 模型，骨骼 + BlendShape 驱动表情、口型、眨眼与呼吸；PBR 材质和毛发着色替换程序化几何，仍复用现有 MCP 与 3D 渲染引擎。
- **表演状态机**：把 `set_agent_status` / `trigger_action` 扩展为可编排的动作时间线（思考、专注、完工、被打扰、打盹），付费角色可带专属动作包。
- **装扮与场景扩展**：现有帽子 / 外套 / 耳麦 / 斜挎包 / 尾饰五件装扮，扩展到鞋、手套、挂件与整套场景皮肤，并继续与键盘、桌垫主题联动。
- **AI 共创工坊**：AI 客户端经 MCP 生成或导入造型参数 / VRM 资产，先试穿再决定；内容以「角色包 / 装扮包」分发，附清晰授权说明。
- **声音与多宠互动**：本地优先的轻声拟真与口型同步（呼噜、打字反馈），以及多角色同屏互动；动效与声音默认可关闭，兼顾性能与无障碍。
- **质量门槛**：60fps 与显存预算、Win7 / 低端机降级路径、模型版权与内容审核，避免付费资产拖垮基础体验。

<details>
<summary>📋 <b>展开查看手动 MCP JSON（HTTP / Stdio）、10 项内置工具与端点清单</b></summary>

<br />

**方式 A：本机 Streamable HTTP（推荐 · 桌宠运行即开启）**

```json
{
  "mcpServers": {
    "keyshiba": {
      "url": "http://127.0.0.1:27420/mcp"
    }
  }
}
```

**方式 B：Stdio（所有 MCP 客户端通用）**

```json
{
  "mcpServers": {
    "keyshiba": {
      "command": "<KeyShiba 可执行文件路径>",
      "args": ["--mcp"]
    }
  }
}
```

| 工具名 | 功能说明 |
| --- | --- |
| `list_cats` | 列出所有内置与自定义皮肤及当前激活角色 |
| `get_cat_schema` | 获取完整花纹、斑点坐标与 2D/3D 脸型耳型轮廓规范 |
| `upsert_cat` | 创建或全量覆盖自定义角色并实时热更新上屏 |
| `patch_cat` | 局部微调现有角色（支持微调内置皮肤） |
| `switch_cat` | 按 ID 立即切换桌面当前显示的角色 |
| `delete_cat` | 删除自定义角色（或重置被覆写的内置皮肤） |
| `get_settings` / `update_settings` | 读取或修改缩放、不透明度、键盘配列、气泡、音效与穿透锁定等设置 |
| `set_agent_status` | 同步 AI 编程代理状态（思考 / 编码 / 执行命令 / 待确认 / 出错 / 完工） |
| `trigger_action` | 触发摸头、开心、生气、打瞌睡等桌面互动动作 |

本机端点：`POST /mcp`（JSON-RPC 2.0）、`POST /hook`（Hooks 事件）、`POST /agent/event`（Agent 状态）、`GET /health`（健康检查）。端口与开关均可在设置中修改；服务只监听回环地址并校验 `Host` / `Origin`，不接受跨站请求。

</details>

---

<a id="features"></a>

## ✨ 核心特性

**🐾 十一位伙伴轮班，不是一张贴图**  
经典小黑 · 暖奶茶布偶猫 · 大橘猫 · 虎斑猫 · 三花猫 · 奶牛猫 · 暹罗猫 · 精灵伙伴大肥鱼 · 柯基 · 团子熊猫 · 可可熊，每位都有独立 2D / 3D 形象、体型与性格，换班自带登场动画与叫声。

**🎨 2D 矢量 / 3D 体积光影双引擎**  
2D 手绘路线极简省电，3D 路线由 Three.js + 自定义毛发着色器绘制立体毛绒与真实键盘模型，随时切换。

**⌨️ 65 / 98 / 108 / MacBook 四套真实键位**  
逐键落点表 + 左中右独立分色高亮，Win / Mac 键序分别适配，手柄与触控板也能接管输入。

**🎛️ 参数化皮肤 & 专属绣字**  
毛色、花纹、脸型、耳形、瞳形、斑点全部由配置驱动，无需额外美术资源；名牌可绣名字，围巾配色随主题变化。

**👗 换装 & 桌面皮肤**  
挂饰（含圣诞三件套：圣诞帽 + 小外套 + 红白条纹围巾）、针织围巾多色、3D 项圈名牌；键盘皮肤（经典 / Noel 圣诞等）、礼盒鼠标、圣诞桌垫随主题联动。菜单皮肤 Tab 顶部「🎄 圣诞套装」卡片一键整套穿戴 / 一键脱下（脱下后还原你自己捏的键鼠与配饰，套装只是临时顶替），限时活动期间自动点亮「限时」标。

**☕ 桌面摆件 & 环境氛围**  
猫爪杯（配色跟随键鼠皮肤，打字后冒热气，猫偶尔来喝一口）、辉光管时钟、夜间自动亮起的小台灯、按真实天数生长的小盆栽（点一下浇水）、游着小鱼的小鱼缸；下雪（键帽与桌垫积雪、猫留下爪印、猫盯着雪花看）、雨天冷色调、浮尘光斑、夜间萤火虫、随季节变化的樱花与落叶。2D / 3D 双引擎通用，菜单「伙伴」页按需开关。

**🙈 系统级隐私与反作弊护航**  
密码框自动捂眼并停止按键采集；全屏游戏 / 重型 GPU 应用自动识别，托盘或菜单一键「暂停监听并隐藏」，可自定义全局快捷键。

**🖱️ 19 套角色系统鼠标指针**  
菜单「光标」页内置王者荣耀、异人之下、奶龙三大分组，11 枚静态 CUR + 4 枚 12 帧动态 ANI 覆盖全部 15 个 Windows 指针状态，原生 128 px 高清、分组可折叠、一键应用与还原，详见 [桌面光标](#cursor)。

**🎥 OBS 原生透明源**  
内置 `http://127.0.0.1:27421/obs` Alpha 透明源，免抠像直接作为直播浏览器源，支持「仅 OBS 显示」与视线锚点。

**🌍 9 种界面语言 · 双平台覆盖**  
简/繁中文、英语、日语、韩语、德语、西班牙语、葡萄牙语（巴西）、俄语随菜单切换；Windows / macOS 均有官方安装包与构建路径。

---

<a id="skins"></a>

## 🎨 皮肤套装

菜单「皮肤」Tab 内置 **11 套键帽圈主题套装**。每一套都不只是换键帽颜色：键盘键帽配色、主题造型鼠标、程序化桌垫纹样、宠物身上的帽子 / 小外套 / 耳麦 / 斜挎包 / 尾巴装饰**五件装扮**全部联动，2D / 3D 双引擎通用，缩略图由 Canvas 实时渲染、所见即所得。

> **仅原始宠物可用**：皮肤 Tab 默认显示，可在「设置 → 显示内置皮肤菜单」关闭。菜单皮肤只作用于原始宠物；选中从工坊导入的自捏宠物时，皮肤 Tab 与围巾颜色会自动隐藏，套装 / 挂饰 / 围巾点击也不会覆盖它自己捏的外观。

顶部「🎄 圣诞套装」卡片支持**一键整套穿戴 / 一键脱下**：套装是临时覆盖，穿上时自动记下你自己捏的键鼠、挂饰与装扮，脱下原样还原（首次没有可还原的搭配才回退经典默认）。限时活动期间自动点亮「限时」标。

| 套装 | 键帽配色 | 主题鼠标 | 桌垫 |
| --- | --- | --- | --- |
| 经典 | 经典黑白灰 | 原色鼠标 | —（含奶油小外套、毛线帽、耳麦、斜挎包与尾巴装饰灯） |
| 🎄 圣诞礼物 | GMK Noel 奶白 × 红绿撞色 | 礼物盒鼠标 | 雪地桌垫 |
| 新春红包 | 正红鎏金 | 红包鼠标 | 祥云桌垫 |
| 奥莉薇 | GMK Olivia 奶油白灰粉 | — | 樱花瓣桌垫 |
| 蓝武士 | 武士蓝白 | 篮球鼠标 | 分体键盘布局 |
| 复古9009 | GMK 9009 米白珊瑚粉 | 滚球鼠标 | 圆点桌垫 |
| 便当 | 暖奶白蓝绿便当配色 | 三角饭团鼠标 | 格纹桌垫 |
| 模拟梦境 | 蒸汽波粉青渐变 | 卡带鼠标 | 分体键盘布局 |
| 深海夜航 | 深海军蓝 × 荧光青刻字 | 蓝鲸鼠标 | 星海桌垫 |
| 葡萄苏打 | 葡萄紫 × 薰衣草修饰 | 气泡水鼠标 | 葡萄气泡桌垫 |
| 🎃 南瓜之夜 | 炭紫 × 南瓜橙修饰 × 鬼火绿强调 | 南瓜灯鼠标 | 蛛网桌垫（配女巫尖帽五件装扮） |

### 🧷 毛绒挂饰系列

宠物身侧常显挂绳 + 同色登山扣与织带吊牌，挂饰本体可换 6 款毛绒角色：

- 🦄 **独角兽** · 🌸 **粉帽** · 🐸 **青蛙** · 🎩 **礼帽** · 💗 **墨镜** · 🎄 **圣诞**
- 挂绳六色可选：晴空蓝 / 墨黑 / 森绿 / 岩灰 / 樱粉 / 蜜橙

---

<a id="cursor"></a>

## 🖱️ 桌面光标：把角色做成 Windows 系统鼠标指针

菜单「光标」Tab 是独立于桌面宠物的功能页：它不是悬浮在鼠标旁边跟着跑的小挂件，而是**真正替换 Windows 系统鼠标指针**——箭头与 Q 版角色合为一体，悬停、文本选择、链接、忙碌、缩放、不可用等状态各有专属造型，点击热点仍对齐箭头尖端或指尖，不遮挡也不影响任何点击操作。

- **15 个标准指针状态**：`Arrow` 正常选择、`Help` 帮助选择、`AppStarting` 后台运行、`Wait` 忙碌、`Crosshair` 精确选择、`IBeam` 文本选择、`NWPen` 手写输入、`Hand` 链接选择、`No` 不可用、`SizeNS` / `SizeWE` / `SizeNWSE` / `SizeNESW` / `SizeAll` 缩放与移动、`UpArrow` 向上箭头。
- **11 枚静态 CUR + 4 枚动态 ANI**：帮助、后台运行、忙碌、精确选择为 **12 帧循环动态指针**（问号跳动、星点旋转、星光环绕、角色呼吸浮动与打盹姿态），其余 11 枚为静态高清 CUR。
- **128 px 原生高清**：静态 CUR 内置 `32 / 48 / 64 / 96 / 128` 五档原生尺寸，512 超采样渲染 + 精确尺寸直通，不二次放大发糊；菜单滑块可在 32–128 px 间实时调节，默认 128 px。
- **一键应用 / 一键还原**：应用时先备份当前系统指针方案到应用数据目录，再写 `HKCU\Control Panel\Cursors` 并调用 `SystemParametersInfoW` 立即刷新；点「还原系统指针」完整恢复原样。
- **分组折叠 + 套装预览**：按作品分组展示，点分组标题即可展开/收起；选中角色后顶部大图与下方 12 个状态缩略图同步预览，右侧显示当前已应用角色与尺寸。

### 内置 19 套角色指针

| 分组 | 皮肤 | 风格 |
| --- | --- | --- |
| 王者荣耀 | 公孙离 | 离恨烟 Q 版 · 国风指针 |
| 王者荣耀 | 东方曜 | 云上拾星 · 星月指针 |
| 王者荣耀 | 桑启 | 线条小狗 · 星蓝指针 |
| 王者荣耀 | 王昭君 1 | 乞巧织情 · 粉紫指针 |
| 王者荣耀 | 王昭君 2 | 乞巧织情 · 手绘 15 态（角色与箭头融合，32/48/64/96/128 五档） |
| 王者荣耀 | 大乔 1 | 时之奇旅 · 柔粉指针 |
| 王者荣耀 | 大乔 2 | 时之奇旅 · 手绘 15 态（角色与箭头融合，32/48/64/96/128 五档） |
| 王者荣耀 | 朵莉亚 1 | 神骥鸣幻洲 · 青金指针 |
| 王者荣耀 | 朵莉亚 2 | 神骥鸣幻洲 · 手绘 15 态（角色与箭头融合，32/48/64/96/128 五档） |
| 异人之下 | 冯宝宝像素 | 开源像素宝儿姐 · 蓝白指针 |
| 异人之下 | 冯宝宝 | 宝儿姐 Q 版 · 蓝白指针 |
| 异人之下 | 张楚岚 | 阳五雷 Q 版 · 雷蓝指针 |
| 异人之下 | 王也 | 风后奇门 Q 版 · 道袍指针 |
| 异人之下 | 诸葛青 | 武侯奇门 Q 版 · 蓝金指针 |
| 异人之下 | 夏禾 | 刮骨刀 Q 版 · 粉玫指针 |
| 异人之下 | 哭坟人 | 担幡买水 Q 版 · 青灰指针 |
| 异人之下 | 老天师 | 金光咒 Q 版 · 鎏金指针 |
| 奶龙 | 奶龙 | 3D 奶龙 · 暖黄指针 |
| 奶龙 | 奶龙像素 | 2D 卡通 · 圆润指针 |

> **素材来源与授权**：奶龙像素与冯宝宝像素分别来自开源项目 `Open-Mozao/NaiLong-Desktop-Pet`、`erich207/nailong-codex-pet` 与 `chenxin-dlut/codex-anime-pets`；公孙离形象来自 `Shellcenter/DeskTop-LiHen-yan`。其余 Q 版贴纸素材为本项目按角色特征生成的二创形象。相关 IP 与角色版权归各自权利人所有，仓库内素材仅供个人学习与本地使用；如需对外分发或商用，请自行确认授权并替换相应素材。
>
> **平台说明**：系统指针替换目前仅支持 Windows；macOS 下菜单会提示不支持。

### 实现方式

- `src/cursorSkins.ts`：皮肤目录、分组与预览图标路径。
- `src/cursorMenu.ts`：分组折叠、选中/预览、大小滑块、应用与还原交互。
- `src-tauri/src/cursor_skin.rs`：通过 `include_bytes!` 内嵌全部 CUR/ANI，按所选尺寸缩放后落盘、写注册表并刷新系统指针，同时负责备份与还原。
- `scripts/gen-cursor-skins.mjs`：开发期素材生成器，把角色贴纸与箭头/符号合成后输出 15 枚预览 PNG 与 15 枚 CUR/ANI，白底自动抠图、512 超采样、12 帧动画循环。
- `public/cursor-skins/`：前端预览 PNG 与 `manifest.json`；`src-tauri/cursor-skins/`：Rust 编译时内嵌的 CUR/ANI。

<a id="workshop"></a>

## 🧪 宠物工坊（本项目重点玩法）

在线捏猫，不用装任何东西：**<https://luckzhangfengbo.github.io/Keyshiba/workshop/>**
完整图文手册：[中文 PDF](public/manual/keyshiba-workshop-zh.pdf) · [English PDF](public/manual/keyshiba-workshop-en.pdf)

工坊是一个纯前端的桌面伙伴编辑器：从毛色到挂点饰品、从键帽配色到桌垫纹样，全部可视化调节，所见即所得。捏好之后导出一个 `.kspet` 文件，拖到桌面宠物身上就换成你捏的那只。

### 🎨 捏猫：实时预览 + 逐项微调

<img src="docs/screenshots/workshop-create.png" alt="工坊创作面板：左侧实时预览，右侧毛色参数" />

- **创作工具**：毛色、花纹、脸型、眼睛、尾巴、骨架逐项调，左侧小猫实时跟着变；2D / 3D 引擎一键切换，画板可自己画部位贴图；**猫照功能**上传一张猫咪照片，浏览器本地 AI（CLIP，照片不出本机）自动识别品种、毛色与花纹，一键生成可继续微调的皮肤。
- **四个挂点饰品**：`headTop` / `face` / `neck` / `tailTip`，拖动即可改位移、缩放、旋转；自制饰品上传 PNG 后与社区饰品同构使用。
- **导出即带走**：`.kspet` 是单个 JSON（≤64 KB），只记录皮肤参数与饰品 id + 位移，**不含任何图片**；饰品图按需从 CDN 拉取并缓存到本机，离线也能继续戴。

### 🌍 社区广场：121 只预设 + 116 件饰品 + 11 套键鼠

<img src="docs/screenshots/workshop-presets.png" alt="工坊皮肤广场：121 只社区宠物预设，点开即用" />

<img src="docs/screenshots/workshop-accessories.png" alt="工坊饰品广场：116 件社区饰品，分头饰 / 脸部 / 颈部 / 尾尖" />

<img src="docs/screenshots/workshop-keyboards.png" alt="工坊键盘广场：11 套键鼠配色，一键换上" />

- **皮肤广场 121**：点缩略图即套用，支持按标签筛选、动作试玩，喜欢就下载 `.kspet`。
- **饰品广场 116**：墨镜、皇冠、手表、猫爪垫等社区饰品按挂点分类，点一下试戴、再点一下摘下。
- **键盘广场 11**：一键换键帽配色 + 主题鼠标 + 桌垫；点「自捏键鼠」还能逐色调底壳 / 键帽 / 鼠标、选 8 种鼠标造型、10 种桌垫纹样、分体键盘 + 腕托，甚至上传自己的图片铺满桌垫。

### 📤 投稿与审核

宠物 / 配饰 / 键鼠三条独立投稿管线：宠物在「投稿包」下载 zip →「投稿到广场」；配饰在自制饰品卡片点「投稿」；键鼠在自捏编辑器点「投稿这套」——分别提交预填的 GitHub Issue，审核通过后上架对应广场。提交后在「我的投稿」贴回 Issue 链接即可追踪状态。

社区素材署名与「不打包他人 PNG」的边界见 [`THIRD-PARTY-NOTICES.md`](THIRD-PARTY-NOTICES.md)。

### 🖥️ 桌面端导入

把 `.kspet` 拖到宠物身上，或走菜单「伙伴图鉴 → 导入宠物」；导入后自动落盘到 `cats.json` 并切换，图鉴里两步确认即可删除（内置角色不可删）。2D Canvas 与 3D Sprite 双引擎都会渲染饰品，缓存命中的饰品离线照样显示。

### 🎥 直播画面同步换装

OBS 透明源支持皮肤参数，直播观众看到的就是你换好的套装，例如：
`http://127.0.0.1:27421/obs?kbskin=christmas&charm=plush-cat-christmas&collar=christmas`

**🪶 Rust + Tauri v2 轻量常驻**  
透明无边框置顶窗口、不抢焦点、开机自启与后台更新检查，前端 TypeScript + Vite，原生键鼠捕获在 Rust 侧完成。

---

<a id="obs"></a>

## 🎥 OBS 透明直播源

右键菜单开启「OBS 透明直播源」→ 点 **复制透明源地址** → 在 OBS 里添加浏览器源：

```text
http://127.0.0.1:27421/obs
```

- 原生 Alpha 透明通道，**免绿幕、免色度键抠像**。
- 「仅 OBS 显示（隐藏桌面伙伴）」可让桌面上看不到宠物、直播画面里照常出现。
- 视线方向可跟画面位置调整：地址后加 `?anchor=bottom-left`（另支持 `bottom-right` / `top-left` / `top-right` / `left` / `right` / `center`）。
- 桌面互动与心情快捷键均同步到 OBS 画面。

**直播源预览参数**（拼在地址后即可，例如 `?breed=corgi&mode=3d&charm=plush-cat-christmas&kbskin=christmas`）：

| 参数 | 取值 | 作用 |
| --- | --- | --- |
| `breed` | `black` / `ragdoll` / `orange-tabby` / `tabby` / `calico` / `tuxedo` / `siamese` / `dafeiyu` / `corgi` / `mochi-panda` / `cocoa-bear` | 指定伙伴 |
| `mode` | `2d` / `3d` / `3d-flat` | 渲染引擎 |
| `charm` | 挂饰 ID（如 `plush-cat-christmas` / `none`） | 覆盖挂饰 |
| `collar` | `none` / `red` / `blue` / `pink` / `green` / `christmas` | 覆盖围巾色 |
| `kbskin` / `mouseskin` | `classic` / `christmas` 等 | 键盘 / 鼠标皮肤 |
| `bg` | `blue` / `green` / `magenta` 或 `#RRGGBB` | 抠像底色 |
| `scale` | 0.2 – 2.0 | 整体缩放 |
| `anchor` | 九宫格视线锚点 | 视线方向 |
| `layout` / `orient` | `65` / `98` / `108` / `mac` · `cat` / `viewer` | 键盘配列与朝向 |
| `bubbles` / `live` / `tablet` / `gamepad` / `headphones` / `nametag` / `lang` | `0` / `1` 等各子项开关 | 气泡 / 直播模式 / 数位板 / 手柄 / 耳机 / 绣字 / 界面语言 |

---

<a id="install"></a>

## 📥 安装与获取

发布包（若已发布）见 [Gitee Releases](https://gitee.com/zhang_fengbo/keyshiba/releases)；若暂无对应平台的包，按下表从源码构建即可。

| 平台 | 构建 / 获取方式 | 说明 |
| --- | --- | --- |
| 🪟 **Windows 10/11** | `build.bat tauri` | Tauri v2 依赖 WebView2；老系统先装微软官方引导程序 |
| 🍎 **macOS** | `./build.sh tauri`（正式包）/ `./build.sh fast`（日常快速包） | 首次打开需按系统提示允许辅助功能 / 输入监控等权限 |

<details>
<summary>❓ <b>展开查看各平台常见问题</b></summary>

<br />

**🪟 Windows：浏览器 / 系统提示文件有风险**  
自行构建的安装包没有商业签名。请确认文件来自本仓库的 Release 页面后再选择「保留 / 仍要运行」；从任何第三方站点下载的二进制都不可信（见 `SECURITY.md`）。

**🪟 Windows：缺少 WebView2**  
下载微软官方 `MicrosoftEdgeWebview2Setup.exe` 安装即可，Win11 与多数 Win10 已内置。

**🍎 macOS：无法验证开发者 / 已损坏**  
对下载得到的 `KeyShiba.app` 执行一次 `xattr -cr <App 路径>` 后重新打开即可解除隔离。随后在「系统设置 → 隐私与安全性」里为 KeyShiba 勾选 **辅助功能** 与 **输入监控**，否则无法捕获全局键鼠。

**🎮 全屏游戏 / 强反作弊网游**  
开玩前点托盘「暂停监听并隐藏（游戏反作弊护航）」，或在设置里绑定暂停快捷键；恢复时再按一次即可。

**🖥️ VMware / VirtualBox 全屏时宠物钻到窗口后面**  
本地虚拟机窗口（VMware Workstation/Player 的 `vmware.exe` / `vmware-vmx.exe`、VirtualBox、QEMU）已列入例外，客户机进入全屏时宠物会保持置顶可见，不受「全屏时自动退让」影响。远程桌面客户端（mstsc、VMware Horizon View 等）不受影响，仍会自动退让以免遮挡远程操作。

**🎥 OBS 里背景不透明 / 宠物位置不对**  
确认用的是浏览器源而非窗口捕获，并勾选 OBS 的透明背景；用 `?anchor=` 调整视线方向。

</details>

---

<a id="dev"></a>

<details>
<summary>🛠️ <b>展开查看开发者指南：本地源码构建 &amp; 平台脚本</b></summary>

<br />

前置环境：Node.js 18+、Rust（`cargo`）、各平台 Tauri v2 系统依赖（Windows WebView2 / macOS Xcode CLT）。

```bash
git clone https://gitee.com/zhang_fengbo/keyshiba.git
cd keyshiba
npm install
npm run dev            # 仅前端，浏览器 2D 预览
npm run tauri:dev      # 桌面应用（热更新调试）
npm run build          # 前端构建，输出 dist/
npm run tauri:build    # 桌面应用打包
```

**常用脚本**

| 命令 | 作用 |
| --- | --- |
| `npm run dev` / `npm run build` | Vite 开发 / 前端生产构建 |
| `npm run tauri:dev` / `npm run tauri:build` | Tauri 开发 / 打包 |
| `npm run tauri:build:fast` | 快速 release（`release-fast` profile，减少打包目标） |
| `npm run preview` | 预览已构建的 `dist/` |
| `npm run build:workshop` | 构建 Pages 版宠物工坊（`dist-web/workshop/`，base `/Keyshiba/workshop/`） |
| `npm run push:all` | 一次把当前分支推送到 Gitee(`origin`) 与 GitHub(`github`)；推送前校验工作区干净，可加 `--dry-run` 预览、`--remote github` 单推、`--branch main` 指定分支 |
| `npm test` | `.kspet` 格式、121 预设与 116 饰品目录的 `node:test` 校验 |
| `npm run test:rust` | Rust 侧角色校验、`.kspet` 导入与饰品缓存测试 |
| `build.bat [web\|tauri]` | Windows 一键构建（缺省 `web`） |
| `./build.sh [web\|fast\|tauri\|dev\|clean]` | macOS 一键构建（缺省 `web`） |
| `scripts/macos-codesign.sh` | macOS 发布签名脚本 |
| `scripts/test-*.mjs` | 2D 数学、换班兼容、按键气泡、OBS 视线锚点、Agent 标签等冒烟测试 |
| `node scripts/gen-cursor-skins.mjs` | 重新生成 16 套合成版角色指针的预览 PNG、静态 CUR 与动态 ANI（写入 `public/cursor-skins/` 与 `src-tauri/cursor-skins/`，依赖 `.codebuddy/skills/yt-cursor-skin` 的 sharp 运行时；不会碰 `*-2` 手绘版） |
| `node scripts/import-cursor-skin.mjs <套装目录> <skinId>` | 把 `yt-cursor-skin` Skill 产出的手绘套装接入为 `*-2` 皮肤（补 128 档、`Pen`→`NWPen` 改名、打 zlib 包、出预览 WebP），接入后需在 `cursor_skin.rs` 与 `cursorSkins.ts` 登记 id |
| `node scripts/christmas-skin.test.mjs` | 圣诞套装专项回归（两套引擎 / 伙伴一致性 / 菜单联动 / 文案 / 桌面端白名单） |
| `node scripts/halloween-skin.test.mjs` | 万圣节套装专项回归（注册 / 色板 / 纹样 / 2D-3D 渲染分支 / 9 语言 / 白名单） |

**目录结构**

| 目录 | 内容 |
| --- | --- |
| `src/` | 前端与 2D 矢量 / 3D Three.js 渲染引擎、皮肤、换班、钓鱼、MCP 伴侣 UI、桌面光标目录与菜单 |
| `src-tauri/` | Rust / Tauri v2 桌面壳、全局键鼠捕获、MCP / OBS 本地服务、隐私与游戏检测、Windows 指针皮肤应用与还原 |
| `public/cursor-skins/` | 19 套角色指针的 15 状态预览 PNG 与 `manifest.json` |
| `src-tauri/cursor-skins/` | Rust `include_bytes!` 内嵌的静态 CUR / 动态 ANI 指针资源 |
| `generated-images/` | 角色 Q 版贴纸源素材与开源像素精灵图裁切，供 `scripts/gen-cursor-skins.mjs` 合成 |
| `locales/` | 9 种界面语言文案 |
| `scripts/` | 构建、图标、签名与冒烟测试脚本 |
| `promo/` | 宣传素材（如抖音竖屏展示页 `promo/douyin.html`，`npm run dev` 后访问即用） |
| `.github/SECURITY.md` | 安全公告与漏洞上报 |

</details>

---

<a id="community"></a>

## 💬 加入交流群

QQ 交流群：**1125459178**。交流捏猫、饰品、投稿、使用问题与功能建议；扫码或搜群号加入。

<img src="public/manual/keyshiba-qq-group.jpg" alt="Keyshiba 交流群二维码" width="180" />

---

<a id="support"></a>

## ☕ 支持作者创作

如果 KeyShiba 陪你写过代码、打过卡，欢迎微信扫码支持。

<p align="center">
  <img src="public/manual/keyshiba-support-qr.png" alt="支持作者创作的微信支付二维码" width="220" />
</p>

---

<a id="license"></a>

## 📄 开源协议与致谢

作者：**橙虚得猿**

本项目基于 [MIT License](LICENSE) 开源，完全免费。如果这只桌面打字伙伴陪你码字、办公或直播时带来过好心情，欢迎在 [Gitee](https://gitee.com/zhang_fengbo/keyshiba) 点一颗 ⭐ 支持持续维护，或通过 [Issue](https://gitee.com/zhang_fengbo/keyshiba/issues) 反馈问题与想法。

- 🙏 **特别致敬 [KuroCat](https://github.com/qianyiai/KuroCat) 及其作者 [@qianyiai](https://github.com/qianyiai)**：感谢这个优秀的开源项目与作者无私的分享——KeyShiba 站在了它的肩膀上。也向 KuroCat 社区的所有贡献者道一声感谢，开源精神因你们而闪光。
- 安全策略、支持版本与漏洞上报方式见 [`SECURITY.md`](.github/SECURITY.md)。
