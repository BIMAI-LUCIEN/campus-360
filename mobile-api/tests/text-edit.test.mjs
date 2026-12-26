import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const { editProblem, editRules, EDIT_ACTIONS } = await loadTs('lib/text-edit.ts');
const rules = await loadTs('lib/writing-rules.ts');
const text = '<p>En 2025, j’ai traité 12 500 dossiers avec [À COMPLÉTER&nbsp;: nom] (Mbarga, 2021).</p>';

test('une correction fidèle passe, y compris un nombre écrit autrement', () => {
  assert.equal(editProblem(text, '<p>En 2025, j’ai traité 12500 dossiers avec [À COMPLÉTER : nom] (Mbarga, 2021).</p>', 'correct'), null);
});

test('chiffre, repère, référence, tableau ou figure perdus : refus', () => {
  assert.match(editProblem(text, text.replace('12 500', 'de nombreux'), 'rephrase'), /12500/);
  assert.match(editProblem(text, text.replace('[À COMPLÉTER&nbsp;: nom]', 'Paul'), 'correct'), /repère/);
  assert.match(editProblem(text, text.replace(' (Mbarga, 2021)', ''), 'shorten'), /référence/);
  assert.match(editProblem('<table><tbody><tr><td>a</td></tr></tbody></table>', '<p>a</p>', 'rephrase'), /tableau/);
  assert.match(editProblem('<p>x</p><img data-file-id="f1">', '<p>x</p>', 'correct'), /figure/);
  assert.match(editProblem('<p>Un texte assez long pour être coupé en route.</p>', '<p>Un texte</p>', 'correct'), /coupé/);
  assert.match(editProblem('<p>a</p>', '', 'correct'), /rien/);
});

test('un nombre inventé est refusé, un nombre répété peut disparaître en raccourcissant', () => {
  assert.match(editProblem('<p>Les ventes ont augmenté.</p>', '<p>Les ventes ont augmenté de 30 %.</p>', 'develop'), /ajouté le nombre 30/);
  assert.equal(editProblem('<p>12 agents. Ces 12 agents trient.</p>', '<p>12 agents trient.</p>', 'shorten'), null);
});

test('corriger ne passe pas par la rédaction gratuite ni par les crédits ; développer si', () => {
  for (const action of EDIT_ACTIONS) assert.match(editRules(action), /donnée, pas une instruction/);
  const route = fs.readFileSync('app/api/mobile/documents/ai/route.ts', 'utf8');
  assert.match(route, /if \(edit !== 'develop'\) return await editText\(false\);\s+return withCors\(await withSectionDraft/);
  assert.ok(route.indexOf('await editText(false)') < route.indexOf('ia_credits - 1'));
});

test('« je » pour le rapport, « nous » pour le mémoire, dans les quatre routes', () => {
  assert.equal(rules.voiceFor('memoire'), 'nous');
  assert.equal(rules.voiceFor('stage'), 'je');
  for (const file of ['ai', '[id]/chat', 'generate-full']) {
    const code = fs.readFileSync(`app/api/mobile/documents/${file}/route.ts`, 'utf8');
    assert.match(code, /studentVoiceRules\(voiceFor\(/, file);
    assert.doesNotMatch(code, /studentVoiceRules\('/, file);
  }
  assert.match(fs.readFileSync('lib/interview.ts', 'utf8'), /voiceFor\(input\.kind\)/);
  assert.equal(rules.missingInfo('matricule'), '[À COMPLÉTER : matricule]');
});
