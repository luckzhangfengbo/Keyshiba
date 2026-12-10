/**
 * dev-only 陪伴行为审计页驱动器。
 * 用真实 2D 引擎验证打字即表演与 Agent 状态微表情，不监听系统键盘。
 */

import { KeyShibaEngine } from './catEngine.ts';
import { BUILTIN_WEB_CATS } from './builtinCats.ts';
import { catAudio } from './audio.ts';
import { AgentCompanionController } from './agentCompanion.ts';
import { createTypingPerformance, type TypingAction } from './typingPerformance.ts';

interface AuditResult {
  pass: boolean;
  checks: Record<string, boolean>;
  values: Record<string, unknown>;
}

interface AuditWindowApi {
  __ready: boolean;
  __sendKey: (vk: number) => void;
  __sendBurst: () => void;
  __sendAgent: (status: string) => void;
  __setBlocked: (blocked: boolean) => void;
  __freeze: () => void;
  __audit: () => AuditResult;
}

const auditWindow = window as unknown as AuditWindowApi;
const canvas = document.getElementById('cat') as HTMLCanvasElement;
const logEl = document.getElementById('log') as HTMLPreElement;
const statusEl = document.getElementById('status') as HTMLElement;
const badgeEl = document.getElementById('badge') as HTMLElement;
const blockedEl = document.getElementById('blocked') as HTMLInputElement;

catAudio.setMuted(true);
catAudio.setMasterVolume(0);
catAudio.setEnabled(false);

const engine = new KeyShibaEngine(canvas, { embedded: true });
engine.setFpsCap(30);
engine.setCatAppearance('black', BUILTIN_WEB_CATS[0]);
engine.setPetOutfit('classic', true);
engine.start();

let blocked = false;
let frozen = false;
let log: string[] = [];
let lastAgentStatus = 'idle';
const actions: Array<{ source: string; action: string; at: number }> = [];

function renderLog(): void {
  logEl.textContent = log.slice(-28).join('\n');
}

function pushLog(line: string): void {
  log.push(line);
  if (log.length > 120) log.shift();
  renderLog();
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function recordAction(source: string, action: string): void {
  actions.push({ source, action, at: Date.now() });
  if (actions.length > 80) actions.shift();
  pushLog(`${new Date().toLocaleTimeString()}  ${source.padEnd(6)} → ${action}`);
  setStatus(`${source} · ${action}`);
}

const typing = createTypingPerformance({
  is3d: () => false,
  getTarget: () => engine,
  emit: (action: TypingAction) => recordAction('typing', action),
  recordSample: () => {},
});

const agent = new AgentCompanionController({
  bubbleEl: null,
  getTarget: () => engine,
  is3DTarget: () => false,
  allowSound: () => false,
  isTypingBlocked: () => blocked,
});

function sendKey(vk: number): void {
  if (frozen) return;
  engine.onKeyDown(vk, false);
  typing.onRealKeyDown({ vk, blocked });
  window.setTimeout(() => {
    engine.onKeyUp(vk);
    typing.onKeyUp(vk);
  }, 55);
}

function sendBurst(): void {
  const keys = [0x41, 0x53, 0x44, 0x46, 0x47, 0x4a, 0x4b, 0x48];
  keys.forEach((vk, index) => {
    window.setTimeout(() => sendKey(vk), index * 70);
  });
}

function sendAgent(status: string): void {
  if (frozen) return;
  lastAgentStatus = status;
  agent.handleEvent({
    kind: 'status',
    status,
    session: 'audit',
    source: 'audit',
    text:
      status === 'thinking'
        ? '正在想下一步…'
        : status === 'done'
          ? '任务完成！'
          : status === 'error'
            ? '任务出错了'
            : status,
    ts: Date.now(),
  });
  pushLog(`${new Date().toLocaleTimeString()}  agent  → ${status}${blocked ? ' (blocked)' : ''}`);
  setStatus(`agent · ${status}`);
}

function audit(): AuditResult {
  const ctx = canvas.getContext('2d');
  let ink = 0;
  if (ctx) {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) ink += 1;
    }
  }
  const typingState = typing.getAuditState();
  const checks = {
    canvas: ink > 4000,
    actions: actions.length > 0,
    typing: typingState.paused === false,
    agent: lastAgentStatus !== 'idle',
  };
  return {
    pass: Object.values(checks).every(Boolean),
    checks,
    values: {
      ink,
      actions: actions.length,
      typingState,
      lastAgentStatus,
      blocked,
    },
  };
}

document.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((button) => {
  button.addEventListener('click', () => sendKey(Number(button.dataset.key)));
});
document.querySelectorAll<HTMLButtonElement>('[data-agent]').forEach((button) => {
  button.addEventListener('click', () => sendAgent(button.dataset.agent || 'thinking'));
});
document.querySelector<HTMLButtonElement>('[data-burst]')?.addEventListener('click', sendBurst);
blockedEl.addEventListener('change', () => {
  blocked = blockedEl.checked;
  pushLog(`${new Date().toLocaleTimeString()}  guard  → ${blocked ? 'blocked' : 'clear'}`);
});
document.getElementById('reset')?.addEventListener('click', () => {
  log = [];
  actions.length = 0;
  lastAgentStatus = 'idle';
  blockedEl.checked = false;
  blocked = false;
  typing.resume();
  renderLog();
  setStatus('idle');
});
document.getElementById('freeze')?.addEventListener('click', () => {
  if (frozen) return;
  frozen = true;
  engine.stop();
  pushLog(`${new Date().toLocaleTimeString()}  engine → freeze`);
  setStatus('frozen');
  badgeEl.textContent = 'frozen';
});
document.getElementById('audit')?.addEventListener('click', () => {
  pushLog(`${new Date().toLocaleTimeString()}  audit  → ${JSON.stringify(audit())}`);
});

auditWindow.__ready = true;
auditWindow.__sendKey = sendKey;
auditWindow.__sendBurst = sendBurst;
auditWindow.__sendAgent = sendAgent;
auditWindow.__setBlocked = (value: boolean) => {
  blocked = Boolean(value);
  blockedEl.checked = blocked;
};
auditWindow.__freeze = () => {
  if (frozen) return;
  frozen = true;
  engine.stop();
  badgeEl.textContent = 'frozen';
};
auditWindow.__audit = audit;

pushLog('ready · 点击按键或 Agent 状态开始审计');
setStatus('ready');
window.setTimeout(() => sendKey(0x20), 350);
window.setTimeout(() => sendAgent('thinking'), 850);
window.setTimeout(() => {
  const result = audit();
  pushLog(`${new Date().toLocaleTimeString()}  audit  → ${JSON.stringify(result)}`);
  setStatus(result.pass ? 'audit pass' : 'audit fail');
  badgeEl.textContent = result.pass ? 'audit pass' : 'audit fail';
}, 1300);
