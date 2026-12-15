import { translateDom } from './workshopI18n';

/**
 * 投稿信息小表单：作品名 + 一句话简介。
 *
 * 不用 window.prompt：Tauri 桌面 WebView 不弹原生 JS 对话框（见 workshopConfirm.ts）。
 * DOM 弹窗，桌面 / 浏览器行为一致；文案走中文原文 + translateDom。
 */

let activeForm: (() => void) | null = null;

export interface SubmissionFormDefaults {
  title: string;
  description: string;
}

export interface SubmissionFormResult {
  title: string;
  description: string;
}

/** 弹出投稿信息表单；确认返回填写结果，取消返回 null。 */
export function askSubmissionInfo(defaults: SubmissionFormDefaults): Promise<SubmissionFormResult | null> {
  if (activeForm) activeForm();

  return new Promise((resolve) => {
    const backdrop = document.createElement('div');
    backdrop.className = 'ws-confirm-backdrop';

    const dialog = document.createElement('div');
    dialog.className = 'ws-confirm-dialog ws-submission-form';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');

    const title = document.createElement('div');
    title.className = 'ws-confirm-title';
    title.textContent = '投稿信息';

    const hint = document.createElement('p');
    hint.className = 'ws-confirm-text';
    hint.textContent = '作品名和简介会显示在广场卡片上，确认后下载投稿包并打开 GitHub 表单。';

    const nameLabel = document.createElement('label');
    nameLabel.className = 'ws-pack-field';
    const nameTitle = document.createElement('span');
    nameTitle.textContent = '作品名';
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.maxLength = 24;
    nameInput.value = defaults.title;
    nameInput.placeholder = '例如：墨镜柴犬';
    nameLabel.append(nameTitle, nameInput);

    const descLabel = document.createElement('label');
    descLabel.className = 'ws-pack-field';
    const descTitle = document.createElement('span');
    descTitle.textContent = '一句话简介（投稿卡片上显示）';
    const descInput = document.createElement('textarea');
    descInput.rows = 2;
    descInput.maxLength = 180;
    descInput.value = defaults.description;
    descInput.placeholder = '例如：手绘墨镜，白底自动去掉，适合头顶挂点';
    descLabel.append(descTitle, descInput);

    const actions = document.createElement('div');
    actions.className = 'ws-confirm-actions';

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'ws-btn ws-btn-ghost';
    cancel.textContent = '取消';

    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'ws-btn ws-btn-primary';
    ok.textContent = '投稿';

    actions.append(cancel, ok);
    dialog.append(title, hint, nameLabel, descLabel, actions);
    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);
    translateDom(dialog);

    let settled = false;
    const finish = (result: SubmissionFormResult | null): void => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
      if (activeForm === close) activeForm = null;
      resolve(result);
    };

    const close = (): void => finish(null);
    const confirm = (): void =>
      finish({
        title: nameInput.value.trim().slice(0, 24) || defaults.title,
        description: descInput.value.trim().slice(0, 180),
      });
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(null);
      } else if (event.key === 'Enter' && event.target !== descInput) {
        event.preventDefault();
        confirm();
      }
    };

    activeForm = close;
    cancel.addEventListener('click', close);
    ok.addEventListener('click', confirm);
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) finish(null);
    });
    document.addEventListener('keydown', onKeyDown);
    nameInput.select();
    nameInput.focus();
  });
}
