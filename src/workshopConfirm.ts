import { translateDom } from './workshopI18n';

/**
 * 工坊统一的二次确认弹窗。
 *
 * 不用 window.confirm：Tauri 桌面 WebView（尤其 macOS WKWebView）不弹原生 JS 对话框，
 * 会表现成「点了删除没反应」。这里用 DOM 弹窗，桌面 / 浏览器行为一致。
 * 文案走中文原文 + translateDom，跟随工坊语言切换。
 */

let activeDialog: (() => void) | null = null;

export interface ConfirmOptions {
  /** 确认按钮文案，中文原文，默认「删除」。 */
  confirmLabel?: string;
  /** 危险操作用红色确认按钮，默认 true。 */
  danger?: boolean;
}

export function confirmAction(message: string, opts: ConfirmOptions = {}): Promise<boolean> {
  // 已有确认框时先关掉，避免叠两层。
  if (activeDialog) activeDialog();

  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'ws-confirm-backdrop';

    const dialog = document.createElement('div');
    dialog.className = 'ws-confirm-dialog';
    dialog.setAttribute('role', 'alertdialog');
    dialog.setAttribute('aria-modal', 'true');

    const title = document.createElement('div');
    title.className = 'ws-confirm-title';
    title.textContent = '请确认';

    const text = document.createElement('p');
    text.className = 'ws-confirm-text';
    text.textContent = message;

    const actions = document.createElement('div');
    actions.className = 'ws-confirm-actions';

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'ws-btn ws-btn-ghost';
    cancel.textContent = '取消';

    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = opts.danger === false ? 'ws-btn ws-btn-primary' : 'ws-btn ws-btn-danger';
    ok.textContent = opts.confirmLabel ?? '删除';

    actions.append(cancel, ok);
    dialog.append(title, text, actions);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    translateDom(dialog);

    let settled = false;
    const finish = (result: boolean): void => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
      if (activeDialog === close) activeDialog = null;
      resolve(result);
    };

    const close = (): void => finish(false);
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      } else if (event.key === 'Enter') {
        event.preventDefault();
        finish(true);
      }
    };

    activeDialog = close;
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) finish(false);
    });
    document.addEventListener('keydown', onKeyDown);
    ok.focus();
  });
}
