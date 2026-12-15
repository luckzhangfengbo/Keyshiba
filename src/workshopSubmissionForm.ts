import { translateDom } from './workshopI18n';

/**
 * 投稿信息小表单：作品名 + 作者昵称 + 一句话简介 + 标签。
 *
 * 字段与 GitHub 投稿表单（submit-*.yml）一一对应，确认后预填进 Issue。
 * 不用 window.prompt：Tauri 桌面 WebView 不弹原生 JS 对话框（见 workshopConfirm.ts）。
 * DOM 弹窗，桌面 / 浏览器行为一致；文案走中文原文 + translateDom。
 */

let activeForm: (() => void) | null = null;

export interface SubmissionFormDefaults {
  title: string;
  author: string;
  description: string;
  /** 默认标签（逗号分隔展示，可改）。 */
  tags: string[];
}

export interface SubmissionFormResult {
  title: string;
  author: string;
  description: string;
  tags: string[];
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
    hint.textContent = '这些信息会显示在广场卡片上，确认后下载投稿包并打开 GitHub 表单。';

    const makeField = (
      label: string,
      placeholder: string,
      value: string,
      multiline = false,
    ): { label: HTMLLabelElement; input: HTMLInputElement | HTMLTextAreaElement } => {
      const wrap = document.createElement('label');
      wrap.className = 'ws-pack-field';
      const cap = document.createElement('span');
      cap.textContent = label;
      let input: HTMLInputElement | HTMLTextAreaElement;
      if (multiline) {
        const area = document.createElement('textarea');
        area.rows = 2;
        area.maxLength = 180;
        area.value = value;
        input = area;
      } else {
        const single = document.createElement('input');
        single.type = 'text';
        single.value = value;
        input = single;
      }
      input.placeholder = placeholder;
      wrap.append(cap, input);
      return { label: wrap, input };
    };

    const nameField = makeField('作品名', '例如：墨镜柴犬', defaults.title);
    (nameField.input as HTMLInputElement).maxLength = 24;
    const authorField = makeField('作者昵称', '例如：小柴', defaults.author);
    (authorField.input as HTMLInputElement).maxLength = 24;
    const descField = makeField('一句话简介（投稿卡片上显示）', '例如：手绘墨镜，白底自动去掉，适合头顶挂点', defaults.description, true);
    const tagsField = makeField('标签（逗号分隔，1–6 个）', '例如：深色, 手绘', defaults.tags.join(', '));
    (tagsField.input as HTMLInputElement).maxLength = 60;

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
    dialog.append(title, hint, nameField.label, authorField.label, descField.label, tagsField.label, actions);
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
    const confirm = (): void => {
      const tags = tagsField.input.value
        .split(/[,，]/)
        .map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 6);
      finish({
        title: nameField.input.value.trim().slice(0, 24) || defaults.title,
        author: authorField.input.value.trim().slice(0, 24) || defaults.author,
        description: descField.input.value.trim().slice(0, 180),
        tags: tags.length ? tags : defaults.tags,
      });
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(null);
      } else if (event.key === 'Enter' && event.target !== descField.input) {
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
    nameField.input.select();
    nameField.input.focus();
  });
}
