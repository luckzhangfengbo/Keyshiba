import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, ws: false },
});
after(() => vite.close());

const { createTypingPerformance } = await vite.ssrLoadModule('/src/typingPerformance.ts');
const memory = await vite.ssrLoadModule('/src/companionMemory.ts');
const { AgentCompanionController } = await vite.ssrLoadModule('/src/agentCompanion.ts');
const { BUILTIN_WEB_CATS } = await vite.ssrLoadModule('/src/builtinCats.ts');
const { deriveDetails, buildStoryTemplate, buildMcpPrompt } = await vite.ssrLoadModule('/src/tryonCards.ts');
const { getCollectionCards, seedCollection, expectedLitCount, SEASON_ORDER } = await vite.ssrLoadModule(
  '/src/seasonCollection.ts',
);

function installStorage() {
  const map = new Map();
  const storage = {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  };
  globalThis.localStorage = storage;
  return map;
}

function makeMemory() {
  delete globalThis.localStorage;
  memory.clearMemory();
  installStorage();
  return memory.createEmptyMemory(1_700_000_000_000);
}

function makeTarget() {
  const calls = [];
  const target = {
    onKeyDown: (vk, repeat) => calls.push(['down', vk, repeat]),
    onKeyUp: (vk) => calls.push(['up', vk]),
    triggerWakeDemo: () => calls.push(['wake']),
    triggerHappyDemo: (duration) => calls.push(['happy', duration]),
    triggerCrossDemo: () => calls.push(['cross']),
    triggerDizzyDemo: (duration) => calls.push(['dizzy', duration]),
    triggerCuriousDemo: (duration) => calls.push(['curious', duration]),
    triggerSleepDemo: () => calls.push(['sleep']),
    triggerTailPokeDemo: () => calls.push(['tailPoke']),
  };
  return { target, calls };
}

test('typing performance maps special keys and converts 2D/3D durations', () => {
  const { target, calls } = makeTarget();
  let now = 0;
  const typing = createTypingPerformance({
    is3d: () => false,
    now: () => now,
    getTarget: () => target,
    recordSample: () => {},
    schedule: () => 0,
    cancel: () => {},
  });

  assert.equal(typing.onRealKeyDown({ vk: 0x20 }), true);
  now += 1000;
  typing.onRealKeyDown({ vk: 0x0d });
  now += 1000;
  typing.onRealKeyDown({ vk: 0x08 });
  now += 1000;
  typing.onRealKeyDown({ vk: 0x1b });

  assert.deepEqual(calls.filter((c) => c[0] !== 'down' && c[0] !== 'up'), [
    ['wake'],
    ['happy', 900],
    ['cross'],
    ['dizzy', 1200],
  ]);

  const three = makeTarget();
  const typing3d = createTypingPerformance({
    is3d: () => true,
    now: () => 5000,
    getTarget: () => three.target,
    recordSample: () => {},
    schedule: () => 0,
    cancel: () => {},
  });
  typing3d.onRealKeyDown({ vk: 0x20 });
  assert.deepEqual(three.calls.at(-1), ['wake']);
});

test('typing performance honors repeat, privacy, modifier and blocked guards', () => {
  const { target, calls } = makeTarget();
  const typing = createTypingPerformance({
    is3d: () => false,
    now: () => 100,
    getTarget: () => target,
    recordSample: () => {},
    schedule: () => 0,
    cancel: () => {},
  });

  assert.equal(typing.onRealKeyDown({ vk: 0x20, repeat: true }), false);
  assert.equal(typing.onRealKeyDown({ vk: 0x20, privacyActive: true }), false);
  assert.equal(typing.onRealKeyDown({ vk: 0x10 }), false);
  assert.equal(typing.onRealKeyDown({ vk: 0x20, blocked: true }), false);
  assert.equal(calls.length, 0);

  typing.pause();
  assert.equal(typing.onRealKeyDown({ vk: 0x20 }), false);
  typing.resume();
  assert.equal(typing.onRealKeyDown({ vk: 0x20 }), true);
});

test('typing performance reacts to a burst and records coarse samples', () => {
  const { target, calls } = makeTarget();
  let now = 1000;
  const samples = [];
  const typing = createTypingPerformance({
    is3d: () => false,
    now: () => now,
    getTarget: () => target,
    recordSample: (sample) => samples.push(sample),
    schedule: () => 0,
    cancel: () => {},
    isNight: () => true,
    isWeekend: () => false,
  });

  for (let i = 0; i < 8; i += 1) {
    typing.onRealKeyDown({ vk: 0x41 + i });
    now += 100;
  }

  assert.ok(calls.some((c) => c[0] === 'curious'));
  assert.equal(samples.length, 8);
  assert.ok(samples.every((sample) => sample.isNight === true && sample.isWeekend === false));
  assert.ok(samples.every((sample) => typeof sample.continuousMs === 'number'));
});

