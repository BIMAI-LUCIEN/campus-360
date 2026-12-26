import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const llm = await loadTs('lib/llm.ts');

// Plays `openRouterFetch` with fake servers; returns the answer and the calls made.
const play = async ({ key = 'cle-test', openRouter, backup = () => new Response('{"choices":[]}'), body = { model: 'google/gemini-helium', max_tokens: 900 } }) => {
  const real = { fetch: globalThis.fetch, error: console.error, warn: console.warn, key: process.env.FREEMODEL_API_KEY };
  const calls = [];
  const logs = [];
  if (key) process.env.FREEMODEL_API_KEY = key;
  else delete process.env.FREEMODEL_API_KEY;
  console.error = (...line) => logs.push(line.join(' '));
  console.warn = () => {};
  globalThis.fetch = async (url, init) => {
    calls.push({ host: new URL(url).host, auth: init.headers.Authorization, body: JSON.parse(init.body) });
    return calls.at(-1).host === 'openrouter.ai' ? openRouter() : backup();
  };
  try {
    const response = await llm.openRouterFetch('u', { method: 'POST', headers: { Authorization: 'Bearer openrouter', 'X-Title': 'Test' }, body: JSON.stringify(body) });
    return { status: response.status, text: await response.text(), calls, logs };
  } finally {
    globalThis.fetch = real.fetch;
    console.error = real.error;
    console.warn = real.warn;
    if (real.key === undefined) delete process.env.FREEMODEL_API_KEY;
    else process.env.FREEMODEL_API_KEY = real.key;
  }
};

const empty = () => new Response('{"error":"credit"}', { status: 402 });

test('crédit OpenRouter épuisé : le secours répond, avec sa propre clé et son modèle', async () => {
  const run = await play({ openRouter: empty, backup: () => new Response('{"choices":[{"message":{"content":"ok"}}]}') });
  assert.equal(run.status, 200);
  assert.match(run.text, /ok/);
  assert.deepEqual(run.calls.map((c) => c.host), ['openrouter.ai', 'freemodel.in']);
  assert.equal(run.calls[1].auth, 'Bearer cle-test');
  assert.equal(run.calls[1].body.model, llm.BACKUP_MODEL);
  assert.deepEqual(run.calls[1].body.reasoning, { effort: 'low' });
  assert.ok(run.calls[1].body.max_tokens > 900);
});

test('le secours garde l’effort et la longueur déjà demandés', () => {
  const body = JSON.parse(llm.backupBody(JSON.stringify({ model: 'x', max_tokens: 7000, reasoning: { effort: 'high' } })));
  assert.deepEqual(body, { model: llm.BACKUP_MODEL, max_tokens: 7000, reasoning: { effort: 'high' } });
});

test('OpenRouter répond, ou échoue pour une autre raison : jamais de secours', async () => {
  for (const status of [200, 429, 500]) {
    const run = await play({ openRouter: () => new Response('{"choices":[]}', { status }) });
    assert.equal(run.calls.length, 1);
    assert.equal(run.status, status);
  }
});

test('sans clé, ou secours refusé : le refus d’OpenRouter revient, écrit dans les logs', async () => {
  const off = await play({ key: null, openRouter: empty });
  assert.equal(off.calls.length, 1);
  assert.equal(off.status, 402);
  const refused = await play({ openRouter: empty, backup: () => new Response('tokens_exhausted', { status: 402 }) });
  assert.equal(refused.status, 402);
  assert.match(refused.text, /credit/);
  assert.ok(refused.logs.some((line) => /FreeModel backup refused, 402: tokens_exhausted/.test(line)));
});
