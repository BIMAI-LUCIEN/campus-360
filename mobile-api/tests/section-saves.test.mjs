import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const { createSectionSaver } = await loadTs('../src/features/documents/sectionSaves.ts');
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

const setup = (delay = 5) => {
  const sent = [];
  const states = [];
  let offline = false;
  const waiting = [];
  const saver = createSectionSaver({
    delay,
    onState: (s) => states.push(s),
    send: (id, html, reason) => {
      sent.push([id, html, reason]);
      if (offline) return Promise.reject(new Error('réseau'));
      return new Promise((resolve) => waiting.push(resolve));
    },
  });
  return { saver, sent, states, answer: () => waiting.shift()?.(), setOffline: (v) => { offline = v; } };
};

test('une frappe pendant un envoi part après lui, jamais en même temps', async () => {
  const s = setup();
  s.saver.edit('a', '1', { now: true });
  s.saver.edit('a', '2', { now: true });
  s.saver.edit('a', '3', { now: true });
  assert.deepEqual(s.sent.map((x) => x[1]), ['1']);
  s.answer();
  await tick();
  assert.deepEqual(s.sent.map((x) => x[1]), ['1', '3']);
  assert.equal(s.saver.pending('a'), '3');
  s.answer();
  await tick();
  assert.equal(s.saver.pending('a'), undefined);
  assert.equal(s.states.at(-1), 'saved');
});

test('deux sections hors ligne : rien n’est perdu, « Réessayer » envoie les deux', async () => {
  const s = setup();
  s.setOffline(true);
  s.saver.edit('a', 'A', { now: true, reason: 'ai_replace' });
  s.saver.edit('b', 'B', { now: true });
  await tick();
  assert.equal(s.states.at(-1), 'error');
  assert.equal(await s.saver.flush(), false);
  assert.equal(s.saver.pending('a'), 'A');
  s.setOffline(false);
  const flushed = s.saver.flush();
  assert.deepEqual(s.sent.slice(-2), [['a', 'A', 'ai_replace'], ['b', 'B', undefined]], 'le motif survit à l’échec');
  s.answer();
  s.answer();
  assert.equal(await flushed, true);
  assert.equal(s.states.at(-1), 'saved');
});

test('la frappe est regroupée, et flush n’attend pas la pause', async () => {
  const s = setup(1000);
  s.saver.edit('a', '1');
  s.saver.edit('a', '12');
  assert.equal(s.sent.length, 0);
  const flushed = s.saver.flush();
  assert.deepEqual(s.sent.map((x) => x[1]), ['12']);
  s.answer();
  assert.equal(await flushed, true);
});

test('une section supprimée n’est plus envoyée', async () => {
  const s = setup();
  s.saver.edit('a', '1');
  s.saver.forget('a');
  await tick(20);
  assert.equal(s.sent.length, 0);
});
