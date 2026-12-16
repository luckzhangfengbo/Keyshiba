/**
 * 工坊中英双语。
 *
 * 为什么不给每个字面量加 key：工坊的面板是数据驱动的（字段/选项/分区标题都在配置里），
 * 260 多个中文串散落在配置与 toast 里，逐个改成 key 既容易漏也容易改错。
 * 这里以中文原文为 key：静态壳在启动时扫一遍，动态面板每次渲染后扫一遍；
 * 切换语言时按 WeakMap 里存下的原文还原，不会来回翻译。
 */

export type WorkshopLang = 'zh' | 'en';

const STORAGE_KEY = 'keyshiba.workshop.lang';
const listeners = new Set<(next: WorkshopLang, prev: WorkshopLang) => void>();

const EN: Record<string, string> = {
  // —— 外壳 ——
  '工坊': 'Studio',
  '创作工具': 'Create',
  '社区广场': 'Community',
  '社区投稿': 'Community pickup',
  '文件': 'Files',
  '毛色': 'Fur',
  '花纹': 'Pattern',
  '脸型': 'Shape',
  '眼睛': 'Eyes',
  '尾巴': 'Tail',
  '骨架': 'Rig',
  '拆件': 'Parts',
  '画板': 'Paint',
  '猫照': 'Photo',
  '广场': 'Plaza',
  '饰品': 'Accessories',
  '模板': 'Templates',
  '键盘': 'Keyboards',
  '投稿': 'Publish',
  '投稿信息': 'Submission info',
  '这些信息会显示在广场卡片上，确认后下载投稿包并打开 GitHub 表单。':
    'These details show on the plaza card. Confirm to download the pack and open the GitHub form.',
  '作品名': 'Title',
  '作者昵称': 'Author name',
  '标签（逗号分隔，1–6 个）': 'Tags (comma separated, 1–6)',
  '例如：小柴': 'e.g. Mochi',
  '例如：深色, 手绘': 'e.g. dark, hand-drawn',
  '例如：墨镜柴犬': 'e.g. Sunglass Shiba',
  '手绘墨镜，白底自动去掉，适合头顶挂点': 'Hand-drawn sunglasses, white background removed, fits the head-top slot',
  '导入': 'Import',
  '重置': 'Reset',
  '保存': 'Save',
  '随机': 'Random',
  '复制 JSON': 'Copy JSON',
  '复制 MCP 提示词': 'Copy MCP prompt',
  '应用到桌宠': 'Apply to desktop pet',
  '提示词': 'Prompt',
  '上桌': 'Apply',
  'AI 协作': 'AI helpers',
  '试玩': 'Try',
  '名字': 'Name',
  '作者': 'Author',
  '预设': 'presets',
  '实时预览': 'Live preview',
  '点它 · 摸头 · 敲键盘': 'Tap · pet · type',
  '暖米': 'Cream',
  '浅灰': 'Slate',
  '暗夜': 'Night',
  '改动实时预览': 'Live preview',
  '撤销': 'Undo',
  '重做': 'Redo',
  '新手引导': 'Guide',
  '界面皮肤': 'Theme',
  '暖米皮肤': 'Cream theme',
  '暗夜皮肤': 'Night theme',
  '薄荷皮肤': 'Mint theme',
  '预览引擎': 'Renderer',
  '展开或收起菜单': 'Toggle menu',
  '收起或展开': 'Collapse or expand',
  '给它取个名字': 'Name your cat',
  '可选': 'Optional',
  '工坊导航': 'Workshop navigation',
  '预览背景': 'Preview background',
  '撤销与重做': 'Undo and redo',
  '小猫实时预览': 'Live cat preview',
  '小猫 3D 预览': '3D cat preview',
  '动作试玩：看它演 9 个动作': 'Action trial: watch 9 moves',
  '拆件：12 块部位，点一块直接美化': 'Parts: 12 pieces, click one to beautify',

  // —— 面板标题 / 副标题 ——
  '调整小猫': 'Adjust cat',
  '主色 · 耳朵 · 五官': 'Base · ears · face',
  '斑块 · 条纹 · 分布': 'Patches · stripes · layout',
  '脸型 · 耳朵 · 体型': 'Face · ears · build',
  '瞳色 · 瞳孔 · 大小': 'Iris · pupil · size',
  '尾型 · 尾色 · 长度': 'Shape · color · length',
  '逐块上色 · 图层 · 对称': 'Per-part paint · layers · mirror',
  '本地 AI 识图 · 照片生成皮肤': 'Local AI detection · photo to skin',
  '拆成 12 块 · 点哪改哪': '12 parts · click to edit',
  '拖点调比例 · 转头三视图': 'Drag handles · head turn views',
  '社区作品 · 点开即用': 'Community works · one click',
  '键帽配色 · 点一下换上': 'Keycap colors · click to apply',
  '四个挂点 · 点戴再点取': 'Four anchors · click to wear',
  '内置角色 · 一键换装': 'Built-in characters · one click',

  // —— 毛色 / 花纹 / 脸型 / 眼睛 / 尾巴 ——
  '主毛色': 'Base fur',
  '次毛色': 'Second fur',
  '胸腹': 'Chest & belly',
  '描边': 'Outline',
  '耳朵': 'Ears',
  '耳背': 'Ear back',
  '耳内': 'Ear inner',
  '四肢与爪': 'Limbs & paws',
  '手臂': 'Arms',
  '爪尖': 'Paw tips',
  '五官': 'Face',
  '鼻子': 'Nose',
  '嘴': 'Mouth',
  '腮红': 'Blush',
  '胡须': 'Whiskers',
  '款式': 'Style',
  '斑块位置': 'Patch layout',
  '面罩': 'Mask',
  '额桥': 'Forehead',
  '侧腹': 'Flanks',
  '条纹': 'Stripes',
  '三花块': 'Calico patch',
  '尾巴花纹': 'Tail pattern',
  '尾巴条纹': 'Tail stripes',
  '尾尖毛球': 'Fluffy tip',
  '头宽': 'Head width',
  '下颌方度': 'Jaw squareness',
  '体型': 'Build',
  '耳型': 'Ear shape',
  '耳大小': 'Ear size',
  '耳距': 'Ear spacing',
  '耳倾': 'Ear tilt',
  '坐姿': 'Sitting',
  '腿长': 'Leg length',
  '瞳色上': 'Iris top',
  '瞳色下': 'Iris bottom',
  '左眼瞳色上': 'Left iris top',
  '左眼瞳色下': 'Left iris bottom',
  '右眼瞳色上': 'Right iris top',
  '右眼瞳色下': 'Right iris bottom',
  '瞳孔': 'Pupil',
  '瞳孔形状': 'Pupil shape',
  '大小与位置': 'Size & position',
  '眼睛大小': 'Eye size',
  '眼距': 'Eye spacing',
  '眼倾': 'Eye tilt',
  '半眯': 'Squint',
  '眼中高光': 'Catchlight',
  '尾型': 'Tail shape',
  '尾色': 'Tail color',
  '尾尖色': 'Tip color',
  '尾长': 'Tail length',

  // —— 选项 ——
  '纯色': 'Solid',
  '双色': 'Bicolor',
  '燕尾': 'Tuxedo',
  '虎斑': 'Tabby',
  '三花': 'Calico',
  '重点色': 'Pointed',
  '圆脸': 'Round',
  '方脸': 'Square',
  '宽脸': 'Wide',
  '狐狸': 'Fox',
  '鹅蛋': 'Oval',
  '尖耳': 'Pointed',
  '圆耳': 'Round',
  '高耳': 'Tall',
  '小耳': 'Small',
  '宽耳': 'Wide',
  '折耳': 'Fold',
  '垂耳': 'Drop',
  '椭圆': 'Almond',
  '圆瞳': 'Round',
  '竖瞳': 'Slit',
  '点瞳': 'Dot',
  '星瞳': 'Star',
  '常规': 'Straight',
  '卷尾': 'Curl',
  '蓬松': 'Plume',
  '短尾': 'Stub',

  // —— 饰品 ——
  '头顶': 'Head top',
  '脸部': 'Face',
  '颈部': 'Neck',
  '尾尖': 'Tail tip',
  '已佩戴': 'Worn',
  '全部': 'All',
  '戴上了': 'Wearing',
  '自制饰品': 'Custom stickers',
  '自制饰品戴在哪': 'Where does it go',
  '上传 PNG': 'Upload PNG',
  '处理中…': 'Processing…',
  '白底自动去掉、裁到内容边、最长边 512；图存本机，导出 .kspet 会带上。':
    'White background is removed, image cropped and capped at 512 px; stored locally and embedded in .kspet.',
  '从图库删除': 'Delete from library',
  '这个位置还没有自制饰品。': 'No custom sticker at this anchor yet.',
  '还没有自制饰品：选好位置，上传一张白底 PNG 试试。':
    'No custom stickers yet: pick an anchor and upload a white-background PNG.',
  '饰品注册失败，再试一次': "Couldn't register the sticker, try again",
  '这张图没处理成功': "Couldn't process this image",
  '本地图库删除失败，刷新后可能还在': "Couldn't delete from the library; it may come back after refresh",
  '还没戴，去下面挑一个': 'Nothing worn yet — pick one below',
  '点一下调位置': 'Click to adjust',
  '跟随': 'Follow',
  '跟随左眼': 'Follow left eye',
  '左右': 'Left/right',
  '上下': 'Up/down',
  '大小': 'Scale',
  '角度': 'Rotation',
  '归位': 'Reset',
  '取下': 'Remove',
  '内置': 'Built-in',
  '点画面上的贴纸选中': 'Click a sticker to select it',
  '拖动移动 · 顶部圆点旋转 · 右下圆点缩放 · 方向键微调':
    'Drag to move · top dot to rotate · corner dot to scale · arrow keys to nudge',
  '3D 里拖动是转视角：精确调整用下面滑杆，或切回 2D 拖手柄。':
    'In 3D, dragging orbits the view — use the sliders below, or switch to 2D for handles.',

  // —— 广场 / 模板 / 键盘 ——
  '搜名字、作者或标签…': 'Search name, author or tag…',
  '只看纯参数型': 'Parametric only',
  '广场排序': 'Plaza sort',
  '默认顺序': 'Default order',
  '名称 A→Z': 'Name A→Z',
  '我的投稿': 'My submissions',
  '捏好的猫存在本机广场里': 'Saved to this device',
  '投稿当前这只': 'Publish this cat',
  '近似': 'Close match',
  '纯参数': 'Parametric',
  '全部标签': 'All tags',
  '搜配色、风格…': 'Search color, style…',
  '键盘广场排序': 'Keyboard sort',
  '全部风格': 'All styles',
  '已换上': 'In use',
  '换上': 'Apply',
  '换上这套': 'Apply this set',
  '下载': 'Download',
  '下载 .kspet': 'Download .kspet',
  '工坊打开': 'Open in studio',
  '下载 PNG': 'Download PNG',
  '裁剪到专属小卡': 'Crop to sticker card',
  '搜索名称、简介或标签…': 'Search name, bio or tag…',
  '搜索名称、作者或标签…': 'Search name, author or tag…',
  '制作人：': 'By: ',
  '没有找到匹配的键帽配色，试试清空搜索或切换标签。': 'No matching keycap set. Try clearing the search or switching tags.',
  '删除': 'Delete',
  '请确认': 'Please confirm',
  '还没戴': 'Not worn',

  // —— 猫照 ——
  '传猫照生成': 'From a photo',
  '拖入或选择一张猫照片': 'Drop or pick a cat photo',
  '识别出整只猫的品种、毛长与配色，直接变你的桌宠；照片不出本机。首次使用需下载本地模型（约 85MB）。':
    'Detects the whole cat — breed, fur length and colors — and turns it into your desk pet. Photos never leave this machine; the local model (~85MB) downloads on first use.',
  '选择照片': 'Choose photo',
  '正在读取照片…': 'Reading photo…',
  '正在下载本地模型（首次）… ': 'Downloading local model (first time)… ',
  '模型就绪，正在识别…': 'Model ready, detecting…',
  '正在分析配色…': 'Analyzing colors…',
  '识别完成，点「应用到预览」生成你的猫': 'Done — click "Apply to preview" to create your cat',
  '已应用到实时预览，改动会同步更新': 'Applied to the live preview — tweaks update it instantly',
  '应用到预览': 'Apply to preview',
  '清除': 'Clear',
  '预览已被后续修改覆盖，仅清除了猫照面板': 'The preview has since been edited — only the photo panel was cleared',
  '识别失败': 'Detection failed',
  '模型未就绪': 'Model not ready',
  '没在这张图里找到猫，换一张正面清晰的照片试试':
    "No cat found in this photo — try a clear front-facing shot",
  '本地模型没就绪（可能没网或浏览器太旧），可以先用照片配色生成':
    "Local model unavailable (offline or browser too old) — you can still generate from photo colors",
  '仅按颜色生成': 'Colors only',
  '重新识别': 'Retry',
  '品种不太确定，可从下面挑一个更接近的': 'Breed is uncertain — pick a closer match below',
  '（不太确定）': ' (uncertain)',
  '点色块改主色，再点一次还原': 'Click a swatch to set the main color; click again to reset',
  '未知': 'Unknown',
  '换一张': 'Replace',
  '请选一张图片（JPG / PNG / WebP）': 'Pick an image (JPG / PNG / WebP)',
  '照片太大了（上限 12 MB）': 'Photo too large (12 MB max)',
  '这张图读不出来': "Couldn't read this image",
  '猫照片': 'Cat photo',
  '浏览器不支持图片处理': "This browser can't process images",

  // —— 自制饰品（accessoryMaker） ——
  '请选一张图片（PNG 最好）': 'Pick an image (PNG preferred)',
  '图片太大了（上限 4 MB）': 'Image too large (4 MB max)',
  '这张图去掉白底后是空的': 'Nothing left after removing the white background',
  '这张图太复杂了，换张小一点的试试': 'This image is too complex — try a smaller one',

  // —— 猫照 · 品种名 ——
  '家猫 · 短毛': 'Domestic shorthair',
  '家猫 · 长毛': 'Domestic longhair',
  '橘猫': 'Orange tabby',
  '狸花虎斑': 'Brown tabby',
  '三花猫': 'Calico',
  '奶牛猫': 'Tuxedo',
  '英国短毛猫': 'British shorthair',
  '美国短毛猫': 'American shorthair',
  '布偶猫': 'Ragdoll',
  '暹罗猫': 'Siamese',
  '波斯猫': 'Persian',
  '缅因猫': 'Maine coon',
  '异国短毛猫': 'Exotic shorthair',
  '苏格兰折耳猫': 'Scottish fold',
  '挪威森林猫': 'Norwegian forest cat',
  '俄罗斯蓝猫': 'Russian blue',
  '金渐层': 'Golden British',

  // —— 动作试玩 ——
  '动作试玩': 'Action trial',
  '关闭动作试玩': 'Close action trial',
  '小猫动作预览': 'Cat action preview',
  '2D 引擎实时演出': 'Live 2D engine',
  '复制链接': 'Copy link',
  '链接已复制': 'Link copied',
  '复制失败，手动拷地址栏吧': 'Copy failed — copy the address bar manually',
  '这个浏览器不给剪贴板权限': "This browser doesn't allow clipboard access",
  '♥ 已点赞 1': '♥ Liked 1',
  '♡ 点赞 0': '♡ Like 0',
  '摸摸头': 'Head pat',
  '歪头好奇': 'Curious tilt',
  '睡觉': 'Sleep',
  '打盹': 'Doze',
  '打哈欠': 'Yawn',
  '伸懒腰': 'Stretch',
  '舔毛': 'Groom',
  '踩奶': 'Knead',
  '戳鼻子': 'Boop nose',
  '跳过': 'Skip',
  '上一步': 'Back',
  '下一步': 'Next',
  '开始捏': 'Start',
  '收起': 'Collapse',
  '方案名': 'Preset name',
  '深色字符': 'Dark text',
  '随机配色': 'Random colors',
  '保存并换上': 'Save & apply',
  '自捏键鼠': 'Custom desk',
  '自捏键盘鼠标': 'Custom keyboard & mouse',
  '8 色键鼠方案，键帽、底壳、鼠标滚轮都能改。': '8-color desk set: keycaps, case and mouse wheel are all editable.',
  '按参考站的 8 色模型调，改一处预览立刻更新。': 'Built on the 8-color model; the preview updates as you edit.',
  '配色、键鼠形态、桌垫纹样、分体/腕托都能改，改一处预览立刻更新。':
    'Colors, keyboard & mouse shapes, deskmat motif, split board and wrist rest are all editable — the preview updates live.',
  '形态与配件': 'Shape & parts',
  '8 色配色': '8-color palette',
  '鼠标造型': 'Mouse shape',
  '键盘形态': 'Keyboard shape',
  '桌垫纹样': 'Deskmat motif',
  '经典': 'Classic',
  '方糖': 'Squircle',
  '圆润': 'Rounded',
  '复古': 'Retro',
  '超薄': 'Low profile',
  '经典椭圆': 'Classic oval',
  '礼物盒': 'Gift box',
  '红包': 'Red packet',
  '篮球': 'Basketball',
  '复古球': 'Retro ball',
  '饭团': 'Onigiri',
  '磁带': 'Cassette',
  '南瓜': 'Pumpkin',
  '无桌垫': 'No deskmat',
  '落雪': 'Snowfall',
  '云朵': 'Clouds',
  '花瓣': 'Petals',
  '蜂窝': 'Honeycomb',
  '圆点': 'Dots',
  '便当': 'Bento',
  '网格': 'Grid',
  '深海': 'Deep sea',
  '葡萄': 'Grape',
  '万圣': 'Halloween',
  '桌垫底色': 'Deskmat base',
  '分体键盘': 'Split keyboard',
  '腕托': 'Wrist rest',
  '上传自己的图案（桌垫背景）': 'Upload your own art (deskmat background)',
  '＋': '+',
  '点击选择图片，或拖到这里': 'Click to choose an image, or drag it here',
  'PNG / JPG / WEBP · 自动铺满桌垫，可随时清除': 'PNG / JPG / WEBP · tiled across the mat, removable anytime',
  '清除图案': 'Clear art',
  '上传 PNG 做饰品': 'Upload a PNG sticker',
  '点击选择，或把白底图片拖到这里': 'Click to choose, or drop a white-background image here',
  '图片太大了（上限 8 MB）': 'Image too large (8 MB max)',
  '读取图片失败': 'Failed to read image',
  '这张图片没法解析': 'This image could not be decoded',
  '制作：你 · 自捏键鼠': 'By: you · custom desk',
  '制作：KeyShiba · 内置配色': 'By: KeyShiba · built-in',
  '投稿走 GitHub 审核，通过后才会上架广场': 'Submissions go through GitHub review before appearing in the plaza',
  '点画面上的贴纸选中：拖动移动 · 顶部圆点旋转 · 右下圆点缩放 · 方向键微调':
    'Click a sticker to select: drag to move · top dot to rotate · bottom-right dot to scale · arrow keys to nudge',

  // —— 投稿包 ——
  '投稿包': 'Submission pack',
  '打包当前这只猫，得到一份可直接分享的 .zip：`.kspet` + `meta.json` + 预览图 + 说明。':
    'Bundle this cat into a shareable .zip: `.kspet`, `meta.json`, preview and README.',
  '下载投稿包': 'Download pack',
  '包含内容': 'What is inside',
  '怎么投稿': 'How to submit',
  '打包失败': 'Packaging failed',
  '投稿包下载好了': 'Pack downloaded',
  '还没有预览图：窗口最小化时画布不重绘，恢复后再打包即可。':
    'No preview image: the canvas does not redraw while minimized — retry after restoring the window.',
  '自制饰品较大时，包会跟着变大；单张 PNG 上限 700 KB。':
    'Custom stickers make the pack bigger; each PNG is capped at 700 KB.',
  '打包当前这只 · 生成可分享的 .zip': 'Bundle this cat into a shareable .zip',
  '预览图': 'Preview',
  '有': 'Yes',
  '没有': 'No',
  '点下面的按钮，下载一份 .zip。': 'Click the button below to download a .zip.',
  '里面是 `.kspet`（换装）、`meta.json`（卡片信息）、`README.txt`，有预览图时还会带 `preview.png`。':
    'Inside: `.kspet` (the cat), `meta.json` (card info), `README.txt`, plus `preview.png` when available.',
  '把 zip 发到社区仓库或直接发给朋友，对方拖 `.kspet` 进宠物窗口就能用。':
    'Share the zip with the community repo or a friend — they just drag the `.kspet` into the pet window.',

  // —— 画板 / 拆件 / 骨架 ——
  '头与脸': 'Head & face',
  '左眼': 'Left eye',
  '右眼': 'Right eye',
  '左耳': 'Left ear',
  '右耳': 'Right ear',
  '后腿': 'Hind legs',
  '左臂': 'Left arm',
  '右臂': 'Right arm',
  '爪与尾': 'Paws & tail',
  '左爪': 'Left paw',
  '右爪': 'Right paw',
  '铅笔': 'Pencil',
  '毛笔': 'Brush',
  '柔边': 'Soft',
  '喷枪': 'Airbrush',
  '涂抹': 'Smudge',
  '橡皮': 'Eraser',
  '填色': 'Fill',
  '吸管': 'Eyedropper',
  '拆件画板': 'Parts canvas',
  '部位': 'Part',
  '12 块': '12 parts',
  '左右对称': 'Mirror',
  '已撤销': 'Undone',
  '已重做': 'Redone',
  '铺皮肤底色': 'Fill skin base',
  '已按当前毛色铺底': 'Base filled with current fur',
  '导入图片到当前图层': 'Import image to layer',
  '导入图片': 'Import image',
  '图层放不下这张图了': 'No room for this image',
  '这张图片读不出来': "Couldn't read this image",
  '画笔颜色': 'Brush color',
  '浮动图片': 'Floating image',
  '浮动图片缩放': 'Floating scale',
  '浮动图片旋转': 'Floating rotation',
  '已去掉相近底色': 'Similar background removed',
  '贴到图层': 'Stamp to layer',
  '已贴到图层': 'Stamped onto layer',
  '取消浮动图片': 'Cancel floating image',
  '已取消': 'Cancelled',
  '缩小': 'Zoom out',
  '恢复适应大小': 'Fit to view',
  '放大': 'Zoom in',
  '图层': 'Layers',
  '新建图层': 'New layer',
  '复制图层': 'Duplicate layer',
  '上移一层': 'Move up',
  '下移一层': 'Move down',
  '向下合并': 'Merge down',
  '删除图层': 'Delete layer',
  '最底层没法再合并': "Bottom layer can't merge",
  '不透明度': 'Opacity',
  '修改不透明度': 'Change opacity',
  '混合': 'Blend',
  '剪贴': 'Clip',
  '最底层不能剪贴': "Bottom layer can't clip",
  '锁透明': 'Lock alpha',
  '清空本层': 'Clear layer',
  '填好一块': 'Fill a part',
  '隐藏图层': 'Hide layer',
  '显示图层': 'Show layer',
  '图层名': 'Layer name',
  '剪': 'Clip',
  '锁': 'Lock',
  '混': 'Blend',
  '头部': 'Head',
  '拆件舞台': 'Parts stage',
  '拆开看': 'Exploded view',
  '点任意一块，进画板单独改；改完回来自动刷新': 'Click a part to edit it in Paint; changes refresh here automatically',
  '打开画板': 'Open Paint',
  '12 块部位 · 贴图只影响对应块，其他块保持原样':
    '12 parts · a texture only affects its own part, the rest stay as-is',
  '12 块部位 · 当前显示底色；叠色 / 画板精修只改选中的块':
    '12 parts · showing base colors; tint and Paint only change the selected part',
  '左转': 'Turn left',
  '正脸': 'Front',
  '右转': 'Turn right',
  '拖小猫身上的橙点改比例': 'Drag the orange handles to change proportions',
  '恢复默认体型': 'Reset body',
  '三视图和预览用同一套贴图，转头时花纹错位一眼就能看出来。':
    'The three views share the same textures as the preview, so misaligned patterns show up immediately when the head turns.',
  '这个浏览器不支持本地投稿库': "This browser doesn't support the local submission library",
  '打不开本地投稿库': "Couldn't open the local submission library",
  '本地投稿库读写失败': 'Local submission library read/write failed',
  '耳尖': 'Ear tip',
  '耳长': 'Ear length',
  '正常': 'Normal',
  '正片叠底': 'Multiply',
  '滤色': 'Screen',
  '叠加': 'Overlay',
  '匿名铲屎官': 'Anonymous',
  'by 匿名铲屎官': 'by anonymous',
  '3D 预览没启动起来，先用 2D 继续捏': "3D preview didn't start — sticking with 2D",
  '换了一只，喜欢就留下': 'New cat — keep it if you like',
  '保存好了，把文件拖进宠物窗口就能用': 'Saved — drag the file into the pet window',
  '保存失败，请重试': 'Save failed, try again',
  '投稿好了，去「广场」看看': 'Published — check the Plaza',
  '投稿包已下载，表单已打开：把 zip 拖进附件提交即可': 'Pack downloaded and form opened — attach the zip to submit',
  '配饰投稿包已下载，表单已打开：把 zip 拖进附件提交即可': 'Accessory pack downloaded and form opened — attach the zip to submit',
  '键鼠投稿包已下载，表单已打开：把 zip 拖进附件提交即可': 'Desk pack downloaded and form opened — attach the zip to submit',
  '投稿失败，请重试': 'Publish failed, try again',
  'JSON 已复制，可直接粘给 AI 客户端': 'JSON copied — paste it into your AI client',
  'MCP 提示词已复制，粘给 AI 客户端即可继续微调': 'MCP prompt copied — paste it into your AI client to keep tuning',
  '复制失败，请用「保存」导出 .kspet': 'Copy failed — use Save to export .kspet',
  '复制失败，请重试': 'Copy failed, try again',
  '未检测到桌面端，已复制 JSON；在设置 → 皮肤里导入即可':
    'Desktop app not detected — JSON copied; import it under Settings → Skin',
  '未检测到桌面端，已复制 JSON；请在桌面菜单打开宠物工坊后再点「上桌」':
    'Desktop app not detected — JSON copied; open Pet Studio from the desktop menu, then tap Apply',
  '文件太大了（上限 8 MB）': 'File too large (8 MB max)',
  '读取文件失败': "Couldn't read the file",
  '已经恢复成素胚': 'Back to a plain base',
  '体型回到默认了': 'Body reset to default',
  '这条投稿读不了': "Couldn't read this submission",
  '还没有投稿。捏完点右上角「投稿当前这只」，广场里就会多一张自己的卡。':
    'No submissions yet. When done, click “Publish this cat” and your card appears in the Plaza.',

  // —— 新手引导 ——
  '先看左边': 'Start on the left',
  '毛色、花纹、脸型、画板、广场都在侧栏；分组标题点一下能收起。':
    'Fur, pattern, shape, paint and the plaza live in the sidebar; click a group title to collapse it.',
  '整只猫拆成 12 块摆开，点哪块就改哪块，改完回来自动刷新。':
    'The cat splits into 12 parts — click one to edit, changes refresh here automatically.',
  '逐块上色、图层、对称、导图片；饰品也能在画面上拖着调位置和角度。':
    'Paint part by part with layers, mirror and image import; accessories can be dragged right on the canvas.',
  '拖小猫身上的橙点改比例，右边三视图能查转头接缝。':
    'Drag the orange handles to change proportions; the three views reveal head-turn seams.',
  '预览': 'Preview',
  '点小猫、摸头、敲键盘，它都会回应。': 'Tap the cat, pet its head or type — it reacts.',
  '2D / 3D': '2D / 3D',
  '一键切换视角，3D 里还能拖着转一圈。': 'Switch views in one click; in 3D you can drag to orbit.',
  '一键切换视角，3D 里还能拖着转一圈；耳朵、尾巴等显式部位色不会被重点色盖掉。':
    'Switch views in one click and orbit in 3D; explicit part colors such as ears and tail stay visible over point-color shading.',
  '复制 JSON / MCP': 'Copy JSON / MCP',
  '复制 JSON 或 MCP 提示词，交给 AI 客户端继续微调这只猫。':
    'Copy the JSON or MCP prompt and let an AI client keep fine-tuning this cat.',
  '保存与投稿': 'Save & publish',
  '保存成 .kspet 拖到桌面宠物即可换上；想放到广场就点侧栏「投稿」。':
    'Save as .kspet and drop it onto the desktop pet to use it; use Publish in the sidebar to share it.',

  // —— 拆件舞台快捷美化 ——
  '点一块选中，直接叠色 / 清空，再进画板精修': 'Pick a part to tint or clear it, or open Paint for fine details',
  '点任意部位进编辑，直接画 / 叠色 / 清空': 'Click any part to edit — draw, tint or clear it',
  '叠色': 'Tint',
  '强度': 'Strength',
  '叠上颜色': 'Apply tint',
  '清空这块': 'Clear part',
  '画板精修': 'Fine-tune in Paint',
  '当前': 'Selected',
  '图层放不下了': 'No room for another layer',
  '已叠上一遍颜色': 'Tint applied',
  '这块已清空': 'Part cleared',
  '这块已恢复原样': 'Part restored',
  '← 返回拆件': '← Back to parts',
  '完整画板': 'Full canvas',
  '身体组件': 'Body parts',
  '点任意部位直接画 · 虚线表示部位之间的连接': 'Click any part to draw · dashed lines show how parts connect',
  '收起提示': 'Dismiss tip',
  '画笔': 'Pen',
  '颜色': 'Color',
  '笔尖': 'Nib',
  '浓淡': 'Opacity',
  '+ 导入图片': '+ Import image',
  '在透明纸上直接画；改动只影响这一块，返回后总览和预览同步刷新':
    'Draw on the transparent sheet; changes stay on this part and refresh here and in the preview',
  '12 块部位 · 部位贴图只影响自己那块，其他块保持原样':
    '12 parts · each texture affects only its own part',
  '图片已铺到这一块': 'Image placed on this part',
  '左手臂': 'Left arm',
  '右手臂': 'Right arm',
  '坐姿后爪': 'Sitting hind paws',
  '左后爪': 'Left hind paw',
  '右后爪': 'Right hind paw',
  '清空整组': 'Clear group',

  // —— 桌面使用指南（左栏引导） ——
  '桌面使用指南': 'Desktop guide',
  '从桌面菜单打开网页版工坊，捏好保存 .kspet，拖到桌面宠物即可换上。':
    'Open the web studio from the desktop menu, craft your cat, save a .kspet and drop it onto the desktop pet to use it.',
  '1 · 从桌面菜单进入': '1 · Open from the desktop menu',
  '在桌面宠物上右键打开菜单 →「伙伴 / 造型工坊」→「打开宠物工坊」；系统浏览器会打开网页版工坊。':
    'Right-click the desktop pet → Looks / Style Studio → Open Pet Studio. The web studio opens in your browser.',
  '去捏猫': 'Craft a cat',
  '2 · 捏好这只猫': '2 · Craft your cat',
  '用模板、毛色、拆件和画板调外观；饰品与键鼠配色可以先在这里配好，再一起保存进 .kspet。':
    'Use templates, fur colors, Parts and Paint to shape the look; accessories and keyboard/mouse colors can be prepared here too and saved into the .kspet.',
  '去精修': 'Fine-tune now',
  '3 · 保存 .kspet 上桌': '3 · Save a .kspet to apply',
  '顶栏「保存」导出 .kspet 文件，把它拖到桌面宠物身上，宠物、部位贴图与键鼠配色会一起换上。':
    'Save in the top bar exports a .kspet file — drop it onto the desktop pet to apply the cat, its part textures and keyboard/mouse colors in one go.',
  '4 · 复制 JSON / MCP': '4 · Copy JSON / MCP',
  '复制 JSON 可交给 AI 继续改；复制 MCP 提示词可让智能客户端按你的描述微调这只猫。':
    'Copy JSON to keep editing with AI, or copy the MCP prompt so a smart client can fine-tune this cat from your description.',
  '5 · 删除与清理': '5 · Delete & cleanup',
  '在桌面菜单删除宠物时，随它带入的自定义键鼠主题会在没有其他猫引用时一起清理，设置回到经典配色。':
    'When you delete a pet from the desktop menu, the custom keyboard/mouse theme it brought is removed once no other pet uses it, and settings return to Classic.',
  '6 · 更多手册': '6 · More manuals',
  '右上角「新手引导」可重播操作 tour；「产品介绍与使用手册」下拉可下载中英文 PDF。':
    'Replay the guided tour from the top-right button, or download the Chinese/English PDF from About & user manual.',

  // —— 投稿 / 捏猫 / 捏饰品 / 键盘 指南（左栏引导） ——
  '投稿指南': 'Submit guide',
  '宠物、配饰、键鼠分开投稿、分开审核、分开上架：宠物进皮肤广场，配饰进饰品广场，键鼠进键盘广场，互不打包。':
    'Pets, accessories and keyboards are submitted, reviewed and published separately: pets to the Skin Plaza, accessories to the Accessories Plaza, keyboards to the Keyboard Plaza.',
  '顶栏填「名字」「作者」，模板选底子再调毛色/花纹/脸型/眼睛/尾巴。':
    'Fill Name and Author up top, pick a template, then tune fur, pattern, face, eyes and tail.',
  '2 · 宠物投稿': '2 · Publish the pet',
  '想上架宠物：进「投稿包」填简介，下载 zip 后点「投稿到广场」，把 zip 拖进附件提交；通过后进皮肤广场。':
    'To publish a pet: open Submission Pack, add an intro, download the zip, then click Submit to plaza and attach it; approved pets land in the Skin Plaza.',
  '3 · 配饰单独投稿': '3 · Publish the accessory separately',
  '想上架配饰：在「饰品 → 自制饰品」里点这件饰品的「投稿」，下载配饰 zip 并在配饰表单里提交；单独审核，只进饰品广场。':
    'To publish an accessory: in Accessories → My accessories, click Submit on that item, download its zip and use the accessory form; it is reviewed separately and only listed in the Accessories Plaza.',
  '去饰品广场': 'Go to accessories plaza',
  '4 · 键鼠单独投稿': '4 · Publish the keyboard set separately',
  '想上架键鼠：在「键盘 → 自捏键鼠」编辑器点「投稿这套」，下载键鼠 zip 并在键鼠表单里提交；单独审核，只进键盘广场。':
    'To publish a keyboard set: in Keyboards → Desk craft, click Submit this set, download its zip and use the keyboard form; it is reviewed separately and only listed in the Keyboard Plaza.',
  '5 · 追踪审核': '5 · Track review',
  '捏完就能分享：本地自己用走「保存」，想上架广场走「投稿」，三步就能提审。':
    'Ready to share? Use Save for local play, or Publish to send it to the plaza — three steps to review.',
  '1 · 捏猫并取名字': '1 · Create & name your cat',
  '顶栏填「名字」「作者」，模板选底子再调毛色/花纹/脸型/眼睛/尾巴；饰品和键盘配色也能一起带上。':
    'Fill Name and Author up top, pick a template, then tune fur, pattern, face, eyes and tail; accessories and keyboard colors come along too.',
  '去挑模板': 'Pick a template',
  '2 · 本地先用 / 打包': '2 · Use locally / bundle',
  '只想自己玩：点顶栏「保存」下载 .kspet，拖进宠物窗口即可。想投稿：进「投稿包」页填简介并下载 zip。':
    'Just for yourself: click Save to download a .kspet and drop it into the pet window. To submit: open the Submission pack tab, add a description and download the zip.',
  '打开投稿包': 'Open pack',
  '3 · 提交到 GitHub': '3 · Submit on GitHub',
  '点「投稿到广场」会打开投稿表单并填好作品信息，把刚下载的 zip 拖进附件提交即可（需 GitHub 登录）。':
    'Publish to plaza opens a prefilled form — drop the zip you just downloaded into the attachment and submit (GitHub sign-in required).',
  '去投稿': 'Submit now',
  '三种投稿提交后，在「我的投稿」点顶部「贴回投稿 Issue 链接」（或卡片上的同名按钮）粘贴各自的 Issue 链接，即可分别查看待审核 / 已通过 / 已上架。':
    'After submitting any of the three, open My submissions and click Paste your Issue link at the top (or the same button on a card). Each one shows Pending / Approved / Published separately.',
  '4 · 追踪审核': '4 · Track review',
  '审核由管理员在 GitHub 处理，通过后上架广场。提交后把 Issue 链接贴回广场「我的投稿」，就能随时看进度。':
    'Admins review on GitHub and approved cats appear in the plaza. Paste your Issue link into My submissions to check progress anytime.',
  '审核由管理员在 GitHub 处理，通过后上架广场。提交后把 Issue 链接贴回侧栏「我的投稿」，就能随时看进度。':
    'Admins review on GitHub and approved cats appear in the plaza. Paste your Issue link into My submissions in the sidebar to check progress anytime.',
  '看我的投稿': 'My submissions',
  '捏猫指南': 'Cat guide',
  '这里每一步都会直接跳到对应工具，边看边改。': 'Each step jumps straight to its tool — follow along and edit as you go.',
  '1 · 选一个底子': '1 · Pick a base',
  '模板页有 5 只内置角色和社区作品，点卡片就把它的外观载入。':
    'Templates has 5 built-in characters plus community works; click a card to load its look.',
  '去模板页': 'Go to templates',
  '2 · 调毛色与花纹': '2 · Fur & pattern',
  '「毛色」改主色/耳朵/五官，「花纹」改斑块和条纹，「脸型」「眼睛」「尾巴」继续细分。':
    'Fur changes base, ears and face; Pattern does patches and stripes; Shape, Eyes and Tail fine-tune the rest.',
  '去调花纹': 'Edit pattern',
  '3 · 调骨架': '3 · Adjust the rig',
  '「骨架」里拖手柄改比例，还能转头看三视图；捏完别忘点撤销可回退。':
    'Rig lets you drag handles for proportions and turn the head for three views; Undo is always there.',
  '去调骨架': 'Edit rig',
  '4 · 精修部位': '4 · Fine-tune parts',
  '「拆件」把猫拆成 12 块，点一块直接用画笔/填色/吸管改；「画板」有完整图层。':
    'Parts splits the cat into 12 pieces — click one to paint, fill or eyedropper; Paint has full layers.',
  '去拆件': 'Open parts',
  '5 · 保存': '5 · Save',
  '顶栏「保存」导出 .kspet；下次用侧栏「导入」就能原样带回来。':
    'Save exports a .kspet; Import in the sidebar brings it back exactly as it was.',
  '去打包': 'Bundle it',
  '捏饰品指南': 'Accessory guide',
  '4 · 投稿配饰': '4 · Publish the accessory',
  '想分享就走配饰独立投稿：在「自制饰品」里点这件饰品的「投稿」，下载 zip 并在打开的表单里提交；通过后进饰品广场（与宠物分开审核）。':
    'To share, use the separate accessory track: click Submit on your own item in My accessories, download the zip and submit it in the form that opens; approved items land in the Accessories Plaza (reviewed separately from pets).',
  '不用建模：一张白底 PNG 就能做成可爱饰品。': 'No modeling needed: a white-background PNG makes a cute accessory.',
  '1 · 进饰品页': '1 · Open accessories',
  '侧栏「饰品」里有四个挂点：头顶、脸部、颈部、尾尖；先选要戴的位置。':
    'Accessories in the sidebar has four anchors: head top, face, neck and tail tip — pick where it goes first.',
  '去饰品页': 'Go to accessories',
  '2 · 试戴现成的': '2 · Try some on',
  '点卡片试戴 / 再点取下；选中后拖动手柄可以旋转、缩放、微调位置。':
    'Click a card to wear it, click again to remove; drag handles to rotate, scale and nudge once worn.',
  '去试戴': 'Try on',
  '3 · 上传白底 PNG': '3 · Upload a PNG',
  '在「自制饰品」区选挂点后上传 PNG，工具会自动去底并加进图库。':
    'In Custom stickers, pick an anchor and upload a PNG — the background is removed and it joins your library.',
  '去上传': 'Upload now',
  '4 · 一起打包': '4 · Bundle together',
  '自捏饰品会跟着这只猫写进投稿包和 .kspet，可以分享给别人。':
    'Custom stickers are written into the pack and .kspet with this cat, ready to share.',
  '键盘广场': 'Keyboard plaza',
  '4 · 自捏键鼠': '4 · Desk craft',
  '「自捏键鼠」编辑器里除配色/桌垫/分体外，还能加灯光效果（敲击亮起、彩虹打字机、极光涟漪、灯串、霓虹、气泡/花瓣、粒子爆发）和亚克力立牌。':
    'In the Desk craft editor, beyond colors / desk mat / split layout, you can add lighting effects (press glow, rainbow typewriter, aurora ripple, LED string, neon, floating bubbles / petals, typing burst) and an acrylic standee.',
  '5 · 投稿键鼠': '5 · Publish the keyboard set',
  '想分享就走键鼠独立投稿：在「自捏键鼠」编辑器点「投稿这套」，下载 zip 并在打开的表单里提交；通过后进键盘广场（与宠物分开审核）。':
    'To share, use the separate keyboard track: click Submit this set in the Desk craft editor, download the zip and submit it in the form that opens; approved sets land in the Keyboard Plaza (reviewed separately from pets).',
  '键盘广场指南': 'Keyboard plaza guide',
  '挑一套键帽和鼠标配色，猫会在键盘后面一起展示。': 'Pick a keycap and mouse color set — your cat shows up behind the keyboard too.',
  '1 · 逛键盘广场': '1 · Browse the plaza',
  '侧栏「键盘」进来，卡片上有键盘大图、配色、标签和「换上这套」。':
    'Keyboards in the sidebar: cards show a large keyboard, colors, tags and Apply.',
  '去键盘广场': 'Go to keyboards',
  '2 · 搜一搜、筛一筛': '2 · Search & filter',
  '顶部搜索名字/简介/标签，胶囊按标签筛，排序还能让「已换上优先」。':
    'Search name/description/tag up top, filter with tag pills, and sort by In use first.',
  '去筛选': 'Filter now',
  '3 · 看它敲键盘': '3 · Watch it type',
  '预览区「试玩」能看它敲键盘的 9 个动作，配色会跟着换。':
    'Try in the preview shows 9 typing actions, with matching colors.',
  '回键盘广场': 'Back to plaza',
  '4 · 打包分享': '4 · Bundle & share',
  '键盘配色会写进投稿包；保存 .kspet 时也会把当前键盘主题一起带上。':
    'Keyboard colors go into the pack and .kspet saves carry the current theme too.',

  // —— 捏键鼠指南 ——
  '捏键鼠指南': 'Custom desk guide',
  '键盘鼠标不只是配色：造型、桌垫、分体、腕托、自己的图片都能捏，改一处预览立刻更新。':
    'A desk set is more than colors: shape, deskmat, split board, wrist rest and your own art — the preview updates live.',
  '1 · 打开自捏编辑器': '1 · Open the editor',
  '侧栏「键盘」进键盘广场，点顶部「自捏键鼠」展开编辑器；右侧大图是实时预览。':
    'Open Keyboards in the sidebar, then click Custom desk up top; the big image is a live preview.',
  '2 · 调 8 色与字符': '2 · Edit the 8 colors',
  '底壳、定位板、键帽、强调键、鼠标外壳/描边、滚轮逐改；「深色字符」切换键帽字色。':
    'Tune case, plate, keycaps, accent, mouse shell/outline and wheel; Dark text toggles the legends.',
  '去调色': 'Edit colors',
  '3 · 换键鼠形态': '3 · Change desk shapes',
  '「形态与配件」里鼠标有 8 种造型（椭圆、礼物盒、红包、篮球、复古球、饭团、磁带、南瓜），键盘另有 5 种外壳形态（经典、方糖、圆润、复古、超薄）——改的是轮廓，不只是颜色。':
    'Shape & parts has 8 mouse shapes (oval, gift box, red packet, basketball, retro ball, onigiri, cassette, pumpkin) and 5 keyboard case shapes (classic, squircle, rounded, retro, low profile) — these change the outline, not just the colors.',
  '去换造型': 'Change shape',
  '4 · 玩桌垫纹样': '4 · Play with deskmats',
  '10 种程序化纹样任选，或选「无桌垫」；桌垫底色单独调，纹样配色跟着你的强调键走。':
    'Pick from 10 procedural motifs or No deskmat; set the base color separately, motif colors follow your accent.',
  '去挑桌垫': 'Pick a mat',
  '5 · 分体键盘与腕托': '5 · Split board & wrist rest',
  '勾「分体键盘」变左右分体 + 螺旋线，勾「腕托」加同色托板，2D/3D 都同步。':
    'Tick Split keyboard for a split board with a coiled cable, or Wrist rest for a matching pad — both work in 2D and 3D.',
  '去试试': 'Try it',
  '6 · 上传自己的图片': '6 · Upload your own image',
  '在「上传自己的图案」里点选或拖进 PNG/JPG/WEBP，会铺满桌垫背景；点「清除图案」还原。':
    'In Upload your own art, pick or drop a PNG/JPG/WEBP to cover the mat; click Clear art to reset.',
  '7 · 保存并换上': '7 · Save & apply',
  '7 · 保存并投稿': '7 · Save & publish',
  '去保存 / 投稿': 'Save / publish',
  '取个方案名点「保存并换上」进本机图库；想上架就点「投稿这套」，走键鼠独立审核、进键盘广场。':
    'Name the set and click Save & apply to add it to your local library; to publish it, click Submit this set for separate review and listing in the Keyboard Plaza.',
  '取个方案名点「保存并换上」，进本机图库；想分享就走投稿包，键盘主题会一起带上。':
    'Name it and click Save & apply to add it to your library; bundle it to share, the theme travels along.',

  // —— 投稿包 / 我的投稿（阶段一、三新增） ——
  '一句话简介（投稿卡片上显示）': 'One-line intro (shown on the card)',
  '例如：粉白软萌三花配浅蓝瞳，支持二创改花斑': 'e.g. Soft pink-and-white calico with blue eyes, remix friendly',
  '点「下载投稿包」，里面是 .kspet（换装）、meta.json（卡片信息）、README.txt，有预览图还会带 preview.png。':
    'Click Download pack: .kspet (outfit), meta.json (card info), README.txt, plus preview.png when available.',
  '点「投稿到广场」会打开 GitHub 投稿表单并把作品信息填好——把刚下载的 zip 拖进表单附件，提交即可。':
    'Publish to plaza opens a prefilled GitHub form — drop the zip into the attachment and submit.',
  '想自己先用：点顶栏「保存」下载 .kspet，拖进宠物窗口就能换装；投稿走线上审核，不影响本地使用。':
    'For local use: Save downloads a .kspet — drop it into the pet window. Submission is reviewed online and never affects local use.',
  '① 下载投稿包': '① Download pack',
  '② 投稿到广场': '② Submit to plaza',
  '投稿表单已打开：把 zip 拖进附件后提交，提交后把 Issue 链接贴回「我的投稿」即可追踪':
    'Form opened: attach the zip and submit, then paste the Issue link into My submissions to track it',
  '自制饰品较大时，包会跟着变大；单张 PNG 上限 700 KB。投稿需 GitHub 登录，审核通过后才会上架广场。':
    'Custom stickers make the pack bigger; each PNG is capped at 700 KB. Submission needs GitHub sign-in, and cats go live only after review.',
  '还没有投稿。捏完后在「投稿包」页下载 zip、点「投稿到广场」，审核通过就会上架广场。':
    'No submissions yet. When done, download the zip on the Submission pack tab and click Submit to plaza — approved cats appear in the plaza.',
  '已提交 · 等待管理员审核': 'Submitted · awaiting admin review',
  '已记录 · 尚未提交到 GitHub': 'Saved locally · not submitted to GitHub',
  '尚未提交': 'Not submitted yet',
  '审核中': 'In review',
  '已通过': 'Approved',
  '已上架': 'Published',
  '已关闭': 'Closed',
  '已提交': 'Submitted',
  '九宫格': 'Grid view',
  '列表': 'List view',
  '取消': 'Cancel',
  '更多': 'More',
  '更多工具': 'More tools',
  '查看审核进度 ↗': 'Check review status ↗',
  '贴回投稿 Issue 链接': 'Paste your Issue link',
  '粘贴 Issue 链接后，这里会显示待审核 / 已通过 / 已上架': 'Paste an Issue link to see Pending / Approved / Published here',
  '只追踪状态': 'Status only',
  '正在读取 Issue…': 'Loading Issue…',
  '已加入追踪：': 'Tracking added: ',
  '读取 Issue 失败，仍已按链接加入追踪': 'Could not load Issue details; tracking by link anyway',
  '绑定': 'Bind',
  '请填 GitHub Issue 链接': 'Enter a GitHub Issue link',
  '已绑定，点「查看审核进度」就能打开': 'Linked — click Check review status to open it',
  '正在读取审核状态…': 'Checking review status…',
  '审核通过 · 即将上架': 'Approved · going live soon',
  '已上架广场 · 可在广场找到': 'Published · find it in the plaza',
  '已关闭 · 未上架': 'Closed · not published',
  '已提交 · 打开链接查看审核进度': 'Submitted · open the link for review progress',
  '刷新状态': 'Refresh status',
  '本机投稿 · 追踪 GitHub 审核': 'Local submissions · track GitHub review',
  '只显示当前浏览器保存的投稿，其他用户看不到': 'Only submissions saved in this browser — nobody else can see them',
  '全部投稿（管理员视图）': 'All submissions (admin view)',
  '来自 GitHub 公开 Issue，状态与审核标签同步': 'From public GitHub Issues, synced with review labels',
  '刷新列表': 'Refresh list',
  '正在读取全部投稿…': 'Loading all submissions…',
  '没有找到 GitHub 投稿 Issue': 'No GitHub submission issues found',
  '打开 GitHub Issue ↗': 'Open GitHub Issue ↗',
  '条评论': 'comments',
  '读取失败：': 'Load failed: ',

  // —— 右上角产品介绍 / 手册下拉 ——
  '产品介绍与使用手册': 'About & user manual',
  '开源透明的桌面打字伙伴：陪你打字、摸头、敲键盘，也能捏成你喜欢的样子。手册用截图讲解每项功能，并附「从捏猫到投稿」的完整示例。':
    'An open-source, transparent desktop typing companion: it keeps you company while you type, reacts to pets and taps the keyboard, and can be reshaped however you like. The illustrated manual covers every feature with screenshots and a full walkthrough from crafting a cat to publishing it.',
  '开源透明的桌面打字伙伴：陪你打字、摸头、敲键盘，也能捏成你喜欢的样子。桌面菜单的「打开宠物工坊」会在浏览器里打开本工坊；捏好后点「保存」下载 .kspet，拖到桌面宠物身上即可使用；手册用截图讲解每项功能，并附从捏猫到投稿的完整示例。':
    'An open-source, transparent desktop typing companion: it keeps you company while you type, reacts to pets and taps the keyboard, and can be reshaped however you like. "Open Pet Studio" in the desktop menu opens this studio in your browser; click Save to download a .kspet file and drop it onto the desktop pet to use it. The illustrated manual covers every feature with screenshots and a full walkthrough from crafting a cat to publishing it.',
  '中文图文手册': 'Chinese illustrated manual',
  'PDF · 点击下载': 'PDF · click to download',
  'English Manual': 'English Manual',
  'PDF · click to download': 'PDF · click to download',
  '扫码加入 QQ 交流群': 'Scan to join the QQ community',
  'QQ 交流群': 'QQ community',
  '群号：1125459178': 'Group ID: 1125459178',
  '扫码或搜群号加入': 'Scan or search the group ID',

  // —— 支持作者 ——
  '支持作者创作': 'Support the author',
  '关闭支持作者': 'Close support dialog',
  '如果 KeyShiba 陪你写过代码、打过卡，欢迎扫码支持。': 'If KeyShiba has kept you company while coding or working, scan to support.',
  '微信扫码 · 金额随意 · 感谢每一位铲屎官': 'Scan with WeChat · any amount · thanks for being here',

  // —— 动态面板高频补充：页签 / 副标题 / 标签胶囊 / 卡片 / 参考工具 / 标题 ——
  '键帽配色 · 搜索筛选 · 点一下换上': 'Keycap colors · search & filter · click to apply',
  '皮肤广场': 'Skin plaza',
  '饰品广场': 'Accessory plaza',
  '键鼠广场': 'Keyboard & mouse plaza',
  '参考工具': 'Reference tools',
  '宠物工坊 · KeyShiba': 'Pet Studio · KeyShiba',
  '日常': 'Everyday',
  '节日': 'Festive',
  '暗色': 'Dark',
  '可改': 'Editable',
  '自捏': 'Custom',
  '键鼠': 'Keyboard & mouse',
  '红色': 'Red',
  '粉色': 'Pink',
  '绿色': 'Green',
  '米色': 'Beige',
  '蓝紫': 'Blue-purple',
  '金色': 'Gold',
  '已换上优先': 'In use first',
  '键鼠方案名': 'Desk preset name',
  '我的键鼠配色': 'My desk colors',
  '定位板': 'Plate',
  '键盘底壳': 'Keyboard case',
  '强调键': 'Accent key',
  '键帽': 'Keycaps',
  '鼠标外壳': 'Mouse shell',
  '鼠标描边': 'Mouse outline',
  '滚轮': 'Scroll wheel',
  '键帽使用深色字符': 'Dark keycap legends',
  '（未填写）': '(not filled in)',
  '导入的键鼠配色': 'Imported desk colors',
  '我的小猫': 'My cat',
  '切换到中文': 'Switch to Chinese',
  '中': 'ZH',
  '下载失败，请重试': 'Download failed, try again',
  '这个宠物文件读不了': "Couldn't read this pet file",
  '投稿表单已打开：把 zip 拖进附件提交，再把 Issue 链接贴回「我的投稿」追踪审核':
    'Form opened: attach the zip and submit, then paste the Issue link into My submissions to track review',

  // 键盘广场内置卡片的名称与描述（translateDom 以中文原文为 key）
  '原味黑白': 'Classic B&W',
  '黑白键帽配白色鼠标，最耐看的一套': 'Black-and-white keycaps with a white mouse — a timeless set',
  '圣诞诺埃尔': 'Christmas Noël',
  '奶白键帽 + 正红修饰，礼物盒鼠标': 'Cream keycaps with red accents and a gift-box mouse',
  '万圣夜': 'Halloween',
  '南瓜鼠标配蛛网桌垫': 'Pumpkin mouse on a cobweb mat',
  '新春红包': 'Lucky red packet',
  '红金键帽，红包造型鼠标': 'Red-and-gold keycaps with a red-packet mouse',
  '复古 9009': 'Retro 9009',
  '米灰键帽 + 复古球鼠标': 'Beige-gray keycaps with a retro ball mouse',
  '便当配色，饭团鼠标': 'Bento colors with an onigiri mouse',
  '葡萄汽水': 'Grape soda',
  '蓝紫渐变，磁带鼠标': 'Blue-purple gradient with a cassette mouse',
  '深渊': 'Abyss',
  '深海蓝黑，深色桌垫': 'Deep blue-black with a dark deskmat',
  '黑金撞色，篮球鼠标': 'Black-and-gold contrast with a basketball mouse',
  '粉白键帽 + 玫瑰点缀': 'Pink-and-white keycaps with rose accents',
};

