import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const { findAcronyms, fillAcronyms } = await loadTsWithPackages('lib/acronyms.ts', ['lib/document-style.ts', 'lib/document-cover.ts', 'lib/document-render.ts', 'lib/writing-rules.ts']);
const EMPTY = '<table><thead><tr><th>Sigle</th><th>Signification</th></tr></thead><tbody><tr><td>[À COMPLÉTER : sigle]</td><td>[À COMPLÉTER : signification]</td></tr></tbody></table>';
const rows = (html) => Array.from(html.matchAll(/<tr><td>(.*?)<\/td><td>(.*?)<\/td><\/tr>/g), (m) => [m[1], m[2]]);

test('les sigles du texte sont trouvés, pas les noms, les titres ni les repères', () => {
  const html = '<h1>BON DE COMMANDE</h1><p>L’UML et le MVC, partie II, chez TALLA Awa. OK. MySQL 8. [À COMPLÉTER : code NIU]</p><aside class="doc-ai-suggestion">Schéma GED</aside><p>UML encore, B2B.</p>';
  assert.deepEqual(findAcronyms(html, ['TALLA Awa']), ['B2B', 'MVC', 'UML']);
});

test('signification : celle du texte, sinon connue, sinon un crochet', () => {
  const text = '<p>Le fichier des opérations de caisse (FOC) et le SAV (service après-vente) suivent l’UML. Le directeur (XYZ) aussi.</p>';
  const html = fillAcronyms(EMPTY, text, text);
  assert.deepEqual(rows(html), [
    ['FOC', 'Fichier des opérations de caisse'],
    ['SAV', 'Service après-vente'],
    ['UML', 'Unified Modeling Language'],
    ['XYZ', '[À COMPLÉTER : signification de XYZ]'],
  ]);
  assert.match(html, /<th>Sigle<\/th>/);
});

test('les lignes de l’étudiant restent, seuls les sigles nouveaux s’ajoutent', () => {
  const mine = EMPTY.replace(/<tbody>.*<\/tbody>/, '<tbody><tr><td>UML</td><td>Ma définition</td></tr></tbody>');
  const next = fillAcronyms(mine, '<p>UML et MVC</p>', '');
  assert.deepEqual(rows(next), [['MVC', 'Modèle-Vue-Contrôleur'], ['UML', 'Ma définition']]);
  assert.equal(fillAcronyms(next, '<p>UML et MVC</p>', ''), null, 'rien de nouveau');
  assert.equal(fillAcronyms('<p>UML : langage</p>', '<p>MVC</p>', ''), null, 'écrite autrement : intacte');
  assert.deepEqual(rows(fillAcronyms('', '<p>PME</p>', '')), [['PME', 'Petites et moyennes entreprises']]);
  assert.equal(fillAcronyms(EMPTY, '<p>Aucun.</p>', ''), null);
});

test('la rédaction reprend le nom du compte et complète les sigles, sans écraser la garde', () => {
  const route = fs.readFileSync('app/api/mobile/documents/generate-full/route.ts', 'utf8');
  assert.match(route, /!foundCover\.studentName\?\.trim\(\) && !user\.name\.includes\('@'\)/);
  assert.match(route, /mergeCover\(cover\.rows\[0\]\?\.cover_data, foundCover\)/);
  assert.match(route, /completeAcronyms\(client, documentId, outcome\.done/);
});
