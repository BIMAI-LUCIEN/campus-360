// Pictures of the offers shown in frames (src/features/stages/offerVisuals.ts).
import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const visuals = await loadTs('../src/features/stages/offerVisuals.ts');
const offer = (id, title, description = '') => ({ id, title, description, company: { industry: 'Non précisé' } });

test('le titre décide de la photo, pas un mot perdu dans la description', () => {
  const accountant = visuals.getWorkspacePhotos(offer('a', 'Assistant(e) comptable'));
  const lost = visuals.getWorkspacePhotos(offer('b', 'Assistant(e) comptable', 'Maîtrise des outils informatiques et du web, réseau, mobile'));
  const developer = visuals.getWorkspacePhotos(offer('c', 'Développeur web'));
  assert.deepEqual(lost, accountant);
  assert.notDeepEqual(developer, accountant);
});

test('« compétences » et « support » ne donnent ni marketing ni logistique', () => {
  const neutral = visuals.getWorkspacePhotos(offer('a', 'Offre de stage'));
  assert.deepEqual(visuals.getWorkspacePhotos(offer('b', 'Offre de stage', 'compétences, support, compétences, support')), neutral);
});

test('dans la grille, deux offres proches n’ont pas la même photo', () => {
  const jobs = Array.from({ length: 40 }, (_, i) => offer(`offre-${i * 7}`, 'Stagiaire commercial'));
  const photos = visuals.assignSectorPhotos(jobs);
  const list = jobs.map((job) => photos.get(job.id));
  list.forEach((photo, i) => assert.ok(!list.slice(Math.max(0, i - 3), i).includes(photo), `cadre ${i}`));
});

test('l’affiche de l’offre passe avant la photo du secteur', () => {
  const job = { ...offer('a', 'Développeur web'), flyerUrl: 'https://exemple.test/affiche.jpg' };
  assert.equal(visuals.getRotatingJobBanner(job), job.flyerUrl);
  assert.notEqual(visuals.getSectorFallbackBanner(job), job.flyerUrl);
});
