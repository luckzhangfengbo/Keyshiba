# KeyShiba 工坊 · KuroCat 全面复刻总计划

> 目标：把 `https://workshop.kurocat.cc/`（源码 `E:\gowork\kurocat-ref`）的工坊**全部功能**复刻进本仓库工坊页，同时**保留 KeyShiba 自己的 2D / 3D 双引擎风格**——引擎不换，功能全抄。
>
> 本计划合并两份来源：① 实测网站 + 源码分析得出的 KuroCat 功能全集；② 原计划 `quantum-aurora-darwin-jzeefZrg`（尾型修复 / 宠物删除 / 工坊换壳 / 2D-3D 预览）。

## 0. 总原则与决策

| 决策项 | 结论 |
| --- | --- |
| **渲染引擎** | **保留 KeyShiba 自己的 2D（`catEngine.ts` Canvas）+ 3D（`catEngine3d.ts` Three.js）双引擎，这是自己的风格，不替换成 KuroCat 的 Canvas 2.5D。** KuroCat 的 `renderer.js` 只作为"部位贴图如何映射到猫身"的参考实现，不整体搬入 |
| **功能复刻范围** | **全部复刻**：拆件编辑器、透明图层像素画板、10 笔刷、调骨架、转头三视图、配饰 4 锚点、传猫照生成、模板库、全局毛色、体型滑杆、多层原稿、IndexedDB 自动保存、三大广场、动作试玩、投稿打包、投稿指南、中英双语、`.kurocat` 导入导出 |
| **工坊外壳** | 按 KuroCat 1:1：左侧固定竖排导航 + 顶栏统计 chips + 四列大卡片；视觉沿用 `styles.css` 橙白令牌（`--accent:#B45309`） |
| **社区/评论后端** | **不做评论**：不接 Supabase，移除评论区入口与 `comments.js`；广场保留浏览/下载/试玩 |
| **导出格式** | **只用自家的 `.kspet`**（工坊「保存宠物」即导出）。`.kurocat` 只保留**导入**兼容，界面不出现「导出 .kurocat」 |
| **数据资源约束** | 116 件饰品 PNG 不入库（运行时拉 URL + 本机缓存）；`.kspet` 只存 id 与位移；Pages 产物仍在 `/Keyshiba/workshop/` |

### 已确认的两处交互
- 侧边栏「创作工具」下 **毛色/花纹/脸型/眼睛/尾巴各占一条导航**，预览固定在左侧；广场三类各占一条。
- 广场/模板大卡片点击 = **载入该预设并跳到「毛色」编辑页**。

## 1. 核心架构：自有引擎 + KuroCat 功能层

