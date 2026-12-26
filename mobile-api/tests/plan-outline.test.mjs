import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const { planOutline } = await loadTs('../src/features/documents/planOutline.ts');

test('le plan de l’IA donne ses parties, sans son titre ni les sous-parties', () => {
  assert.deepEqual(planOutline('# Plan détaillé\n## Introduction\n## Chapitre 1 : Port\n### 1.1 Histoire\n### 1.2 Services\n## Conclusion'), ['Introduction', 'Chapitre 1 : Port', 'Conclusion']);
  assert.deepEqual(planOutline('# Mémoire sur le port\n## Problématique\n## **Chapitre 1 : Port**\n## Chapitre 2 : Missions'), ['Chapitre 1 : Port', 'Chapitre 2 : Missions']);
  assert.deepEqual(planOutline('1. Introduction\n2) Missions\n- détail'), ['Introduction', 'Missions']);
  assert.deepEqual(planOutline('Chapitre 1 : A\nChapitre 2 : B'), ['Chapitre 1 : A', 'Chapitre 2 : B']);
  assert.deepEqual(planOutline('rien'), []);
});