/** 带变量、没法逐字命中的句子：`{0}` 这类占位按顺序替换。 */
const PATTERNS: { re: RegExp; en: string }[] = [
  { re: /^带进来 (\d+) 张手绘贴图，可以去画板接着改$/, en: 'Brought in {0} painted textures — continue in Paint' },
  { re: /^调一调 · (.+)$/, en: 'Tune · {0}' },
  { re: /^饰品(.+)$/, en: 'Accessory: {0}' },
  { re: /^换上键盘「(.+)」$/, en: 'Apply keyboard “{0}”' },
  { re: /^键盘换成「(.+)」了$/, en: 'Keyboard switched to “{0}”' },
  { re: /^换成「(.+)」了，接着调就行$/, en: 'Now “{0}” — keep tuning' },
  { re: /^已载入「(.+)」$/, en: 'Loaded “{0}”' },
  { re: /^应用「(.+)」$/, en: 'Apply “{0}”' },
  { re: /^已应用「(.+)」到桌面宠物$/, en: 'Applied “{0}” to the desktop pet' },
  { re: /^应用失败：(.+)（已复制 JSON 兜底）$/, en: 'Apply failed: {0} (JSON copied as fallback)' },
  { re: /^应用失败：(.+)$/, en: 'Apply failed: {0}' },
  { re: /^已换成「(.+)」$/, en: 'Switched to “{0}”' },
  { re: /^戴上了「(.+)」$/, en: 'Wearing “{0}”' },
  { re: /^「(.+)」已加入图库并戴上$/, en: '“{0}” saved to the library and worn' },
  { re: /^已从图库删除「(.+)」$/, en: 'Removed “{0}” from the library' },
  { re: /^删除投稿「(.+)」？$/, en: 'Delete submission “{0}”?' },
  { re: /^删除键鼠配色「(.+)」？$/, en: 'Delete keyboard & mouse set “{0}”?' },
  { re: /^从图库删除「(.+)」？$/, en: 'Delete “{0}” from the library?' },
  { re: /^删除图层「(.+)」？$/, en: 'Delete layer “{0}”?' },
  { re: /^(\d+) \/ (\d+) 款$/, en: '{0} / {1} cats' },
  { re: /^(\d+) \/ (\d+) 套$/, en: '{0} / {1} sets' },
  { re: /^(\d+) 个（自制 (\d+) 个）$/, en: '{0} ({1} custom)' },
  { re: /^猫照 · (.+)$/, en: 'Photo · {0}' },
  { re: /^读进来了：(.+)$/, en: 'Loaded: {0}' },
  { re: /^照片已铺到「(.+)」，接着补画就行$/, en: 'Photo placed on “{0}” — keep painting' },
  { re: /^by (.+)$/, en: 'by {0}' },
  { re: /^(.+)画板$/, en: '{0} canvas' },
  { re: /^笔尖 (\d+)$/, en: 'Nib {0}' },
  { re: /^浓淡 (\d+)%$/, en: 'Opacity {0}%' },
  { re: /^容差 (\d+)$/, en: 'Tolerance {0}' },
  { re: /^最多 (\d+) 层$/, en: '{0} layers max' },
  { re: /^取到 (#[0-9A-F]+)$/, en: 'Picked {0}' },
  { re: /^编辑(.+)$/, en: 'Edit {0}' },
  { re: /^当前：(.+)$/, en: 'Selected: {0}' },
  { re: /^已导入「(.+)」，可以接着调$/, en: 'Imported “{0}” — keep tuning' },
  { re: /^已导入「(.+)」$/, en: 'Imported “{0}”' },
  { re: /^(.+) 不是有效的 JSON$/, en: '{0} is not valid JSON' },
  { re: /^(.+) 里没有宠物数据$/, en: '{0} has no pet data' },
  { re: /^(.+) 既不是 \.kurocat 也不是 \.kspet$/, en: '{0} is neither .kurocat nor .kspet' },
  { re: /^制作人：(.+)$/, en: 'By: {0}' },
  { re: /^全部 \((\d+)\)$/, en: 'All ({0})' },
  { re: /^有 (\d+) 种搭配$/, en: '{0} combinations' },
  { re: /^♥ 已点赞 (\d+)$/, en: '♥ Liked {0}' },
  { re: /^♡ 点赞 (\d+)$/, en: '♡ Like {0}' },
  { re: /^这些部位贴图超过 512KB，未写入文件：(.+)$/, en: 'These part textures exceed 512 KB and were not saved: {0}' },
  { re: /^已导入「(.+)」；这些部位贴图超过 512KB 已跳过：(.+)$/, en: 'Imported “{0}”; these part textures exceed 512 KB and were skipped: {1}' },
];

function readInitialLang(): WorkshopLang {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('lang');
    if (fromUrl === 'en' || fromUrl === 'zh') return fromUrl;
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {
    /* 隐私模式下读不到就默认中文 */
  }
  return 'zh';
}

let lang: WorkshopLang = readInitialLang();

export function getLang(): WorkshopLang {
  return lang;
}

export function onLangChange(cb: (next: WorkshopLang, prev: WorkshopLang) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** 纯字符串翻译（不碰 DOM）；命中不了就原样返回。 */
export function tr(text: string): string {
  if (lang === 'zh') return text;
  const lead = /^\s*/.exec(text)![0];
  const trail = /\s*$/.exec(text)![0];
  const key = text.trim();
  if (!key) return text;
  const translated = translateKey(key);
  return translated === null ? text : `${lead}${translated}${trail}`;
}

function translateKey(key: string): string | null {
  const exact = EN[key];
  if (exact !== undefined) return exact;

  // 骨架读数、部位尺寸这类「标签 + 数字」的文本，拆开翻标签，数字原样保留
  const numeric = /^(.+?) (-?\d+(?:\.\d+)?)$/.exec(key);
  if (numeric && EN[numeric[1]!]) return `${EN[numeric[1]!]} ${numeric[2]}`;
  const sized = /^(.+?) · (\d+) × (\d+)$/.exec(key);
  if (sized && EN[sized[1]!]) return `${EN[sized[1]!]} · ${sized[2]} × ${sized[3]}`;

  // 标签胶囊统一是 `#中文标签`，只翻标签本体，保留前面的 #
  if (key.startsWith('#')) {
    const tag = EN[key.slice(1)];
    if (tag !== undefined) return `#${tag}`;
  }

  for (const { re, en } of PATTERNS) {
    const match = key.match(re);
    if (match) {
      return en.replace(/\{(\d)\}/g, (_, index: string) => match[Number(index) + 1] ?? '');
    }
  }
  return null;
}

const textOrigins = new WeakMap<Text, string>();
const attrOrigins = new WeakMap<Element, Record<string, string>>();

const SKIP_SELECTOR = [
  '.ws-card-title',
  '.ws-card-author',
  '.ws-acc-name',
  '.ws-acc-tag',
  '.ws-card-meta',
  '.ws-preset-name',
  '.ws-brand-text',
  '#toast',
].join(',');

function shouldSkip(node: Node): boolean {
  const parent = node.parentElement;
  if (!parent) return true;
  if (parent.closest('script,style,canvas,svg')) return true;
  return Boolean(parent.closest(SKIP_SELECTOR));
}

function translateTextNode(node: Text): void {
  const raw = node.nodeValue ?? '';
  if (!raw.trim()) return;
  if (lang === 'zh') {
    const original = textOrigins.get(node);
    if (original !== undefined) node.nodeValue = original;
    return;
  }
  const key = raw.trim();
  const translated = translateKey(key);
  if (translated === null) return;
  if (!textOrigins.has(node)) textOrigins.set(node, raw);
  const lead = /^\s*/.exec(raw)![0];
  const trail = /\s*$/.exec(raw)![0];
  node.nodeValue = `${lead}${translated}${trail}`;
}

const ATTRS = ['title', 'placeholder', 'aria-label'] as const;

function translateAttributes(element: Element): void {
  if (element.closest(SKIP_SELECTOR)) return;
  let origins = attrOrigins.get(element);
  for (const attr of ATTRS) {
    const value = element.getAttribute(attr);
    if (!value) continue;
    if (lang === 'zh') {
      const original = origins?.[attr];
      if (original !== undefined) element.setAttribute(attr, original);
      continue;
    }
    const next = tr(value);
    if (next === value) continue;
    if (!origins) {
      origins = {};
      attrOrigins.set(element, origins);
    }
    if (origins[attr] === undefined) origins[attr] = value;
    element.setAttribute(attr, next);
  }
}

/** 扫一遍文案：静态壳启动时一次，动态面板每次渲染后一次。 */
export function translateDom(root: ParentNode = document): void {
  const walker = document.createTreeWalker(root as Node, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  const texts: Text[] = [];
  const elements: Element[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!shouldSkip(node)) texts.push(node as Text);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (!shouldSkip(node)) elements.push(node as Element);
    }
  }
  for (const text of texts) translateTextNode(text);
  for (const element of elements) translateAttributes(element);
}

/** document.title 不在 DOM 树里，切语言时单独同步。 */
function syncDocumentTitle(): void {
  document.title = tr('宠物工坊 · KeyShiba');
}

export function setLang(next: WorkshopLang): void {
  if (next === lang) return;
  const prev = lang;
  lang = next;
  document.documentElement.lang = next === 'en' ? 'en' : 'zh-CN';
  syncDocumentTitle();
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* 隐私模式只当次生效 */
  }
  translateDom(document);
  for (const cb of listeners) {
    try {
      cb(next, prev);
    } catch {
      /* 监听器出错不影响切语言 */
    }
  }
}

export function toggleLang(): WorkshopLang {
  setLang(lang === 'zh' ? 'en' : 'zh');
  return lang;
}

export function initLangDom(): void {
  document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
  syncDocumentTitle();
  translateDom(document);
}