```
┌─────────────────────────── KeyShiba 工坊页 (workshop.html) ───────────────────────────┐
│  外壳：左侧竖导航 + 顶栏 chips + 四列卡片            （照 KuroCat 1:1，自有配色令牌）      │
│  ┌──────────────── 功能层（复刻 KuroCat） ────────────────┐   ┌──── 渲染层（自有）────┐  │
│  │ 拆件编辑器 │ 透明图层画板 │ 调骨架 │ 转头三视图 │ 配饰    │   │ 2D 引擎 catEngine.ts  │  │
│  │ 传猫照生成 │ 模板库 │ 全局毛色 │ 体型 │ 多层原稿         │──▶│ 3D 引擎 catEngine3d.ts│  │
│  │ 广场(皮肤/饰品/键盘) │ 动作试玩 │ 投稿打包 │ 导入导出      │   │ (Three.js, 自有风格)  │  │
│  └─────────────────────────────────────────────────────────┘   └───────────────────────┘  │
│                              ▲ 部位贴图 partTextures（每个部位一张 PNG）                     │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

**关键桥接点**：KuroCat 的"自己捏"本质是"每个部位产出透明 PNG 贴图 → 贴到猫身上渲染"。KuroCat 用它自己的 2.5D 渲染器贴；我们**保留 KeyShiba 的 2D/3D 引擎来贴**：
- 2D：`catEngine.ts` 已按部位绘制身体，新增"贴图层"——在对应部位 clip 几何后 `drawImage(partTexture)` 叠加。
- 3D：`catEngine3d.ts` 有 `headMount`/UV/毛发 shader，把 `partTexture` 作为对应部位材质贴图。
- 数据模型：沿用 KuroCat `partTextures` 语义（12 个部位键），存进 `.kspet`/`.kurocat` 的扩展字段。

这样既满足"全部复刻功能"，又不丢 2D/3D 自有风格。

## 2. 参考站功能全集（复刻清单）

### 2.1 皮肤工坊
- 悬浮桌宠实时预览：可拖动、右下角缩放、迷你气泡；背景 4 选（暖米/浅灰/暗夜/透明）。
- **拆件编辑器**：9 部位（耳朵/头部/眼睛/身体/左手臂/右手臂/后腿/坐姿后爪/尾巴）→ 爆炸总览 → 单部位画板（600×460，缩放 0.6–4×、平移）。
- **透明像素图层画板**：框选/套索/画笔/橡皮/填色/吸管 + 10 笔刷（硬笔/毛笔/柔边/喷枪/涂抹/色块/油漆桶/橡皮/吸管）+ 粗细/透明/容差 + 对称；图层混合模式/不透明度/剪贴/Alpha 锁/增删合并（上限 24 层）；部位渐变；选区自由变换；导入图片去白底。
- **调骨架**：猫身上拖 7 点（armRootY/armSpacing/armLength/earTip/bodyWidth/tailTip/hindLegRoot）。
- **转头三视图**：左转/正脸/右转三画布实时查接缝。
- **配饰**：头顶/脸部/颈部/尾尖 4 锚点，偏移/缩放/旋转，上传 PNG 去底。
- **更多创作工具**：传猫照生成（照片/手绘；原图直用 + 向量化）、模板库、全局毛色(22 项带开关)、全部体型(standard/sleek + dome/plane + 9 滑杆)、多层原稿导入导出。

### 2.2 三大广场
- 皮肤广场(121)：搜索、按下载量排序、10 标签 chips；卡片实时预览 + 配饰数 + 作者/日期 + 点赞 + 描述 + 标签；下载 `.kurocat` / 工坊打开 / 动作试玩。
- 饰品广场(116)：按 anchor 分类，佩戴 / 下载 PNG。
- 键盘广场(40)：65%/98% 配色预览，下载 `.kurokb` / 预览到工坊小猫。
- 动作试玩弹窗：9 动作（自由互动/打字/生气/晕倒/拎起/撸猫/团团睡/踩奶/数位板）+ 作者信息 + 点赞 + 复制链接。**评论区移除。**

### 2.3 投稿与工程
- 投稿指南（皮肤/饰品/键盘三类规范、独立目录、CI 校验、AI Agent 提示词、Issue 表单）。
- 打包投稿助手（3 tab 生成资产 + `meta.json` + 预览）。
- IndexedDB 自动保存（650ms 防抖）、`.kurocat` 导入导出、`.kurocat-layers.json` 工程导入导出。

### 2.4 参考源码模块（仅作参考，不全量搬入）
| 文件 | 行数 | 用途（我们取其"功能逻辑"，渲染走自有引擎） |
| --- | --- | --- |
| `renderer.js` | 8759 | 部位贴图球面映射、剪影/白边、互动状态机的参考 |
| `exploded-studio.js` | 3874 | 拆件编辑器交互与笔刷分派的参考 |
| `app.js` | 2997 | 工坊主控、导出、撤销重做的参考 |
| `pixel-layers.js` | 1994 | **图层引擎与 IndexedDB：可直接移植（纯数据逻辑）** |
| `photo-analyzer.js` | 1992 | 传猫照（原图直用 + 向量化） |
| `plaza.js` | 1860 | 广场路由/筛选/卡片/试玩/打包 |
| `spec.js` | 1274 | **`.kurocat` 校验/解析/导出裁剪：可直接移植** |
| `decorations.js` | 1067 | 18 款矢量贴纸 + 上传去底 |
| `comments.js` | 999 | **不复刻** |
| `i18n.js` | 921 | 双语（改用 key 方案） |
| `paint-studio.js` | 793 | 死代码，**不移植** |

## 3. 当前项目差距（简要）

| 能力 | 现状 |
| --- | --- |
| 9 部位拆件 / 透明图层画板 / 10 笔刷 / 骨架 / 转头检查 | ❌ 全无 |
| 配饰 4 锚点 | ✅ 已有（`workshopAccessories.ts`） |
| 皮肤 121 / 饰品 116 / 键盘配色 11 | ✅ 数据已有 |
| 广场（搜索/排序/标签/试玩） | ◐ 仅皮肤搜索 + 饰品雏形 |
| 投稿打包 / 投稿指南 | ❌ 无 |
| `.kurocat` 导入导出 | ❌ 仅 `.kspet` 导出 |
| IndexedDB 自动保存 | ❌ 无 |
| 撤销/重做 | ✅ 已有 |
| 工坊 i18n | ❌ 全中文 |
| 尾型 2D 生效 | ❌ `drawTail` 不读 `tailShape`/`tailLengthScale` |
| 删除导入宠物 | ❌ 后端有 `delete_custom_cat`，缺 IPC 与入口 |
| 工坊 2D/3D 切换 | ❌ 只实例化 2D |

## 4. 分阶段实施计划

> 依赖顺序严格；每阶段给任务 / 产出 / 验收。

### 阶段 A — 快速修复 + 工坊换壳（原计划 4 项，1 周）
> 先做"看得见"的部分，快速见效，同时为后续功能层铺好外壳。

**A1. 2D 尾型生效**
- 新建 `src/tailGeometry.ts`（纯函数 `tailRestOffsets(shape, lengthScale)`，四种尾型 default/plume/curl/stub 的 cp/end/width/reach/pom）。
- `catEngine.ts:5959 drawTail()` 自定义皮肤分支改用它；拍键 `smoothR` 乘 `reach`；`liveTailCurvePts` 在最终贝塞尔后采样。
- 新增 `scripts/tail-geometry.test.mjs`；`package.json` test 追加。
- 验收：`?tail=default|plume|curl|stub` 四条轮廓明显不同；载入 plume 预设在 2D 下是蓬松尾。

**A2. 删除导入宠物**
- `src-tauri/src/lib.rs`：新增 `delete_cat` 命令（`sanitize_cat_id` → `delete_custom_cat` → 若当前角色被删回落 `black` → 释放锁后 `reload_and_emit_all`），`generate_handler!` 注册。
- `menuMain.ts:656 renderBreedPills()`：自定义猫 pill 内加兄弟节点 `×` 按钮；两步确认（3 秒复位），成功后本地过滤 + 重渲染。
- `style.css`：`.breed-item` / `.breed-delete` / `.is-confirming`。
- `cats.rs` 测试补删除断言。
- 验收：导入 → 菜单出现 × → 两次点击删除 → `cats.json` 消失、当前角色回落、再导入可重现。

**A3. 工坊换壳（KuroCat 外壳 + 四列大卡片）**
- `workshop.html`：`.studio-shell` + `aside.ws-sidebar`（创作工具/社区广场分组）+ `.studio-main`（顶栏 chips + 撤销/重做 + 背景 chips + 2D/3D + 随机/保存）+ `#ws-main`。
- `workshop.css`：`--sidebar-w:236px`；编辑态两栏、广场态单列 + 右下悬浮舞台；`.plaza-grid` 四列（272px）；`≤1180/900/620` 响应式。
- 新建 `src/workshopCards.ts`：`createPresetCard / createAccessoryCard / createTemplateCard`；共享离屏引擎串行生成缩略图（IntersectionObserver 懒触发）。
- `workshopMain.ts`：视图切换、`applySkin`、深链、保存、toast；`renderPanel` 拆 `renderEditPanel` / `renderPlazaView`。
- 验收：1440×900 下左侧导航 + 顶栏 chips + 四列大卡片，卡片含日期/作者/简介/标签/按钮，计数 121/116。

**A4. 预览 2D / 3D 切换**
- `workshop.html` 放 `#ws-canvas` + `#ws-canvas3d`；3D 首次切换动态 `import('./catEngine3d')`，失败 toast 并留 2D。
- `renderMode: '2d'|'3d'`，深链 `?render=3d`；切换时 stop/start 对应引擎，3D 模式隐藏 DOM 饰品层改用场景内贴纸。
- `applySkin` 始终喂 2D；3D 用 120ms 尾随防抖 `setCatSkin`；`ResizeObserver` 同步两引擎尺寸；`beforeunload` 清理。
- 验收：来回切换 5 次不叠画布、不报 WebGL 错、缩放不变形。

### 阶段 B — 数据层与 `.kurocat` 兼容（1–2 天）
- 移植 `spec.js` 的 `validateRawSkin / resolveSkin / sanitizeForExport`、预设/模板 fallback，TS 化到 `src/kurocatSpec.ts`。
- 扩展 `.kspet` / 内部模型：新增 `partTextures`（12 部位，base64 PNG，≤512KB/≤512px）与 `partGradients`，保留现有参数。
- 新增 `.kurocat` 读取（导入官方/社区皮肤 → 映射到内部模型）与导出（`sanitizeForExport` + 烘焙贴图）。
- 验收：导入 4 个官方 `.kurocat` 正确渲染；非法文件给出规范错误；导出往返一致。

