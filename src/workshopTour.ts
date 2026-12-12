import { translateDom } from './workshopI18n';

const TOUR_VERSION = 'v4';
const TOUR_KEY = 'keyshiba.workshop.tour';

interface TourStep {
  target: string;
  title: string;
  text: string;
}

const STEPS: TourStep[] = [
  { target: '#ws-sidebar', title: '先看左边', text: '毛色、花纹、脸型、画板、广场都在侧栏；分组标题点一下能收起。' },
  { target: '.ws-nav-item[data-view="explode"]', title: '拆件', text: '整只猫拆成 12 块摆开，点哪块就改哪块，改完回来自动刷新。' },
  { target: '.ws-nav-item[data-view="paint"]', title: '画板', text: '逐块上色、图层、对称、导图片；饰品也能在画面上拖着调位置和角度。' },
  { target: '.ws-nav-item[data-view="rig"]', title: '骨架', text: '拖小猫身上的橙点改比例，右边三视图能查转头接缝。' },
  { target: '#canvas-frame', title: '预览', text: '点小猫、摸头、敲键盘，它都会回应。' },
  { target: '.ws-render-seg', title: '2D / 3D', text: '一键切换视角，3D 里还能拖着转一圈；耳朵、尾巴等显式部位色不会被重点色盖掉。' },
  { target: '#btn-copy-json', title: '复制 JSON / MCP', text: '复制 JSON 或 MCP 提示词，交给 AI 客户端继续微调这只猫。' },
  { target: '#btn-apply-desktop', title: '一键上桌', text: '把当前宠物、部位贴图和键鼠配色一起写进桌面端；不需要手动导入 JSON。' },
  { target: '#btn-save', title: '保存、上桌与投稿', text: '保存成 .kspet 随时导回；上桌同步桌面外观；想放到广场就点侧栏「投稿」。' },
];

function readSeen(): boolean {
  try {
    return localStorage.getItem(TOUR_KEY) === TOUR_VERSION;
  } catch {
    return true;
  }
}

function markSeen(): void {
  try {
    localStorage.setItem(TOUR_KEY, TOUR_VERSION);
  } catch {
    // 隐私模式忽略
  }
}

