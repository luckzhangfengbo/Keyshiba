import { deskSkins, normalizeDeskSkinId, type DeskSkin, type DeskMouseShape } from './deskSkins';

interface DeskOptions {
  keyboardLayout: string;
  whiteKeyboard?: boolean;
  trackpadEnabled?: boolean;
  keyboardSkin?: string;
  mouseSkin?: string;
}

/** 皮肤 Tab：同步键盘/鼠标皮肤网格的选中高亮（与 syncDeskOptions 同批调用）。 */
export function syncDeskSkinOptions(settings: DeskOptions): void {
  const kbSkin = normalizeDeskSkinId(settings.keyboardSkin);
  const mouseSkin = normalizeDeskSkinId(settings.mouseSkin);
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-kbskin], [data-mouseskin]')) {
    const active =
      button.dataset.kbskin !== undefined
        ? button.dataset.kbskin === kbSkin
        : button.dataset.mouseskin === mouseSkin;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}

function roundRectPath(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
}

/** 迷你主题鼠标图标（与实际渲染同配色的简化版，仅用于菜单卡片）。 */
function drawMiniMouseThumb(
  g: CanvasRenderingContext2D,
  skin: DeskSkin,
  cx: number,
  cy: number,
  s: number,
): void {
  const pal = skin.mouse;
  const trim = pal.trim ?? pal.button;
  const trim2 = pal.trim2 ?? pal.wheel;
  const grad = g.createLinearGradient(cx, cy - 13 * s, cx, cy + 8 * s);
  grad.addColorStop(0, pal.palmTop);
  grad.addColorStop(1, pal.palmBottom);
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.lineWidth = 1.2;
  g.strokeStyle = pal.outline;

  const trace: Record<DeskMouseShape, () => void> = {
    oval: () => {
      g.beginPath();
      g.ellipse(0, 0, 9, 11.5, 0, 0, Math.PI * 2);
    },
    gift: () => roundRectPath(g, -8.5, -10.5, 17, 21, 2.5),
    hongbao: () => roundRectPath(g, -8, -11, 16, 22, 2.5),
    basketball: () => {
      g.beginPath();
      g.ellipse(0, 0, 9, 10.2, 0, 0, Math.PI * 2);
    },
    retroball: () => {
      g.beginPath();
      g.ellipse(0, -0.5, 8.8, 10.5, 0, 0, Math.PI * 2);
    },
    onigiri: () => {
      g.beginPath();
      g.moveTo(-9.5, 6.5);
      g.quadraticCurveTo(-10, 8.8, -7, 8.8);
      g.lineTo(7, 8.8);
      g.quadraticCurveTo(10, 8.8, 9.5, 6.5);
      g.quadraticCurveTo(5, -5, 1.8, -9.8);
      g.quadraticCurveTo(0, -11.5, -1.8, -9.8);
      g.quadraticCurveTo(-5, -5, -9.5, 6.5);
      g.closePath();
    },
    cassette: () => roundRectPath(g, -9.5, -6.5, 19, 13, 2),
    pumpkin: () => {
      g.beginPath();
      g.ellipse(0, 0, 9.5, 10.5, 0, 0, Math.PI * 2);
    },
  };

  trace[skin.mouseShape]();
  g.fillStyle = grad;
  g.fill();
  g.stroke();

  g.save();
  trace[skin.mouseShape]();
  g.clip();
  switch (skin.mouseShape) {
    case 'gift':
      g.fillStyle = trim;
      g.fillRect(-8.5, -5, 17, 4);
      g.fillRect(-2.3, -10.5, 4.6, 21);
      break;
    case 'hongbao':
      g.fillStyle = trim;
      g.beginPath();
      g.moveTo(-8, -11);
      g.quadraticCurveTo(0, -3, 8, -11);
      g.closePath();
      g.fill();
      break;
    case 'basketball':
      g.strokeStyle = trim;
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(0, -10.5);
      g.lineTo(0, 10.5);
      g.moveTo(-9.5, 0);
      g.lineTo(9.5, 0);
      g.stroke();
      break;
    case 'retroball':
      g.fillStyle = pal.wheelHousing;
      g.beginPath();
      g.ellipse(0, 4.5, 5.2, 4, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = trim;
      g.beginPath();
      g.ellipse(0, 4.5, 3.8, 2.9, 0, 0, Math.PI * 2);
      g.fill();
      break;
    case 'onigiri':
      g.fillStyle = trim;
      roundRectPath(g, -4, 1, 8, 6.4, 1.2);
      g.fill();
      break;
    case 'cassette':
      g.fillStyle = trim;
      roundRectPath(g, -6.5, -4.5, 13, 6.5, 1.2);
      g.fill();
      g.fillStyle = trim2;
      for (const rx of [-3.8, 3.8]) {
        g.beginPath();
        g.arc(rx, -1.5, 1.8, 0, Math.PI * 2);
        g.fill();
      }
      break;
    case 'pumpkin':
      // 瓜棱 + 三角眼 + 锯齿嘴 + 小绿梗
      g.strokeStyle = trim;
      g.lineWidth = 0.9;
      for (const k of [-0.34, 0.34]) {
        g.beginPath();
        g.moveTo(k * 9.5, -8.5);
        g.quadraticCurveTo(k * 3, 0, k * 9.5, 8.5);
        g.stroke();
      }
      g.fillStyle = trim;
      for (const sgn of [-1, 1]) {
        g.beginPath();
        g.moveTo(sgn * 4.6, 1.2);
        g.lineTo(sgn * 1.6, 1.2);
        g.lineTo(sgn * 3.1, 4);
        g.closePath();
        g.fill();
      }
      g.beginPath();
      g.moveTo(-3.6, 6.4);
      g.lineTo(-1.8, 4.8);
      g.lineTo(0, 6.4);
      g.lineTo(1.8, 4.8);
      g.lineTo(3.6, 6.4);
      g.closePath();
      g.fill();
      g.strokeStyle = trim2;
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(0, -10.2);
      g.lineTo(1.2, -12.4);
      g.stroke();
      break;
    default:
      break;
  }
  g.restore();
  g.restore();
}

/** 皮肤卡片迷你渲染预览图：桌垫底 + 迷你键盘（base/mod/orange 三色键帽）+ 迷你主题鼠标。 */
export function drawSkinThumbs(): void {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>('canvas[data-thumb-skin]')) {
    const skinId = normalizeDeskSkinId(canvas.dataset.thumbSkin);
    const skin = deskSkins[skinId];
    const g = canvas.getContext('2d');
    if (!g) continue;
    const w = canvas.width;
    const h = canvas.height;
    g.clearRect(0, 0, w, h);

    // 桌垫底色 + 纹样色点缀（无桌垫的 classic 用深色台面）
    const bgGrad = g.createLinearGradient(0, 0, w, h);
    if (skin.mat?.baseGradient) {
      bgGrad.addColorStop(0, skin.mat.baseGradient[0]);
      bgGrad.addColorStop(1, skin.mat.baseGradient[1]);
    } else {
      bgGrad.addColorStop(0, skin.mat?.base ?? '#262b33');
      bgGrad.addColorStop(1, skin.mat?.edge ?? '#1a1e25');
    }
    roundRectPath(g, 0, 0, w, h, 8);
    g.fillStyle = bgGrad;
    g.fill();
    if (skin.mat) {
      g.fillStyle = skin.mat.motifColors[0];
      for (let i = 0; i < 10; i++) {
        g.beginPath();
        g.ellipse(
          8 + ((i * 37) % (w - 16)),
          6 + ((i * 23) % (h - 12)),
          1.6,
          1.6,
          0,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
    }

    const pal = skin.keyboard;
    // 迷你键盘（左侧，3 行键帽；分体皮肤画左右两块 + 航空线）
    const kbX = w * 0.07;
    const kbY = h * 0.2;
    const kbW = w * 0.56;
    const kbH = h * 0.62;
    const drawBoard = (bx: number, bw: number): void => {
      roundRectPath(g, bx, kbY, bw, kbH, 4);
      g.fillStyle = pal.shell;
      g.fill();
      g.strokeStyle = pal.shellEdge;
      g.lineWidth = 1;
      g.stroke();
      const rows = 3;
      const cols = 8;
      const capW = (bw - 6) / cols;
      const capH = (kbH - 6) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const accent = r === 0 && c === 0 ? 'orange' : c >= 6 && r > 0 ? 'mod' : 'base';
          g.fillStyle =
            accent === 'orange' ? pal.orangeTop : accent === 'mod' ? pal.modTop : pal.capTop;
          roundRectPath(g, bx + 3 + c * capW + 0.6, kbY + 3 + r * capH + 0.6, capW - 1.2, capH - 1.4, 1.4);
          g.fill();
        }
      }
    };
    if (skin.split) {
      const splitGap = 6;
      const splitX = kbX + kbW * 0.58;
      drawBoard(kbX, splitX - splitGap / 2 - kbX);
      drawBoard(splitX + splitGap / 2, kbX + kbW - (splitX + splitGap / 2));
      g.strokeStyle = skin.split.cableColor;
      g.lineWidth = 1.4;
      g.beginPath();
      g.ellipse(splitX, kbY + kbH * 0.5, splitGap * 0.85, 3.6, 0, 0, Math.PI * 2);
      g.stroke();
    } else {
      drawBoard(kbX, kbW);
    }

    // 迷你主题鼠标（右侧）
    drawMiniMouseThumb(g, skin, w * 0.78, h * 0.48, 1);
  }
}

export function syncDeskOptions(settings: DeskOptions, mac: boolean, unavailable: boolean): void {
  const white = settings.whiteKeyboard === true;
  const trackpad = settings.trackpadEnabled === true;
  document.querySelectorAll('[data-mac-finish]').forEach((el) => {
    el.classList.toggle('hidden', settings.keyboardLayout !== 'macbook');
  });
  document.querySelectorAll('[data-pad-options]').forEach((el) => {
    el.classList.toggle('hidden', !mac);
  });
  document.querySelectorAll('[data-pad-error]').forEach((el) => {
    el.classList.toggle('hidden', !mac || !trackpad || !unavailable);
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-finish], [data-pointer]')) {
    const active =
      button.dataset.finish !== undefined
        ? button.dataset.finish === (white ? 'white' : 'black')
        : button.dataset.pointer === (trackpad ? 'trackpad' : 'mouse');
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  }
}