### 阶段 C — 透明图层画板引擎（1–2 周）
- 移植/TS 化 `pixel-layers.js`：图层 CRUD、4 混合模式、剪贴蒙版、Alpha 锁、撤销/重做（按部位快照，MAX_HISTORY 55）、`rasterizeFromSkin`、`applyToExportObject`。
- 10 笔刷笔尖（pen/calligraphy/soft/airbrush/smudge/eraser/bucket/eyedropper/selectRect/selectLasso）、对称成对收笔、油漆桶扫描线 + 羽化、导入图片去白底、选区自由变换。
- IndexedDB `KuroCatWorkshopDB_v2` 自动保存（650ms 防抖）；工程 `.kurocat-layers.json` 序列化。
- 验收：多层绘制/合成/撤销/刷新恢复；导出体积达标。

### 阶段 D — 拆件编辑器 UI（1–2 周）
- 9 部位总览（爆炸散开动画、连线、命中测试）+ 单部位画板（缩放/平移/滚轮/抓手）+ 指针工具分派（28ms 采样节流）。
- 检查器：部位专属配色 + 渐变（from/to/stop）+ 滑杆；图层抽屉（混合/透明/剪贴/Alpha/复制/合并/排序/重命名/显隐）。
- 对称映射（左右耳/左右臂/左右后爪）。
- 验收：可逐部位绘制并实时合成预览；对称与撤销正确。

### 阶段 E — 部位贴图接入 2D/3D 渲染（1–2 周，核心桥接）
- 2D：`catEngine.ts` 在对应部位 clip 后 `drawImage(partTexture)`，保留白边双遍绘制顺序，避免接缝。
- 3D：`catEngine3d.ts` 把 `partTextures` 作为对应部位材质/贴图，头部做球面 UV。
- 互动状态机沿用现有（打字/抚摸/拎起/睡/晕）；`createDefaultState` 字段对齐。
- 验收：画板里画的脸/身体，在 2D 与 3D 预览中都正确显示、转头不裂；打字落爪正常。

### 阶段 F — 调骨架 + 转头三视图（3–5 天）
- 猫身 7 个可拖手柄写回 `skin.shape`；转头三画布（左/正/右）实时渲染查接缝。
- 验收：拖点即时改体型；三视图与主预览一致。

### 阶段 G — 配饰系统增强（2–4 天）
- 复用现有 4 锚点闭环；补齐偏移/缩放/旋转编辑面板、18 款内置矢量贴纸、上传 PNG 去底、导出烘焙。
- 验收：4 锚点佩戴/编辑/导出正确，2D/3D 均可见。

### 阶段 H — 传猫照生成 ✅ 已完成（原图直用；向量化留二期）
- 侧栏「猫照」页（`src/workshopPhoto.ts`）：拖入 / 选择照片，按部位画板（头 / 身体，384×384）预览，拖动平移、滚轮缩放、滑杆精调；「去白底」用四边泛洪（`src/imageCutout.ts`，与自制饰品共用）；「挖眼窗」按眼距 / 高度 / 大小擦出两个透明椭圆，让引擎自己的眼睛与眨眼露出来。
- 落图方式：`importImageAsLayer` 铺到对应部位后把浮动变换归位到 1:1 并立即提交，进入画板就是普通图层，可继续补画 / 擦改 / 撤销；铺完「头」可切「身体」再铺一次，两层都在画板里。
- 与计划的偏差：不做 720×640 全局对齐与 face/neck 自动切分——我们的部位贴图本就是 384×384 的独立坐标系，按部位对齐更准；向量化（Lab 聚类 + Marching Squares + 贝塞尔）按计划留二期。
- 验证：`tsc` / `npm test` 54 例 / `build` / `build:workshop` 全过；浏览器实测上传 480×360 白底橘猫图 → 预览中心为毛色、四角透明（去白底生效）→ 切部位时眼窗选项正确显隐 → 铺到画板后自动跳到「头」部位并提示；导出 `.kspet` 里 `partTextures.head` 为 27 KB PNG、`partTextureOptions` 自动带上隐藏默认鼻嘴；控制台 0 error；测试后已清掉本机画板工程。

### 阶段 I — 三大广场 + 动作试玩 ✅ 已完成（深链为 `#/<view>`；下载计数不做）
- 四个广场页（猫咪 / 饰品 / 键盘 / 模板）全部落在工坊侧栏，统一 `ws-gallery` 布局：搜索框 + 排序（默认顺序 / 名称 A→Z）+ 标签 chips + 计数；筛选靠卡片 `hidden`，排序靠重排 DOM。
- 键盘广场：11 套 `DESK_SKIN_ORDER` 全量色卡（`skin.kbPreview` 四色）、名称/描述/标签、当前已换上角标；点卡即时 `engine.setDeskSkin` + `engine3d.setDeskSkin` 并写 `localStorage['keyshiba.workshop.keyboard']`，刷新后自动恢复。
- 动作试玩（`src/workshopActions.ts`）：弹窗内独立 `KeyShibaEngine`（`embedded`、不冻结深睡），9 个动作直接调引擎现成 demo（摸摸头/歪头好奇/睡觉/打盹/打哈欠/伸懒腰/舔毛/踩奶/戳鼻子）；带作者行、点赞（存 `localStorage['keyshiba.workshop.likes']`）、复制链接；Esc / 点遮罩 / × 关闭并 `engine.stop()`。**无评论区**。
- 路由：侧栏切页写 `#/<view>`（`replaceState`），`hashchange` 回切；首次打开也读 hash，分享链接可直接落到对应页。
- 与计划的偏差：不另做 `#plaza`/`#guide` 多段 hash，统一单段；下载计数与 `community*/index.json` 远程数据源不做（模板与投稿都在本地库），卡片缩略图沿用按需绘制而不是常驻 canvas。
- 验证：`tsc` / `npm test` 54 例 / `build` / `build:workshop` 全过；浏览器实测 11 张键盘卡渲染、点击换键盘并写库、刷新保持、搜索（「圣」→ 2 套）与标签（粉色 → 2 套）与 A→Z 排序生效；试玩弹窗 9 个动作逐个点击无异常、点赞持久化、Esc/遮罩/× 均能关闭；`#/keyboards`、`#/accessories` 首次打开落到对应页并展开分组；控制台 0 error。
- 客观限制：IDE 窗口不可见时 rAF 不跑，2D/3D 画面无法截图肉眼验收，换装只验证到调用与状态层（`setDeskSkin` 参数、`localStorage`、角标）。

