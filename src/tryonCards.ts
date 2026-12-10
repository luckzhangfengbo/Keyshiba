/**
 * 试穿工坊 · 角色卡纯函数（dev-only POC，不参与打包）。
 *
 * 只读取 CatSkinConfig 已有字段，不新增字段、不碰 DOM / 引擎：
 * - deriveDetails：把配色、花纹、斑点、尾巴、体型、头饰、挂绳翻译成 3-6 条「专属小细节」
 * - buildStoryTemplate：拼一句可编辑的一句话故事
 * - buildMcpPrompt：拼一段可直接粘贴给外部 AI 客户端的 MCP 提示词
 */
import { resolveCatContour, type CatSkinConfig, type CatSpot } from './catSkins';

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const PART_LABEL: Record<CatSpot['part'], string> = {
  head: '头部',
  body: '身体',
  leftArm: '左前爪',
  rightArm: '右前爪',
};

function parseHex(hex: string): Rgb | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((hex || '').trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  return {
    r: Number.parseInt(h.slice(0, 2), 16),
    g: Number.parseInt(h.slice(2, 4), 16),
    b: Number.parseInt(h.slice(4, 6), 16),
  };
}

/** 把 #rrggbb 说成人话（深棕 / 奶白 / 天蓝），认不出来就原样返回。 */
export function colorLabel(hex: string): string {
  const rgb = parseHex(hex);
  if (!rgb) return hex;
  const { r, g, b } = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const v = max / 255;
  const sat = max === 0 ? 0 : (max - min) / max;

  if (sat < 0.14) {
    if (v > 0.9) return '奶白';
    if (v > 0.68) return '浅灰';
    if (v > 0.35) return '灰';
    return '墨黑';
  }

  // 低饱和的中暗色多是棕/褐，直接按色相会误判成橙或红
  if (sat < 0.32 && v < 0.66) return v < 0.34 ? '深棕' : '棕';

  const d = max - min;
  let hue: number;
  if (max === r) hue = ((g - b) / d + 6) % 6;
  else if (max === g) hue = (b - r) / d + 2;
  else hue = (r - g) / d + 4;
  hue *= 60;

  const edges: Array<[number, string]> = [
    [15, '红'],
    [40, '橙'],
    [65, '黄'],
    [95, '黄绿'],
    [150, '绿'],
    [180, '青'],
    [205, '天蓝'],
    [250, '蓝'],
    [285, '紫'],
    [330, '品红'],
    [360, '红'],
  ];
  let name = '红';
  for (const [edge, label] of edges) {
    if (hue < edge) {
      name = label;
      break;
    }
  }
  if (v < 0.42) return `深${name}`;
  if (v > 0.88 && sat < 0.45) return `浅${name}`;
  return name;
}

const PATTERN_TRAIT: Record<string, string> = {
  tabby: '虎斑纹从额头一路拉到尾巴尖',
  calico: '三色斑块像打翻的调色盘',
  tuxedo: '一身燕尾服配色，胸口是干净的白',
  siamese: '重点色面罩配深色四爪，像刚踩过墨汁',
  bicolor: '双色分区，脸颊比身上深一档',
};

