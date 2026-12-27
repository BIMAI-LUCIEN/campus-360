import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';

const { STUDY_FIELDS, STUDY_FIELD_LABELS, OTHER_FIELD, isDocumentField, outlineFor, fieldFromProfile } = await loadTs('lib/document-outlines.ts');
const { classifySection } = await loadTsWithPackages('lib/document-render.ts', ['lib/document-style.ts', 'lib/document-cover.ts']);

test('chaque filière a un plan complet pour le rapport et le mémoire', () => {
  for (const kind of ['stage', 'memoire']) {
    for (const field of STUDY_FIELDS) {
      const outline = outlineFor(kind, field);
      const kinds = outline.map((title) => classifySection(title).kind);
      const where = `${kind}/${field}`;
      assert.equal(outline[0], 'Page de garde', where);
      for (const expected of ['dedication', 'acknowledgements', 'toc', 'abbreviations', 'lists']) {
        assert.ok(kinds.includes(expected), `${where} : ${expected} manquant`);
      }
      assert.ok(outline.includes('Introduction générale'), where);
      assert.ok(outline.filter((t) => /^Chapitre \d+ : /.test(t)).length >= 3, `${where} : chapitres`);
      assert.deepEqual(outline.slice(-4), ['Conclusion générale', 'Références bibliographiques', 'Annexes', 'Table des matières'], where);
      assert.equal(new Set(outline).size, outline.length, `${where} : doublon`);
    }
  }
  assert.ok(outlineFor('memoire', 'gestion').includes('Abstract'));
  assert.deepEqual(outlineFor('stage', 'btp').slice(1, 10), ['Dédicace', 'Remerciements', 'Sommaire', 'Résumé', 'Abstract', 'Liste des figures', 'Liste des tableaux', 'Liste des abréviations', 'Introduction générale']);
});

test('les plans diffèrent selon la filière', () => {
  const chapters = (field) => outlineFor('stage', field).filter((t) => t.startsWith('Chapitre')).join('|');
  assert.notEqual(chapters('informatique'), chapters('gestion'));
  assert.notEqual(chapters('btp'), chapters('marketing'));
});

test('fieldFromProfile devine la filière depuis le profil', () => {
  assert.equal(fieldFromProfile('Faculté des Sciences', 'Licence 3 Informatique'), 'informatique');
  assert.equal(fieldFromProfile('Sciences Économiques et de Gestion', 'Master 1'), 'gestion');
  assert.equal(fieldFromProfile('ESSEC', 'BTS Marketing-Commerce-Vente'), 'marketing');
  assert.equal(fieldFromProfile('École Nationale Supérieure Polytechnique', 'Génie civil'), 'btp');
  assert.equal(fieldFromProfile('Faculté des Sciences Juridiques et Politiques'), 'droit');
  assert.equal(fieldFromProfile('', null, undefined), null);
});

test('les 14 filières du profil : la bonne, ou à demander ; jamais gestion par défaut', () => {
  const source = fs.readFileSync(path.resolve('../src/features/onboarding/academicCatalog.ts'), 'utf8');
  const names = Array.from(source.slice(source.indexOf('FACULTIES')).matchAll(/^    name: '([^']+)'/gm), (m) => m[1]);
  const expected = {
    'Informatique & Génie Logiciel': 'informatique',
    'Réseaux & Télécommunications': 'informatique',
    'Data & Intelligence Artificielle': 'informatique',
    'Génie Électrique & Énergie': 'genie_electrique',
    'Génie Civil & BTP': 'btp',
    'Comptabilité, Finance & Audit': 'gestion',
    'Marketing, Communication & Commerce': 'marketing',
    'Gestion des Ressources Humaines': 'gestion',
    'Droit & Sciences Politiques': 'droit',
    'Logistique & Transport': null,
    'Économie & Gestion': 'gestion',
    'Médecine, Pharmacie & Santé': 'sante',
    'Agronomie & Agro-industrie': 'agronomie',
    'Design & Multimédia': null,
  };
  assert.deepEqual([...names].sort(), Object.keys(expected).sort(), 'le catalogue du profil a changé : compléter ce test');
  for (const name of names) assert.equal(fieldFromProfile(name, 'Licence 3', 'Université de Douala'), expected[name], name);
  assert.equal(fieldFromProfile('Maintenance industrielle', 'BTS'), 'genie_electrique');
  assert.equal(fieldFromProfile('Sciences de l’éducation', 'Master 1'), 'education');
  assert.equal(fieldFromProfile('Théologie', 'Licence 2'), null);
});

test('« Autre filière » a un plan neutre, à part des filières proposées', () => {
  assert.ok(!STUDY_FIELDS.includes(OTHER_FIELD) && isDocumentField(OTHER_FIELD) && !isDocumentField('cuisine'));
  for (const kind of ['stage', 'memoire']) assert.ok(outlineFor(kind, OTHER_FIELD).filter((t) => t.startsWith('Chapitre')).length >= 4);
  for (const field of STUDY_FIELDS) assert.ok(STUDY_FIELD_LABELS[field], field);
});

test('la copie de l’app est identique aux plans du serveur', () => {
  const server = fs.readFileSync(path.resolve('lib/document-outlines.ts'), 'utf8');
  const client = fs.readFileSync(path.resolve('../src/features/documents/documentOutlines.ts'), 'utf8');
  assert.equal(client, server, 'modifier les deux fichiers ensemble');
});