### 阶段 J — 投稿、导入导出、i18n ✅ 已完成（双语文案；作品名等内容数据保持作者原文）
- 投稿打包（`src/workshopPack.ts` + `src/zipWriter.ts`）：侧栏「文件 · 投稿包」页展示将打包的内容（名字 / 作者 / 饰品数含自制数 / 键盘 / 预览图有无），一键下载 `<名字>-submission.zip`，内含 `<名字>.kspet`、`meta.json`（`format: keyshiba-submission`、标题、作者、标签、键盘、饰品计数、文件清单）、`README.txt`（中英按当前语言）与可选 `preview.png`（2D 画布有内容才带，窗口最小化取不到就跳过）。ZIP 用自写的 store-only 打包（CRC32 + 中央目录），不引入 jszip。
- 投稿指南并入同一页：三步说明 + README 里写明 `.kspet` 用法与 `meta.json` 用途；不做 Issue 模板（没有线上仓库流程）。
- 导入导出闭环沿用既有实现并在本轮复验：`.kspet` 保存 → 下载 → 拖回导入一致；`.kurocat` 只进不出（导出入口已在 #19 移除）；`.kurocat-layers` 仍按原格式带图层。
- 中英双语（`src/workshopI18n.ts`）：顶栏 `EN / 中` 按钮一键切换，`localStorage['keyshiba.workshop.lang']` 记忆、`?lang=en` 深链；覆盖工坊全部界面文案——外壳、14 个侧栏项、面板标题/副标题、字段与选项、画板工具与图层面板、拆件/骨架、饰品与自制饰品、广场/键盘/模板、猫照、动作试玩、新手引导、投稿包、全部 toast。
- 方案偏差：没有把 260+ 处字面量改成 `data-i18n` key，而是以中文原文为 key 的词典 + 渲染后扫描（静态壳启动一次、动态面板每次 `renderPanel()` 与弹窗打开时各一次，`WeakMap` 存原文以便切回中文，不挂 MutationObserver）。理由是字段/选项/分区标题都由配置生成，逐处改 key 漏改风险更高；作品名、作者名、饰品名、键盘配色名等**内容数据不翻译**，只译界面文案。
- 验证：`tsc` / `npm test` **58 例**（新增 zip 4 例）/ `build` / `build:workshop` 全过；浏览器实测 `?lang=en` 下 14 个页签逐页扫描无残留中文（除内容名与语言按钮本身），`EN ↔ 中` 来回切换侧栏、面板标题、字段与分组标题都能正确还原/翻译；投稿包下载成功（1926 B、`PK` 头、文件名 `我的小猫-submission.zip`）；保存 `.kspet` 导出正常、toast 走英文；控制台 0 error。
- 客观限制：IDE 窗口不可见时 rAF 不执行，新手引导首帧、画布预览图与缩略图无法当场肉眼验收，恢复可见后自动补。

### 阶段 K — 全量验收 ✅ 已完成
```bash
npx tsc --noEmit                                   # 通过
npm test                                           # 58 例全过
cargo test --manifest-path src-tauri/Cargo.toml cats:: --offline   # 3 例全过
npm run build                                      # 通过
npm run build:workshop                             # 通过（base /Keyshiba/workshop/）
cargo build --manifest-path src-tauri/Cargo.toml --features tauri/custom-protocol --offline   # 通过
```
- 交互验收（本次实测）：侧栏 15 项与分组折叠、14 个页签切换、2D ↔ 3D 切换、`#/gallery` / `#/keyboards` / `#/accessories` 深链首开生效、`?preset=` 预置角色加载、键盘广场换装与刷新保持、搜索/标签/排序、动作试玩 9 个动作与点赞/复制/三种关闭方式、投稿包下载（`PK` 头、README/meta 齐全）、`.kspet` 导出后再拖回导入往返一致、中英切换与语言记忆、拆件 12 块选中后叠色（像素均值 239/230/214 → 252/210/181）与清空、预览区「拆件」按钮直达、控制台 0 error。
- 产物检查：`dist-web/workshop/index.html` 资源前缀为 `/Keyshiba/workshop/assets/...`，符合 Pages 子路径部署。
- 遗留的客观限制：IDE 窗口最小化时 rAF 不跑，画布缩略图/引导首帧/预览图要等窗口可见才渲染；评论功能按用户要求不做。

## 5. 关键技术与风险
- **贴图桥接（阶段 E）是最大不确定点**：2D 需要按部位 clip 叠加，3D 需要 UV 映射；先用标准猫验证一个部位（如头部）闭环，再铺开 12 部位。
- **画板引擎（阶段 C）状态一致性易出 bug**：先单图层 + localStorage 起步，再升级 IndexedDB 多层 + 剪贴/选区。
- **照片向量化**参数敏感：先原图直用，向量化后置。
- **不改坏内置猫**：尾型/渲染改动只在自定义皮肤分支生效，内置 breed 手绘轮廓不动。
- **授权**：参考资源需在 `THIRD-PARTY-NOTICES.md` 补充来源与许可。

## 6. 工作量
- 阶段 A（换壳+尾型+删除+2D/3D）：约 1 周，快速见效。
- 核心"自己捏"（B–F）：约 4–6 周。
- 照片/广场/投稿/i18n（G–J）：约 3–4 周。
- **全量合计约 8–11 周**（单人），比纯移植多约 1–2 周，换来的是**保住 2D/3D 自有风格**。

## 7. 建议的第一步
直接开 **阶段 A**：先落尾型修复 + 宠物删除 + 工坊换壳 + 2D/3D 切换，让工坊"看起来就是 KuroCat、但渲染是 KeyShiba 的 2D/3D"。这一步风险最低、观感提升最大，也为后续功能层把外壳和数据通道铺好。

## 8. 进度记录（2026-12-10）

