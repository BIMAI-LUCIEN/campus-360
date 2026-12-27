import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

// Files that exist twice (server and app) and must stay identical, except for the
// import paths, which follow each side's naming.
const PAIRS = [
  ['lib/document-render.ts', '../src/features/documents/documentRender.ts'],
  ['lib/document-cover.ts', '../src/features/documents/documentCover.ts'],
  ['lib/source-citations.ts', '../src/features/documents/sourceCitations.ts'],
  ['lib/document-numbering.ts', '../src/features/documents/documentNumbering.ts'],
  ['lib/citation-style.ts', '../src/features/documents/citationStyle.ts'],
  ['lib/writing-length.ts', '../src/features/documents/writingLength.ts'],
];

const IMPORTS = [
  ["'./documentStyle'", "'./document-style'"],
  ["'./documentCover'", "'./document-cover'"],
  ["'./documentRender'", "'./document-render'"],
  ["'./citationStyle'", "'./citation-style'"],
];

const read = (file) => fs.readFileSync(path.resolve(file), 'utf8').replace(/\r\n/g, '\n');

for (const [server, client] of PAIRS) {
  test(`${path.basename(client)} est identique à ${server}`, () => {
    let copy = read(client);
    for (const [from, to] of IMPORTS) copy = copy.split(from).join(to);
    assert.equal(copy, read(server), 'modifier les deux fichiers ensemble');
  });
}

const VIEWER_COPIES = [
  '../public/pdf-viewer.html',
  '../recruiter-web/public/pdf-viewer.html',
  '../landing-site/public/pdf-viewer.html',
];

test('les 4 copies de pdf-viewer.html sont identiques', () => {
  const reference = read('public/pdf-viewer.html');
  for (const copyPath of VIEWER_COPIES) {
    assert.equal(read(copyPath), reference, `${copyPath} diffère de mobile-api/public/pdf-viewer.html`);
  }
});

test('l’éditeur, l’aperçu et la garde par blocs ne contiennent aucune couleur écrite en dur', () => {
  for (const file of ['../src/features/documents/editorTemplate.ts', '../src/features/documents/documentCover.ts']) {
    const hex = read(file).match(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b/g);
    assert.equal(hex, null, `${file} : ${hex}`);
  }
});
