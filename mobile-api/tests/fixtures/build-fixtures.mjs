// Regenerates the binary fixtures used by extraction tests.
// Usage (from mobile-api/): node tests/fixtures/build-fixtures.mjs
import fs from 'node:fs';
import path from 'node:path';
import { Document, Packer, Paragraph } from 'docx';

import { buildPdf } from '../helpers/make-pdf.mjs';

const dir = path.resolve('tests/fixtures');

fs.writeFileSync(
  path.join(dir, 'source-3-pages.pdf'),
  buildPdf([
    'Introduction du rapport de stage chez Alpha Telecom.',
    'Le chiffre d affaires de Alpha Telecom atteint 42 milliards.',
    'Conclusion et perspectives du stagiaire.',
  ]),
);

const docx = new Document({
  sections: [{ children: [
    new Paragraph('Rapport de stage : présentation de la société Beta Logistique.'),
    new Paragraph('La flotte compte 120 camions frigorifiques.'),
  ] }],
});
fs.writeFileSync(path.join(dir, 'source.docx'), await Packer.toBuffer(docx));

fs.writeFileSync(path.join(dir, 'source.txt'), 'Notes de terrain : le tuteur de stage est Madame Ngono, service qualité.\n', 'utf8');
console.log('fixtures written to', dir);