### 阶段 A —— 已完成
| 项 | 状态 | 落地文件 / 说明 |
| --- | --- | --- |
| A1 2D 尾型生效 | ✅ | `src/tailGeometry.ts`（四种尾型 cp/end/width/reach/pom）、`catEngine.ts:drawTail` 自定义皮肤分支接入；`scripts/tail-geometry.test.mjs`。深链 `?tail=` / `?taillen=` |
| A2 删除导入宠物 | ✅ | Rust `delete_cat` 命令 + `menuMain.ts` 两步确认按钮 + `cargo test cats::` 断言 |
| A3 工坊换壳 | ✅ | `workshop.html` 改 `.studio-shell` + 左竖导航（创作工具 / 社区广场 / 工程）+ 顶栏 chips；导航点击、计数、`≤980px` 抽屉侧栏、Esc 关闭；`src/workshopCards.ts` 用共享离屏 2D 引擎 + IntersectionObserver 懒生成卡片缩略图 |
| A4 2D/3D 切换 | ✅ | `#ws-canvas3d` + `?render=3d`；首次切换 `import('./catEngine3d')`（独立 chunk 885 kB），失败回落 2D；`ResizeObserver` 同步双引擎；3D 下隐藏 DOM 饰品层、支持拖拽旋转 / 双击复位 |

- 与计划的偏差：广场态不再"右下悬浮舞台"，改为加宽内容列 + 内容区内部滚动（1035px 宽下悬浮会盖住卡片）；画廊缩略图按整只猫渲染，卡片媒体高 140px。
- 模板计数按实际可载入的内置猫算（5 只），不再写死 12。

### 阶段 B —— 部分完成
| 项 | 状态 | 说明 |
| --- | --- | --- |
| `src/kurocatSpec.ts` | ✅ | `validateKurocat` / `resolveKurocat` / `sanitizeKurocatForExport` / `pngInfo` / `stripDataUrl` / `skinToKurocat` / `kurocatToSkin`，常量与限值和 `spec.js` 对齐 |
| 工坊导入 | ✅ | 侧栏「文件」组：导入宠物文件（`.kurocat` / `.kspet` 自动识别，也可拖到预览框） |
| 导出口径修正 | ✅ | 按「用自己的格式」定调：界面只保留「保存宠物」导出 `.kspet`，**不再出现「导出 .kurocat」**；`.kurocat` 仅作导入兼容 |
| 测试 | ✅ | `scripts/kurocat-spec.test.mjs`（7 例，含官方式调色板、非法文件、导出裁剪、往返一致性、PNG 尺寸） |
| `partTextures` 入模型 | ✅ | `.kspet` 顶层增 `partTextures` / `partTextureOptions`；`kspet.ts` 只认 12 部位、校验 PNG、剥 `data:` 前缀；`KSPET_MAX_BYTES` 放宽到 6 MB；Rust `CatSkinConfig` 同步字段并在 `sanitize_and_validate_cat` 里按 12 个部位键 + `iVBORw0KGgo` 前缀 + 体积过滤 |

### 阶段 C —— 引擎完成
| 项 | 状态 | 说明 |
| --- | --- | --- |
| 图层引擎 | ✅ | `src/pixelLayers.ts`：12 部位、混合模式、剪贴蒙版、Alpha 锁、24 层上限、55 步按部位快照撤销 |
| 画笔 | ✅ | 铅笔 / 毛笔 / 软笔 / 喷枪 / 涂抹 / 橡皮，压感变速、镜像对称、消抖插值；`cssToRgba` 支持 `#rrggbb`/8 位 hex/`rgba()` |
| 填色 / 吸管 | ✅ | 容差油漆桶（含边缘羽化、Alpha 锁保护）、合成图取色 |
| 选区 / 导入 | ✅ | 多边形剪出浮动选区、导入图片为浮动图层（可去白底）、缩放 / 旋转 / 移动 / 复制 / 删除、Enter 提交 Esc 取消 |
| 持久化 | ✅ | IndexedDB 工程（650ms 防抖）、图层 PNG 序列化 / 恢复、皮肤快照回填 |
| 导出 | ✅ | `exportPartTextures()` / `applyToExportObject()` 把合成图写回 `partTextures` 并清掉旧矢量花纹 |
| 测试 | ✅ | `scripts/pixel-layers.test.mjs` 19 例（图层、撤销、画笔、对称、填色、浮动、导出、选项） |

### 阶段 D —— 拆件画板 UI 完成
| 项 | 状态 | 说明 |
| --- | --- | --- |
| 部位总览 | ✅ | 左侧 12 块缩略图分组（头脸 / 耳 / 身体 / 手臂 / 爪尾），实时出图，点击切画板 |
| 单部位画布 | ✅ | 贴图原尺寸画板 + 棋盘格透明底、适应窗口、缩放按钮 / Ctrl+滚轮、滚动平移 |
| 工具条 | ✅ | 8 个工具图标、笔尖 / 浓淡 / 容差、左右对称、撤销重做、铺皮肤底色、导入图片 |
| 图层抽屉 | ✅ | 新建 / 复制 / 上移 / 下移 / 合并 / 删除、可见性、改名、不透明度、混合模式、剪贴、锁透明、清空 |
| 浮动图片条 | ✅ | 缩放 / 旋转滑杆、去白底、贴到图层、取消；画布拖拽移动，Enter / Esc 快捷键 |
| 接线 | ✅ | 侧栏「画板」+ `?tab=paint`；切页时隐藏舞台、画板占满主区；顶栏撤销重做在画板页接管像素历史；首次进入才初始化（懒启动） |

- 与计划的偏差（已由阶段 D2 取代）：早期爆炸总览用“缩略图部位栏”实现，未做 3D 爆开动画；部位轮廓剪裁与部件内绘制在 D2 补齐。
- 测试：阶段 D 当时 `npm test` 42 例全过；`npm run build:workshop` 通过；浏览器实测填色、画笔、撤销、IndexedDB 刷新恢复、导入图片浮动变换、切页无报错。

### 阶段 D2 —— 拆件舞台照参考源码重做 ✅ 已完成（2026-12-10）
> 用户指出“拆件只是色块、不好用”。这次直接对照 `kurocat-ref/exploded-studio.js` 重做，不再用缩略图/色块代替部位轮廓。