/** 走一遍新手引导；返回是否真的展示了。 */
export function startWorkshopTour(force = false): boolean {
  if (!force && readSeen()) return false;
  if (document.querySelector('.wt-layer')) return true;

  const steps = STEPS.filter((step) => {
    const node = document.querySelector<HTMLElement>(step.target);
    return Boolean(node && node.getBoundingClientRect().width > 8);
  });
  if (!steps.length) return false;

  const layer = document.createElement('div');
  layer.className = 'wt-layer';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', '新手引导');

  const spot = document.createElement('div');
  spot.className = 'wt-spot';

  const card = document.createElement('div');
  card.className = 'wt-card';
  const stepText = document.createElement('div');
  stepText.className = 'wt-step';
  const title = document.createElement('h3');
  title.className = 'wt-title';
  const body = document.createElement('p');
  body.className = 'wt-text';
  const actions = document.createElement('div');
  actions.className = 'wt-actions';
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.className = 'wt-btn wt-btn-ghost';
  skip.textContent = '跳过';
  const prev = document.createElement('button');
  prev.type = 'button';
  prev.className = 'wt-btn wt-btn-ghost';
  prev.textContent = '上一步';
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'wt-btn wt-btn-primary';
  next.textContent = '下一步';
  actions.append(skip, prev, next);
  card.append(stepText, title, body, actions);
  layer.append(spot, card);
  document.body.appendChild(layer);

  let index = 0;
  let sidebarOpenForTour = false;
  let sidebarSettling = false;
  let sidebarTimer = 0;
  let sidebarWasOpenedByTour = false;

  const place = (): void => {
    if (sidebarSettling) return;
    let target = document.querySelector<HTMLElement>(steps[index].target);
    if (!target) {
      // 换视图后目标可能被移除：找仍在的第一个步骤，避免 steps[index] 越界（原用 STEPS.length 会崩）
      let found = -1;
      for (let i = 0; i < steps.length; i += 1) {
        if (document.querySelector(steps[i].target)) { found = i; break; }
      }
      if (found < 0) {
        spot.style.width = '0px';
        spot.style.height = '0px';
        return;
      }
      index = found;
      target = document.querySelector<HTMLElement>(steps[index].target);
      if (!target) return;
    }
    spot.style.display = '';
    const step = steps[index];
    // 小屏侧栏是抽屉：高亮侧栏项之前先展开，等抽屉动画结束再量位置
    const narrow = window.matchMedia('(max-width: 980px)').matches;
    const needSidebar = narrow && Boolean(target.closest('#ws-sidebar'));
    if (needSidebar !== sidebarOpenForTour) {
      sidebarOpenForTour = needSidebar;
      if (needSidebar) sidebarWasOpenedByTour = true;
      window.dispatchEvent(new CustomEvent('keyshiba:tour-sidebar', { detail: { open: needSidebar } }));
      sidebarSettling = true;
      window.clearTimeout(sidebarTimer);
      sidebarTimer = window.setTimeout(() => {
        sidebarSettling = false;
        place();
      }, 240);
      return;
    }
    const rect = target.getBoundingClientRect();
    const pad = 6;
    spot.style.top = `${Math.max(0, rect.top - pad)}px`;
    spot.style.left = `${Math.max(0, rect.left - pad)}px`;
    spot.style.width = `${Math.min(window.innerWidth, rect.width + pad * 2)}px`;
    spot.style.height = `${Math.min(window.innerHeight, rect.height + pad * 2)}px`;

    stepText.textContent = `${index + 1} / ${steps.length}`;
    title.textContent = step.title;
    body.textContent = step.text;
    prev.disabled = index === 0;
    next.textContent = index === steps.length - 1 ? '开始捏' : '下一步';
    translateDom(card);

    const cardRect = card.getBoundingClientRect();
    const gap = 12;
    const edge = 12;
    const spotWidth = Math.min(window.innerWidth, rect.width + pad * 2);
    const spotHeight = Math.min(window.innerHeight, rect.height + pad * 2);
    const spotLeft = Math.max(0, rect.left - pad);
    const spotTop = Math.max(0, rect.top - pad);
    const spotRight = Math.min(window.innerWidth, spotLeft + spotWidth);
    const spotBottom = Math.min(window.innerHeight, spotTop + spotHeight);

    let left = rect.right + gap;
    let top = rect.top;

    // 桌面优先保持左右摆放；只有横向两侧都放不下时才改走上下摆放。
    const fitsRight = left + cardRect.width <= window.innerWidth - edge;
    const leftCandidate = rect.left - cardRect.width - gap;
    const fitsLeft = leftCandidate >= edge;
    if (!fitsRight && fitsLeft) {
      left = leftCandidate;
    } else if (!fitsRight) {
      left = Math.max(edge, Math.min(leftCandidate, window.innerWidth - cardRect.width - edge));
    } else if (rect.right > window.innerWidth * 0.7 && fitsLeft) {
      left = leftCandidate;
    }

    if (top < edge) top = edge;
    if (top + cardRect.height > window.innerHeight - edge) {
      top = Math.max(edge, window.innerHeight - cardRect.height - edge);
    }

    const overlapsSpot =
      left < spotRight &&
      left + cardRect.width > spotLeft &&
      top < spotBottom &&
      top + cardRect.height > spotTop;
    if (overlapsSpot && !fitsRight && !fitsLeft) {
      // 窄屏横向空间不足：把卡片挪到高亮块下方，下方不够再放上方，最后夹回视口。
      const below = rect.bottom + pad + gap;
      const above = rect.top - pad - gap - cardRect.height;
      if (below + cardRect.height <= window.innerHeight - edge) {
        top = below;
      } else if (above >= edge) {
        top = above;
      } else {
        const belowRoom = window.innerHeight - edge - (rect.bottom + pad);
        const aboveRoom = rect.top - pad - edge;
        top = belowRoom >= aboveRoom
          ? Math.max(edge, window.innerHeight - cardRect.height - edge)
          : edge;
      }
    }

    card.style.left = `${Math.max(edge, Math.min(left, window.innerWidth - cardRect.width - edge))}px`;
    card.style.top = `${Math.max(edge, Math.min(top, window.innerHeight - cardRect.height - edge))}px`;
  };

  let keyHandler: ((event: KeyboardEvent) => void) | null = null;

  const close = (finished: boolean): void => {
    markSeen();
    window.clearTimeout(sidebarTimer);
    // 引导期间为了高亮侧栏项而展开过抽屉，结束时收回去
    if (sidebarWasOpenedByTour) {
      window.dispatchEvent(new CustomEvent('keyshiba:tour-sidebar', { detail: { open: false } }));
    }
    window.removeEventListener('resize', place);
    window.removeEventListener('scroll', place, true);
    if (keyHandler) document.removeEventListener('keydown', keyHandler, true);
    layer.remove();
    if (finished) {
      try {
        window.dispatchEvent(new CustomEvent('keyshiba:tour-done'));
      } catch {
        // 老 WebView 不支持 CustomEvent 构造器时忽略
      }
    }
  };

  skip.addEventListener('click', () => close(false));
  prev.addEventListener('click', () => {
    index = Math.max(0, index - 1);
    place();
  });
  next.addEventListener('click', () => {
    if (index >= steps.length - 1) {
      close(true);
      return;
    }
    index += 1;
    place();
  });

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close(false);
    } else if (event.key === 'Enter' || event.key === 'ArrowRight') {
      event.preventDefault();
      next.click();
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      prev.click();
    }
  };
  keyHandler = onKey;
  document.addEventListener('keydown', onKey, true);

  layer.addEventListener('click', (event) => {
    if (event.target === layer) close(false);
  });

  requestAnimationFrame(place);
  window.addEventListener('resize', place);
  window.addEventListener('scroll', place, true);
  return true;
}

/** 首次打开自动引导，可被 ?tour=1 强制重播。 */
export function maybeStartWorkshopTour(): void {
  const forced = new URLSearchParams(window.location.search).get('tour') === '1';
  window.setTimeout(() => {
    startWorkshopTour(forced);
  }, 700);
}
