import { translateDom } from './workshopI18n';

const TOUR_VERSION = 'v3';const TOUR_KEY = 'keyshiba.workshop.tour';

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
  { target: '.ws-render-seg', title: '2D / 3D', text: '一键切换视角，3D 里还能拖着转一圈。' },
  { target: '#btn-save', title: '保存与投稿', text: '保存成 .kspet 随时导回；想放到广场就点侧栏「投稿」。' },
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

  const place = (): void => {
    const step = steps[index];
    const target = document.querySelector<HTMLElement>(step.target);
    if (!target) {
      index = Math.min(index + 1, STEPS.length - 1);
      place();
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
    let left = rect.right + gap;
    let top = rect.top;
    if (left + cardRect.width > window.innerWidth - 12) {
      left = Math.max(12, Math.min(rect.left - cardRect.width - gap, window.innerWidth - cardRect.width - 12));
    }
    if (left === rect.right + gap && rect.right > window.innerWidth * 0.7) left = rect.left - cardRect.width - gap;
    if (top < 12) top = 12;
    if (top + cardRect.height > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - cardRect.height - 12);
    }
    card.style.left = `${Math.max(12, Math.min(left, window.innerWidth - cardRect.width - 12))}px`;
    card.style.top = `${top}px`;
  };

  let keyHandler: ((event: KeyboardEvent) => void) | null = null;

  const close = (finished: boolean): void => {
    markSeen();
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
