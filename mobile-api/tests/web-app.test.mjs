import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';

import { loadTs, loadTsWithPackages } from './helpers/load-ts.mjs';

const routes = await loadTs('../src/web/webRoutes.ts');

test('site web : chaque écran a son adresse, aller et retour', () => {
  for (const section of ['home', 'stages', 'applications', 'documents', 'resources', 'explore', 'library', 'account']) {
    assert.equal(routes.sectionForPath(routes.pathForSection(section)), section);
  }
  assert.equal(routes.sectionForPath('/Stages/'), 'stages');
  assert.equal(routes.sectionForPath('/inconnu'), 'home');
  assert.equal(routes.pathForSection('premium'), '/');
});

test('cv-pdf : compte obligatoire, limite de demandes, rendu réservé aux pages non fiables', () => {
  const src = fs.readFileSync(path.resolve('app/api/mobile/stages/cv-pdf/route.ts'), 'utf8');
  assert.match(src, /requireMobileUser\(request\)/);
  assert.match(src, /enforceRateLimit/);
  assert.match(src, /renderClientHtmlToPdf/);
  assert.doesNotMatch(src, /renderHtmlToPdf/);
});

test('renderClientHtmlToPdf : PDF produit, ni script, ni réseau, ni fichier local', { timeout: 60_000 }, async () => {
  const { renderClientHtmlToPdf } = await loadTsWithPackages('lib/pdf-render.ts');
  let hits = 0;
  const server = http.createServer((_req, res) => { hits += 1; res.end('x'); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const pdf = await renderClientHtmlToPdf(`<!DOCTYPE html><html><body><h1>CV Awa</h1>
      <img src="${url}/img"><iframe src="${url}/frame"></iframe><iframe src="file:///etc/passwd"></iframe>
      <script>new Image().src='${url}/script';</script></body></html>`);
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    assert.ok(pdf.length > 1000);
    assert.equal(hits, 0);
  } finally {
    server.close();
  }
});