| 项 | 状态 | 说明 |
| --- | --- | --- |
| 总览 | ✅ | Canvas 画 9 个可识别部位（耳朵/头部/眼睛/身体/左右手臂/后腿/坐姿后爪/尾巴），虚线连出部位关系，带部位标签与 hover/选中描边 |
| 部位入口 | ✅ | 顶部 9 个部位胶囊 + 画布 `pointerdown` 命中，单击即进该部位编辑；与参考实现的 `openPartEditor` 一致，没有“先选中再双击”的二段操作 |
| 12 块贴图 | ✅ | 9 个 UI 部位映射 12 个贴图空间；耳朵/眼睛/坐姿后爪在部件内提供左/右切换，避免只能改到一侧 |
| 部件编辑 | ✅ | 编辑区显示部位轮廓 + 棋盘透明底 + 贴图裁切，不再是一整张米色矩形；支持画笔/柔边/橡皮/填色/吸管/导入图片/清空当前贴图，拖动过程实时刷新 |
| 整组操作 | ✅ | 快捷条「叠上颜色 / 清空整组」对耳朵、眼睛、后爪这类双贴图部位同时生效；「画板精修」跳完整画板 |
| 同步与返回 | ✅ | 返回总览自动提交浮动图层并重绘；部位改动仍走 `PixelLayerEngine`，同步 2D/3D 预览与 `.kspet` 导出 |
| 布局 | ✅ | 总览按视口高度收缩，9 个部位和底部说明在一屏内；小窗口下部件编辑区内部滚动，不再把快捷条挤出屏幕 |
| 验证 | ✅ | `tsc` 通过；`npm test` 58 例全过；`npm run build` / `npm run build:workshop` 通过；浏览器实测画布单击进头部编辑、左右耳切换、耳朵内画笔落点像素变红、返回总览后笔迹同步、整组叠色/清空、控制台 0 error |

- 已知限制：部位轮廓是按参考布局画的近似路径，未逐点复制参考站的全部贝塞尔控制点；后续若要 1:1 对齐，可继续移植 `PART_VIEW` 的精确缩放/双部位并排映射。

### 阶段 D3 —— 拆件带上这只猫原本的样子 ✅ 已完成（2026-12-10）
> 用户要求“拆件把原来的形象带上”，不能只显示通用轮廓 / 纯色底。做法是把当前皮肤烘进部位贴图，拆件与部位编辑器都读这张图。

| 项 | 状态 | 说明 |
| --- | --- | --- |
| 底图来源 | ✅ | 新增 `src/partLook.ts`：按部位坐标画毛色、头顶/两颊/口鼻明暗、重点色面罩、虎斑 M 纹与脸颊纹、三花色块、燕尾围兜、鼻/嘴/腮红、眼白/虹膜/瞳孔/高光/上眼睑、胡须、内耳、爪套、尾环、尾尖、肉垫、虹膜渐变 |
| 与图层的关系 | ✅ | `PART_VIEWS` 标出每块贴图真正会显示的范围；`rasterizeFromSkin` 写第 0 层「皮肤底色」（`painted=false`，不推给 2D/3D 预览，避免盖住默认渲染）；`refreshBakedLook` 负责旧工程升级，只重烘没画过的部位 |
| 拆件显示 | ✅ | 总览按 `PART_VIEWS` + 轮廓框等比铺贴图（支持旋转/镜像），尾巴沿曲线分段铺；部位编辑器按 view 居中显示，棋盘格只在部位形状内 |
| 清空语义 | ✅ | 「清空这块 / 清空整组」= `resetPartLook`，丢掉手绘与叠色后重烘原猫底图，提示「这块已恢复原样」，不再是白板 |
| 本轮收尾 | ✅ | 三花配色对齐 2D 引擎（橙 `#ea9446` / 炭黑 `#3c3634`），手臂肩部、后腿根部、身体两侧带上三花色块；尾巴改用切线法线偏移 + 圆弧头（原来只偏移 y，尾尖被拉宽成方头）；后腿按参考做锥形胶囊并镜像贴图；补 `这块已恢复原样` 的英文 |
| 验证 | ✅ | `tsc` 通过；`npm test` 58 例全过；`npm run build` / `npm run build:workshop` 通过；浏览器核对奶油/虎斑/三花三种皮肤的总览与预览一致，部位编辑器画笔落点与贴图坐标对齐，控制台 0 error |

### 阶段 E —— 2D 全通，3D 头身通（进行中）
| 项 | 状态 | 说明 |
| --- | --- | --- |
| 2D 部位贴图 | ✅ | `catEngine.setPartTextures()`；头（头空间、随 `headTilt` 转）、耳（`earPath` 裁剪）、虹膜（眼椭圆裁剪）、身体（躯干包围盒 + 身体轮廓裁剪）、后腿（两条后胯）、后爪（爪椭圆裁剪）、手臂（沿臂轴旋转 + 臂路径裁剪；弯曲臂沿二次贝塞尔分段贴）、尾巴（沿尾贝塞尔逐段贴条带）；透明像素不影响原毛色 |
| 部位"动过笔"判定 | ✅ | `PixelLayerEngine.painted`：自动铺的底色不算手绘，`getLiveTextures()` 只返回动过的部位，避免预览被整片纯色盖住；随工程序列化恢复（旧工程按图层名推断） |
| 默认五官让位 | ✅ | 画过头像且 `partTextureOptions.hideDefaultNose/Mouth` 为真时隐藏默认鼻/嘴；`hideDefaultPupil` 控制虹膜贴图是否保留默认瞳孔 |
| 3D 头/身贴图 | ✅ | `FurShaderSystem.setPaintTextures()` + 片元着色器正面投影采样（`uPaintHead/uPaintBody` + 数量 uniform）；头部按 ±0.62/−0.44 映射，躯干按 y 0.06–1.30 映射，只贴正面与对应高度段 |
| 3D 其余部位 | ⏳ | 耳/尾/臂/爪在 3D 是独立 `FurPart` 材质（共用同一套 uniforms），需要按部位拆 uniform 组，留待后续 |
| 验证 | ✅ | `npx tsc --noEmit`、`npm test` 50 例、`npm run build:workshop` 全过；浏览器实测：头部画笔/身体填色/尾巴填色/虹膜填色在 2D 预览按部位出现，3D 预览面部贴图可见，控制台 0 error；清空 IndexedDB 后预览恢复正常（无纯色覆盖） |

### 阶段 F —— 调骨架 + 转头三视图（完成）
| 项 | 状态 | 说明 |
| --- | --- | --- |
| 7 个可拖手柄 | ✅ | 侧栏新「骨架」页（`?tab=rig`）；`catEngine.getRigAnchorsLogical()` 用画猫时同一套公式算落点，`logicalToCssPoint` 映射到屏幕；`src/rigHandles.ts` 把拖动位移换算成皮肤字段（纯函数，6 例测试） |
| 写回的 7 项 | ✅ | 耳尖（耳长 + 耳倾）、耳距、头宽、体型、眼距、腿长、尾尖；全部夹在 `resolveCatContour` 的合法区间，尾长额外走 `clampTailLengthScale`（短尾上限 0.75） |
| 拖动手感 | ✅ | 位移按屏幕 CSS 像素算，画布缩放不影响；拖动中实时改体型不推历史，松手推一次；「恢复默认体型」只清比例字段，保留颜色/花纹 |
| 转头三视图 | ✅ | `catEngine.setTurnPreview(±1/0)` 把脸钉在左/正/右（`faceTurnX` ±44 + 眼神同步），三块画布由独立离屏引擎截帧（`src/workshopRig.ts`），和主预览共用部位贴图 |
| 状态同步 | ✅ | 切页 / 切 3D 自动隐藏手柄与 rAF；撤销重做、换模板、导入都刷新读数与三视图；新手引导加「骨架」一步（`TOUR_VERSION` 升 v2） |
| 验证 | ✅ | `tsc`、`npm test` 50 例、`npm run build`、`npm run build:workshop` 全过；浏览器实测：拖头宽 1.00→1.32（脸变宽、撤销可用）、拖耳尖 1.51（耳朵变高）、拖尾尖 1.40（三视图尾巴变长）、恢复默认回到 1.00、撤销能还原；3D 预览下手柄隐藏；三视图左/正/右像素不同；控制台 0 error |

