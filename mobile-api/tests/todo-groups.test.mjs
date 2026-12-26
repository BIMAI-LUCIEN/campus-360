import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const { coverSuggestion, todoItems } = await loadTs('../src/features/documents/todoGroups.ts');
const gap = (label, occurrence = 0) => ({ raw: `[${label}]`, label, kind: 'gap', occurrence });

test('la page de garde propose une valeur pour le bon repère seulement', () => {
  const cover = { company: 'Alpha SARL', studentName: 'Awa', tutorAcademic: 'Dr N', tutorCorporate: 'M. K', school: '[école]' };
  assert.equal(coverSuggestion('nom de l’entreprise', cover), 'Alpha SARL');
  assert.equal(coverSuggestion("Nom de l'entreprise d'accueil", cover), 'Alpha SARL');
  assert.equal(coverSuggestion('nom et prénom', cover), 'Awa');
  assert.equal(coverSuggestion('encadreur académique', cover), 'Dr N');
  assert.equal(coverSuggestion('encadreur professionnel', cover), 'M. K');
  assert.equal(coverSuggestion("nombre d'employés de l'entreprise", cover), undefined);
  assert.equal(coverSuggestion('établissement', cover), undefined, 'un champ encore entre crochets ne sert pas');
});

test('remplir un repère garde la ligne des autres', () => {
  const before = todoItems([{ sectionId: 's', title: 'S', todos: [gap('nom'), gap('date'), gap('nom', 1)] }], {});
  assert.deepEqual(before[0].items.map((i) => i.total), [2, 1, 2]);
  const after = todoItems([{ sectionId: 's', title: 'S', todos: [gap('date'), gap('nom')] }], {});
  assert.deepEqual(after[0].items.map((i) => i.key), before[0].items.slice(1).map((i) => i.key));
});
