import { resolveCatContour, type CatSkinConfig } from './catSkins.ts';
import { clampTailLengthScale } from './tailGeometry.ts';

/** 骨架手柄：在 2D 预览上直接拖动，写回皮肤比例。 */
export type RigHandleId =
  | 'earTip'
  | 'earSpread'
  | 'headWidth'
  | 'bodyWidth'
  | 'eyeSpacing'
  | 'legLength'
  | 'tailTip';

export interface RigHandleDef {
  id: RigHandleId;
  label: string;
  /** 拖动方向提示，显示在手柄悬浮标签里。 */
  hint: string;
}

export const RIG_HANDLES: readonly RigHandleDef[] = [
  { id: 'earTip', label: '耳尖', hint: '上下调耳长 · 左右调耳倾' },
  { id: 'earSpread', label: '耳距', hint: '左右调耳朵间距' },
  { id: 'headWidth', label: '头宽', hint: '左右调脸宽' },
  { id: 'bodyWidth', label: '体型', hint: '左右调胖瘦' },
  { id: 'eyeSpacing', label: '眼距', hint: '左右调两眼间距' },
  { id: 'legLength', label: '腿长', hint: '上下调坐姿腿长' },
  { id: 'tailTip', label: '尾尖', hint: '往外拖拉长尾巴' },
];

export interface RigDrag {
  dx: number;
  dy: number;
}

export function clampRigValue(value: number, lo: number, hi: number): number {
  const v = Number.isFinite(value) ? value : lo;
  return Math.max(lo, Math.min(hi, Math.round(v * 100) / 100));
}

/**
 * 把一次拖动位移换算成皮肤字段。纯函数，方便测：面板只管传屏幕位移。
 * 起点参数缺失时用皮肤默认值，保证第一次拖也不会跳变。
 */
export function rigDragToShape(
  id: RigHandleId,
  start: CatSkinConfig,
  drag: RigDrag,
): Partial<CatSkinConfig> {
  const contour = resolveCatContour(start);
  const dx = Number.isFinite(drag.dx) ? drag.dx : 0;
  const dy = Number.isFinite(drag.dy) ? drag.dy : 0;

  switch (id) {
    case 'earTip':
      return {
        earScale: clampRigValue(contour.earScale - dy / 90, 0.55, 1.55),
        earTilt: clampRigValue(contour.earTilt + dx / 150, -0.45, 0.65),
      };
    case 'earSpread':
      return { earSpacing: clampRigValue(contour.earSpacing + dx / 150, 0.7, 1.35) };
    case 'headWidth':
      return { headWidth: clampRigValue(contour.headWidth - dx / 220, 0.78, 1.32) };
    case 'bodyWidth':
      return { bodyChubbiness: clampRigValue(contour.bodyChubbiness + dx / 260, 0.8, 1.25) };
    case 'eyeSpacing':
      return { eyeSpacing: clampRigValue(contour.eyeSpacing + dx / 140, 0.72, 1.35) };
    case 'legLength':
      return { legLengthScale: clampRigValue(contour.legLengthScale + dy / 160, 0.45, 1.2) };
    case 'tailTip': {
      // 尾尖休息位在身体右上方，往外（右/上）拖即拉长
      const next = contour.tailLengthScale + (dx * 0.85 - dy * 0.55) / 140;
      return { tailLengthScale: clampRigValue(clampTailLengthScale(contour.tailShape, next), 0.6, 1.4) };
    }
    default:
      return {};
  }
}

/** 手柄上显示的一行读数，纯装饰，帮用户知道当前比例。 */
export function rigHandleReadout(id: RigHandleId, skin: CatSkinConfig): string {
  const contour = resolveCatContour(skin);
  switch (id) {
    case 'earTip':
      return `耳长 ${contour.earScale.toFixed(2)}`;
    case 'earSpread':
      return `耳距 ${contour.earSpacing.toFixed(2)}`;
    case 'headWidth':
      return `头宽 ${contour.headWidth.toFixed(2)}`;
    case 'bodyWidth':
      return `体型 ${contour.bodyChubbiness.toFixed(2)}`;
    case 'eyeSpacing':
      return `眼距 ${contour.eyeSpacing.toFixed(2)}`;
    case 'legLength':
      return `腿长 ${contour.legLengthScale.toFixed(2)}`;
    case 'tailTip':
      return `尾长 ${contour.tailLengthScale.toFixed(2)}`;
    default:
      return '';
  }
}