- 与计划的偏差：手柄没用 KuroCat 的 `armRootY/armSpacing/armLength`（自有引擎的手臂是姿态驱动，肩点固定），改成耳尖/耳距/头宽/体型/眼距/腿长/尾尖 7 项，全部落到现有皮肤字段，`.kspet` 不用再加字段。
- 转头三视图用自家 2.5D 脸转向（眼睛、面罩、胡须、耳朵一起偏），不是 3D 头骨旋转；目的仍是查部位贴图与五官的接缝。

### 阶段 F2 —— 2D / 3D 单一数据源（完成）
> 硬约束：**工坊里任何一次编辑只做一遍**，2D 与 3D 是同一份数据的两个视图，不存在"切到 3D 再改一次"。

| 项 | 状态 | 说明 |
| --- | --- | --- |
| 数据口径 | ✅ | 唯一数据源是 `skin`（颜色/花纹/体型/骨架/五官）+ `worn`（饰品）；2D、3D 都只是消费者，UI 永远只改这一份 |
| 外观同步 | ✅ | 任何皮肤字段变更走 `applySkin()` → 同时 `engine.setCatAppearance('black', skin)` 与 `engine3d.setCatSkin({...skin, accessories: worn})` |
| 贴图同步 | ✅ | 画板合成图走 `syncPartTextures()` → 同一批 canvas 零拷贝推给 2D 与 3D |
| 骨架同步 | ✅ | 骨架页写回 `skin` 的耳/头/身/眼/腿/尾字段，3D 由 `applyContourGeometry` 重建轮廓跟随；3D 不另设手柄（视图不需要两套交互） |
| 饰品同步 | ✅ | 佩戴/取下/拖动/缩放/旋转只改 `worn`；`onAccessoriesChanged()` 轻量调 `engine3d.setStickerAccessories(worn)` 即时上 3D，导出仍走 `.kspet` 顶层 `accessories` |
| 验证 | ✅ | `tsc` / `npm test` 50 例 / `build` / `build:workshop` 全过；浏览器实测：2D 加饰品 → 切 3D 立即在头顶/尾尖出现；3D 下改毛色回头 2D 一致；改骨架、画笔部位贴图两边同步，控制台 0 error |

- 反向也只做一遍：3D 预览只负责看与转视角（拖拽旋转 / 双击复位），不提供第二套编辑控件，避免两套状态互相覆盖。

### 阶段 G —— 配饰编辑（完成，上传/烘焙转入 L）
| 项 | 状态 | 说明 |
| --- | --- | --- |
| 4 锚点佩戴 | ✅ | 116 款社区 PNG（headTop / face / neck / tailTip），点卡片即戴、再点取下；上限 8 个 |
| 编辑面板 | ✅ | 「已佩戴」芯片点一下选中（画面上的贴纸也能点选），面板给出左右 / 上下 / 大小 / 角度 4 个滑杆 + 归位 / 取下；拖动滑杆只重绘 2D，90ms 防抖后推 3D，松手才进历史 |
| 选中态 | ✅ | 芯片高亮、卡片 `is-worn` 与 `worn` 双向对齐（从面板取下也会同步卡片） |
| 旋转方向 | ✅ | 3D Sprite 的 `material.rotation` 取负，和 2D 的 CSS/canvas 顺时针角度同向 |
| 导出 | ✅ | `worn` 原样进 `.kspet` 顶层 `accessories`（offset ±120、scale 0.05–4、rotation ±180 均被 `sanitizeAccessories` 夹住），重新导入位置一致 |
| 验证 | ✅ | `tsc` / `npm test` 50 例 / `build` / `build:workshop` 全过；浏览器实测：戴墨镜 → 芯片选中 → 大小 1.80×、角度 30° 在 2D 立即变化，切 3D 位置/大小/角度一致；3D 下调 0.70× / −40° 实时跟随；「取下」后 3D 立即消失、卡片取消高亮；控制台 0 error |

- 与计划的偏差：「18 款内置矢量贴纸」改为直接吃 KuroCat 社区 116 款 PNG（已是真实资产，比自绘矢量更丰富）；「上传 PNG 去底」已在阶段 L 完成，导出烘焙未做。

### 阶段 H0 —— 交互可用性补齐（完成）
> 对着 KuroCat「皮肤工坊」逐条对照后补的：拆件舞台、饰品手柄、侧栏折叠、广场投稿。

