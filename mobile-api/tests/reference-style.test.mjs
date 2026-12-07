import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const { referenceReportStyle } = await loadTsWithPackages('lib/reference-style.ts', ['lib/document-style.ts']);

test('style de référence : mise en forme du rapport IUT appliquée aux nouveaux rapports', () => {
  const s = referenceReportStyle();
  assert.equal(s.typography.bodyFont, 'Times New Roman');
  assert.equal(s.typography.bodySize, 12);
  assert.equal(s.typography.lineSpacing, 1.5);
  assert.equal(s.headings.numbering, 'chapter-section-roman');
  assert.equal(s.headings.titleAlign, 'center');
  assert.equal(s.headings.uppercaseSections, true);
  assert.equal(s.headerFooter.headerStyle, 'band');
  assert.equal(s.page.bandColor, '#5B9BD5');
  assert.equal(s.lists.bullet, 'diamond');
  assert.deepEqual(s.cover.blocks.map((b) => b.type), ['bilingual-header', 'logos', 'spacer', 'heading', 'title-banner', 'text', 'author', 'spacer', 'supervisors', 'spacer', 'year-banner']);
  assert.equal(referenceReportStyle('memoire').cover.blocks[3].text, 'MÉMOIRE DE FIN D’ÉTUDES');
  assert.equal(s.headerFooter.footerLeft, 'author');
  assert.equal(s.headerFooter.authorLabel, 'Rédigé et présenté par :');
  assert.equal(s.headerFooter.pageNumberFrame, 'box');
  assert.equal(s.tables.headerColor, '#D9D9D9');
  assert.equal(s.captions.scope, 'document');
});