/** 从现有 CatSkinConfig 字段推导 3-6 条专属小细节（纯函数，顺序即优先级）。 */
export function deriveDetails(config: CatSkinConfig): string[] {
  const contour = resolveCatContour(config);
  const out: string[] = [];
  const push = (text: string) => {
    if (text && !out.includes(text)) out.push(text);
  };

  const eyeTop = config.eyeColorTop || '';
  const rightEyeTop = config.rightEyeColorTop || '';
  if (rightEyeTop && rightEyeTop.toLowerCase() !== eyeTop.toLowerCase()) {
    push(`异瞳：左眼${colorLabel(eyeTop)}，右眼${colorLabel(rightEyeTop)}`);
  }

  const spots = Array.isArray(config.spots) ? config.spots : [];
  if (spots.length > 0) {
    const parts = Array.from(new Set(spots.map((s) => PART_LABEL[s.part] ?? '身上'))).join('、');
    push(`身上 ${spots.length} 处斑点，集中在${parts}`);
  }

  if (config.earTipColor) push(`耳尖沾了一点${colorLabel(config.earTipColor)}`);

  const patternTrait = config.pattern ? PATTERN_TRAIT[config.pattern] : undefined;
  if (patternTrait) push(patternTrait);

  if (config.bellyBibColor) push(`胸口围着一圈${colorLabel(config.bellyBibColor)}围脖`);
  if (config.pawColor && config.pawColor.toLowerCase() !== config.furColor.toLowerCase()) {
    push(`四只爪子像踩了${colorLabel(config.pawColor)}小手套`);
  }
  if (config.tailColor && config.tailColor.toLowerCase() !== config.furColor.toLowerCase()) {
    push(`尾巴比身上深一档，是${colorLabel(config.tailColor)}`);
  }

  switch (config.headwear) {
    case 'hoodie':
      push(`顶着${colorLabel(config.headwearColor || '#a7c7e7')}色小连帽`);
      break;
    case 'toy-hat':
      push('戴一顶小礼帽，帽檐刚好压住耳朵');
      break;
    case 'heart-glasses':
      push('架着爱心墨镜，看谁都像在放电');
      break;
    case 'santa-set':
      push('圣诞帽配小外套，围巾是红白条纹');
      break;
    default:
      break;
  }

  if (config.lanyard) {
    push(`${colorLabel(config.lanyardColor || '#4a5568')}色挂绳挂在脖子后面，走一步响一下`);
  }

  if (contour.tailShape === 'curl') push('尾巴总卷成一个小问号');
  else if (contour.tailShape === 'plume') push('尾巴像一把小掸子，扫过桌面沙沙响');
  else if (contour.tailShape === 'stub') push('短短的绒球尾巴，高兴时会抖');
  else if (config.tailFluffy) push('蓬松的大尾巴，睡醒会炸毛');
  if (config.tailStripes) push('尾巴上一圈圈深色条纹');

  if (contour.bodyChubbiness >= 1.12) push('圆滚滚的体型，坐下去像一颗汤圆');
  else if (contour.bodyChubbiness <= 0.92) push('瘦长的身形，钻缝隙特别在行');
  if (contour.legLengthScale <= 0.72) push('小短腿，跑起来一颠一颠');
  if (contour.bodyLengthScale >= 1.15) push('身子拉得长长的，像一根面包');

  if (config.faceBlaze) push('额头一道奶油色火焰纹');
  if (config.eyebrowDots) push('眉毛是两个小圆点，认真时特别明显');
  if (config.muzzleTuft) push('嘴边有一撮呆毛，风吹会晃');
  if (contour.morphology === 'dog') push('小狗骨架，鼻子比一般猫长一截');
  if (contour.pupilShape === 'star') push('星星形状的瞳孔，盯久了会发光');
  if (contour.mouthShape === 'blep') push('总爱吐一点小舌头');
  if (contour.noseShape === 'none') push('没有鼻子，一张极简脸');
  if (config.eyeCatchlight === false) push('眼睛里没有高光，看起来酷酷的');
  if (config.blushAlways) push('两颊常驻腮红，被夸就会更红');

  const fallbacks = [
    `${colorLabel(config.furColor)}的毛，逆着摸会炸开一小撮`,
    `眼睛是${colorLabel(eyeTop)}的，安静的时候像两颗玻璃珠`,
    `${contour.morphology === 'dog' ? '小狗' : '小猫'}骨架，趴下时正好占满一块键盘`,
  ];
  for (const text of fallbacks) {
    if (out.length >= 3) break;
    push(text);
  }

  return out.slice(0, 6);
}

/** 生成一句可编辑的一句话故事（保证非空，即使 details 为空）。 */
export function buildStoryTemplate(config: CatSkinConfig, details: string[]): string {
  const name = (config.name || config.id || '小家伙').trim();
  const contour = resolveCatContour(config);
  const species = contour.morphology === 'dog' ? '小狗' : '小猫';
  const coat =
    config.pattern === 'tabby'
      ? '虎斑'
      : config.pattern === 'calico'
        ? '三花'
        : config.pattern === 'tuxedo'
          ? '奶牛'
          : config.pattern === 'siamese'
            ? '暹罗'
            : config.pattern === 'bicolor'
              ? '双色'
              : '';
  const usable = details.filter((detail) => !coat || !detail.startsWith(coat));
  const traits = (usable.length > 0 ? usable : details).filter(Boolean).slice(0, 3).join('，');
  const trait = traits || `${colorLabel(config.furColor)}的毛`;
  return `${name}是一只${coat}${species}，${trait}。它最爱在你敲键盘的时候趴在旁边，偶尔用尾巴尖碰一下你的手腕。`;
}

/** 输出给外部 AI 客户端的 MCP 提示词（含可复制的 CatSkinConfig JSON 与一句话故事）。 */
export function buildMcpPrompt(config: CatSkinConfig, story: string): string {
  const id = config.id;
  const name = (config.name || id).trim();
  const storyLine = (story || '').trim() || '（还没写故事）';
  const json = JSON.stringify(config, null, 2);
  return [
    `你是 KeyShiba 的角色造型助手。请通过 KeyShiba MCP 工具，把角色「${name}」（id: ${id}）装进用户的桌面宠物，并保持下面的设定一致。`,
    '',
    '步骤：',
    '1. 调用 upsert_cat，activate 设为 true：',
    '```json',
    json,
    '```',
    `2. 若该角色已存在、只想微调配色或斑点，改用 patch_cat：{"id": "${id}", "patch": { ... }}。`,
    `3. 切换上场：switch_cat {"id": "${id}"}，或 update_settings {"catBreed": "${id}"}。`,
    `4. 想让宠物把设定说出来：set_agent_status {"status": "idle", "text": "${name}：${storyLine.slice(0, 48)}"}。`,
    '',
    `角色卡（一句话故事）：${storyLine}`,
    '',
    '约束：沿用上面的 id 与全部配色字段；不要新增 CatSkinConfig 之外的字段；spots 的 part 只能是 head/body/leftArm/rightArm；颜色一律用 #rrggbb；改完保持角色可 2D/3D 同时渲染。',
  ].join('\n');
}
