// Speed helpers of the app (src/lib): image sizes and requests started before a screen opens.
import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const { sizedImage, tinyImage } = await loadTs('../src/lib/imageUrl.ts');
const { prefetchOnce } = await loadTs('../src/lib/prefetchOnce.ts');

const photo = 'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=900&auto=format&fit=crop&q=80';
const page = 'https://res.cloudinary.com/demo/image/upload/pg_1,c_limit,w_480,q_auto,f_auto/v12/annales/bw_90_maths.jpg';
const flyer = 'https://scontent.xx.fbcdn.net/v/t39/1_n.jpg?stp=dst-jpg&oh=00_AQX&oe=6B32';

test('une photo est demandée à la taille de l’écran, en WebP sur téléphone', () => {
  assert.match(sizedImage(photo, 260, 2), /\?w=640&fm=webp&/);
  assert.match(sizedImage(photo, 260, 3.5), /\?w=640&/, 'la densité est plafonnée à 2');
  assert.match(sizedImage(photo, 2000, 2), /\?w=1080&/);
});

test('une affiche signée n’est jamais modifiée : son lien ne marcherait plus', () => {
  assert.equal(sizedImage(flyer, 260, 2), flyer);
  assert.equal(tinyImage(flyer), null);
});

test('version floue : même page du PDF, nom de fichier intact', () => {
  assert.equal(tinyImage(page), page.replace('w_480', 'w_24'));
  assert.equal(tinyImage('https://res.cloudinary.com/demo/image/upload/v12/bw_90.jpg'), null);
  assert.match(tinyImage(photo), /\?w=24&/);
});

test('préchargement : l’écran prend la réponse déjà demandée, une seule fois', async () => {
  let calls = 0;
  const request = prefetchOnce(async () => ++calls);
  request.start();
  request.start();
  assert.equal(await request.take(), 1);
  assert.equal(await request.take(), 2, 'un rafraîchissement redemande au serveur');
});

test('préchargement : abandonné à la déconnexion, et l’erreur arrive à l’écran', async () => {
  let calls = 0;
  const request = prefetchOnce(async () => ++calls);
  request.start();
  request.drop();
  assert.equal(await request.take(), 2);
  const broken = prefetchOnce(async () => { throw new Error('coupé'); });
  broken.start();
  await assert.rejects(broken.take(), /coupé/);
});