| 项 | 状态 | 说明 |
| --- | --- | --- |
| 侧栏分组折叠 | ✅ | 「创作工具 / 社区广场 / 文件」标题改按钮 + 箭头，点一下收起子项；`aria-expanded` 同步，状态写 `keyshiba.workshop.nav`；深链/点工具会自动展开所在组 |
| 拆件舞台 | ✅ | 侧栏新增「拆件」页（`?tab=explode`）：12 块部位按解剖位置散开（耳在头上、眼在头两侧、臂在身侧、爪与尾在下），每块画当前合成图；点一块直接选中，舞台下方出现快捷美化条：**叠色**（选颜色 + 强度，作为 `overlay` 图层叠上去，可撤销）、**清空这块**、**画板精修**（进画板逐笔精修该部位）；画板改完回来自动刷新。预览区也常驻「拆件」按钮，不用翻侧栏就能进。修掉「只有底色、还没手绘」的块被误判为空而压成 30% 透明度的问题：现在按画布实际内容判空，每块都带边框，底色块 100% 可见 |
| 饰品舞台手柄 | ✅ | 选中饰品出现虚线选择框：拖本体移动、顶部圆点旋转、右下圆点缩放、滚轮缩放、方向键微调、Delete 取下、Esc 取消选中；松手才进历史；面板滑杆仍可精调 |
| 饰品卡片紧凑化 | ✅ | 修掉「大图 PNG 把卡片撑高」的问题（媒体固定 78px + object-fit: contain），饰品页从 3 列 250px 高变成 5 列 119px 高 |
| 投稿到广场 | ✅ | 侧栏「投稿到广场」+ 广场页「我的投稿」：`.kspet` 文本 + 元信息存本机 IndexedDB（`keyshiba-workshop/submissions`），卡片可换上 / 下载 / 删除；缩略图走共享离屏引擎（`requestCatThumb` 插队优先渲染） |
| 引导 | ✅ | `TOUR_VERSION` v3，新增「拆件」一步（共 7 步），保存一步补上投稿入口 |
| 三大广场 + 动作试玩 | ✅ | 侧栏「键盘」页补上 11 套键帽配色广场（搜索 / 标签 / 排序 / 已换上角标，点卡即时换 2D+3D 并记忆）；`#/view` 深链首开生效；预览区「试玩」打开发布级动作弹窗（9 动作 / 点赞 / 复制链接），详见阶段 I |
| 验证 | ✅ | `tsc` / `npm test` 50 例 / `build` / `build:workshop` 全过；浏览器实测：分组收起 8→0 项、再点恢复；拆件 12 块均有图、点尾巴进画板且部位正确；饰品旋转手柄 0°→90°、缩放手柄 →3×、方向键 offsetX 0→1、面板读数同步；投稿后广场出现 1 张「我的小猫」卡；控制台 0 error |

- 已知限制：投稿目前只在本机（没有后端，也不接 Supabase）；缩略图依赖 rAF，窗口最小化时不会渲染，恢复可见后自动补上。

### 下一步
全量验收（阶段 K）：`tsc` / `npm test` / `cargo test` / 两套 `build` / Tauri `custom-protocol` 构建 + 浏览器交互清单。

## 9. 自有增强需求（2026-12-10 追加）

> 这四项超出 KuroCat 原站，属于"自己的工坊"该有的东西；优先级排在核心绘制链路（C–E）之后、广场/投稿之前。

### 阶段 L —— 配饰自捏（自制饰品）✅ 已完成
- 现有 4 锚点只解决"戴别人做的饰品"，本阶段补"自己捏配饰"：
  - 上传 PNG 自动去白底（从四边泛洪只吃掉与外界连通的近白像素，再裁到内容边界、最长边 512），不额外做羽化；
  - 锚点选择（headTop / face / neck / tailTip）+ 偏移 / 缩放 / 旋转（沿用阶段 G 的手柄与滑杆）；
  - 保存为自制配饰：PNG 存本机图库（IndexedDB `keyshiba-workshop/accessories`），佩戴项带内嵌 base64 PNG 进 `.kspet`（单张 ≤700 KB、最长边 ≤512）；
  - 导出时"烘焙"到皮肤贴图未做：内嵌原图已能在 2D/3D 正确显示，烘焙收益低，留作后续。
- 数据改动：`PetAccessory` 增加可选 `png` / `title`；Rust `CatAccessory` 同步并校验 PNG 头与 700 KB 上限；`KSPET_MAX_BYTES` 放宽到 8 MB。
- 实现要点：自制图不另立通道，注册成虚拟图鉴条目（`sourceUrl = data:image/png;base64,…`），2D 画布、3D sprite、工坊 DOM 层零改动复用；删除时 `forgetSticker()` 连同图缓存一起清掉。
- 验收与实测：上传白底图 → 自动去底/裁边（160×100 → 68×60）→ 戴上并选中 → 2D/3D 都可见 → 保存 `.kspet`（`accessories[0]` 带 `png` 1724 字节 + `title`）→ 从图库删除后重新导入该 `.kspet`，贴纸与佩戴芯片按内嵌图恢复且位置一致；分类筛选、刷新后图库回填（`?tab=accessories`）、删除清库均通过；`tsc` / `npm test` 51 例 / `cargo test cats::` 3 例 / `build` / `build:workshop` 全过，控制台 0 error。

### 阶段 M —— 界面皮肤（多套主题）✅ 已完成
> 落地：`workshop.html` 顶栏三色点 + `workshop.css` 的 `[data-theme]` 令牌（cream / night / mint，含 `--checker/--paper/--sidebar-bg`）；选择写 `keyshiba.workshop.theme`，`?theme=` 可指定。
- `data-theme` + CSS 变量令牌，至少三套：`cream`（默认暖米橙白）、`night`（暗夜）、`mint`（薄荷）；侧栏、卡片、顶栏、预览背景同步换肤。
- 顶栏放主题切换图标按钮（调色板图标），选择写 localStorage；`?theme=` 深链可指定。
- 验收：三套主题切换无残留硬编码色；2D/3D 预览背景与卡片对比度都达标。

### 阶段 N —— 图标化与新手引导 ✅ 已完成
> 落地：`src/workshopTour.ts`（7 步高亮、跳过/上下步/Esc、`?tour=1` 重播、`TOUR_VERSION=v3`）；侧栏分组可折叠也归在这一阶段的口径里。
- **图标优先**：侧栏 11 项与「重置 / 保存 / 随机 / 导入 / 投稿」换成 16px 线性图标 + ≤3 字标签（`workshop.html` 内联 SVG，`.ws-nav-ico` 随选中态换色），原长文案移到 `title` 悬浮说明；图标本身 `aria-hidden`，交互元素仍是有文字的 button，可键盘聚焦。
- **文案精简**：面板副标题统一成 3 个片段（`TAB_SUBS`，如「拆成 12 块 · 点哪改哪」）；「贴图画板」改「画板」与侧栏一致；广场/模板卡片去掉两行描述和「应用这套」按钮，只留 `纯参数` 角标 + 标题 + 作者 + 标签（整卡可点，键盘 Enter/空格生效，描述保留在 `title`），并删掉随之失效的 `.ws-card-desc` / `.ws-card-actions` 样式。
- **新手引导**：首次进入自动展示分步高亮（侧栏导航 → 拆件 → 画板 → 骨架 → 预览 → 2D/3D → 保存），支持"下一步 / 跳过 / 不再提示"，`localStorage` 记录版本号；顶栏问号按钮可重播；Esc 可退出。
- 验证：`tsc` / `npm test` 51 例 / `build` / `build:workshop` 全过；浏览器实测广场页 11 个侧栏图标与选中态、顶栏「随机 / 保存」图标正常，卡片只剩角标/标题/作者/标签且无溢出；毛色页副标题为「主色 · 耳朵 · 五官」；控制台 0 error。


