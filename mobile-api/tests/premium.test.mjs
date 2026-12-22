import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const llm = await loadTs('lib/llm.ts');

test('Helium ouvre les textes payés, Haiku tous les autres', () => {
  assert.equal(llm.writingModels(true)[0], 'google/gemini-helium');
  assert.equal(llm.writingModels(true)[1], llm.PRIMARY_MODEL);
  assert.equal(llm.writingModels(false).includes('google/gemini-helium'), false);
  assert.equal(llm.cvModels(true)[0], 'google/gemini-helium');
  assert.equal(llm.cvModels(false)[0], llm.PRIMARY_MODEL);
});

test('Helium réfléchit toujours : effort borné et marge de jetons', () => {
  assert.deepEqual(llm.modelRequestOptions('google/gemini-helium'), { reasoning: { effort: 'medium' } });
  assert.deepEqual(llm.modelRequestOptions('google/gemini-helium', 'low'), { reasoning: { effort: 'low' } });
  assert.ok(llm.outputTokensFor('google/gemini-helium', 2800) > 2800);
});

test('aucun appel IA hors du point d’entrée qui enregistre le coût', () => {
  const files = ['app', 'lib'].flatMap((dir) =>
    fs.readdirSync(path.resolve(dir), { recursive: true }).map((f) => path.join(dir, String(f))),
  );
  const direct = files.filter((f) => /\.tsx?$/.test(f) && fs.readFileSync(f, 'utf8').includes('openrouter.ai/api'));
  assert.deepEqual(direct, [path.join('lib', 'llm.ts')]);
});

test('les routes PDF ne demandent jamais Helium', () => {
  for (const route of ['app/api/ai/pdf-chat/route.ts', 'app/api/ai/pdf-study/route.ts']) {
    assert.doesNotMatch(fs.readFileSync(route, 'utf8'), /PREMIUM|premium|writingModels/);
  }
});

test('un refus d’OpenRouter est écrit dans les logs, et la réponse reste lisible', async () => {
  const realFetch = globalThis.fetch;
  const realError = console.error;
  const logs = [];
  globalThis.fetch = async () => new Response('{"error":"credit"}', { status: 402 });
  console.error = (line) => logs.push(String(line));
  try {
    const response = await llm.openRouterFetch('u', { headers: { 'X-Title': 'Rapport' } });
    assert.equal(await response.text(), '{"error":"credit"}');
  } finally {
    globalThis.fetch = realFetch;
    console.error = realError;
  }
  assert.match(logs[0], /Rapport refused, 402 \(OpenRouter credit too low\)/);
});

test('frais de recharge : l’app et le serveur annoncent le même montant', async () => {
  const rule = (file) => /budgetWithFees = \(amount: number\): number => (.+);/.exec(fs.readFileSync(file, 'utf8'))[1];
  assert.equal(rule('lib/payments.ts'), rule('../src/features/wallet/walletApi.ts'));
});