test('companion memory unlocks milestones without storing raw keys', () => {
  makeMemory();
  memory.recordSettingsSnapshot({ catBreed: 'black', petOutfit: 'classic', treatFedCount: 1 });
  memory.recordSettingsSnapshot({ catBreed: 'ragdoll' });
  memory.recordSettingsSnapshot({ catBreed: 'tabby' });
  memory.recordAgentEvent({ kind: 'status', status: 'done' });
  memory.recordAgentEvent({ kind: 'status', status: 'error' });
  memory.recordAgentEvent({ kind: 'status', status: 'done' });

  const state = memory.loadMemory();
  const cards = memory.getMemoryCards(state);
  const unlocked = new Set(cards.filter((card) => card.unlocked).map((card) => card.id));
  assert.ok(unlocked.has('first-meet'));
  assert.ok(unlocked.has('first-treat'));
  assert.ok(unlocked.has('three-friends'));
  assert.ok(unlocked.has('first-done'));
  assert.ok(unlocked.has('error-recovered'));

  const serialized = JSON.stringify(state);
  assert.equal(/'vk'|"vk"|rawKeys|keyLog/.test(serialized), false);
  assert.equal(state.totalKeys, 0);
});

test('companion memory derives persona and seeds all/partial states', () => {
  makeMemory();
  const state = memory.seedMemory('all');
  assert.equal(memory.getMemoryCards(state).every((card) => card.unlocked), true);
  assert.match(memory.derivePersona(state), /夜猫型|专注型/);

  const partial = memory.seedMemory('partial');
  assert.equal(memory.getMemoryCards(partial).some((card) => card.unlocked), true);
  assert.equal(memory.getMemoryCards(partial).some((card) => !card.unlocked), true);
});

test('agent status demos are de-duplicated per session but still switch actions', () => {
  const { target, calls } = makeTarget();
  const agent = new AgentCompanionController({
    bubbleEl: null,
    getTarget: () => target,
    is3DTarget: () => false,
    allowSound: () => false,
    isTypingBlocked: () => false,
  });

  agent.handleEvent({ kind: 'status', status: 'thinking', session: 's1', ts: 1 });
  agent.handleEvent({ kind: 'status', status: 'thinking', session: 's1', ts: 2 });
  agent.handleEvent({ kind: 'status', status: 'done', session: 's1', ts: 3 });
  agent.handleEvent({ kind: 'status', status: 'error', session: 's1', ts: 4 });

  const demos = calls.filter((c) => c[0] !== 'down' && c[0] !== 'up');
  assert.deepEqual(demos, [['curious', 2600], ['happy', 2800], ['cross']]);
});

test('agent actions include wag and privacy suppresses demos', () => {
  const { target, calls } = makeTarget();
  const agent = new AgentCompanionController({
    bubbleEl: null,
    getTarget: () => target,
    is3DTarget: () => false,
    allowSound: () => false,
    isTypingBlocked: () => false,
  });

  agent.handleEvent({ kind: 'action', action: 'wag', session: 's1', ts: 1 });
  assert.deepEqual(calls.at(-1), ['happy', 2200]);

  const before = calls.length;
  agent.setPrivacyMode(true);
  agent.handleEvent({ kind: 'status', status: 'done', session: 's1', ts: 2 });
  assert.equal(calls.length, before);
});

test('try-on cards derive details, story and MCP prompt', () => {
  const cat = BUILTIN_WEB_CATS[0];
  const details = deriveDetails(cat);
  assert.ok(details.length >= 3);
  const story = buildStoryTemplate(cat, details);
  assert.ok(story.length > 10);
  const prompt = buildMcpPrompt(cat, story);
  assert.match(prompt, /upsert_cat/);
  assert.match(prompt, /CatSkinConfig/);
});

test('season collection covers all skin sets and seed counts', () => {
  makeMemory();
  const cards = getCollectionCards();
  assert.equal(cards.length, 11);
  assert.equal(SEASON_ORDER.length, 5);

  const partial = seedCollection('partial');
  const partialCards = getCollectionCards(partial);
  assert.equal(partialCards.filter((card) => card.lit).length, expectedLitCount('partial'));
  assert.ok(partialCards.some((card) => card.lit));
  assert.ok(partialCards.some((card) => !card.lit));

  const none = seedCollection('none');
  assert.equal(getCollectionCards(none).filter((card) => card.lit).length, 1);
});
