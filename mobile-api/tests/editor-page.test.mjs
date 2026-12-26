// The editor page itself, run in a real browser: captions, gaps, undo.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test, { after, before } from 'node:test';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer';
import ts from 'typescript';

const SRC = path.resolve('../src');
const STUB = 'data:text/javascript,' + encodeURIComponent('export const Platform={OS:"web",select:(o)=>o.web??o.default};export const StyleSheet={create:(x)=>x,hairlineWidth:1};export const Dimensions={get:()=>({width:390,height:800})};');

let dir;
let browser;
let template;
let style;

// Transpiles the app modules the page needs, imports resolved to the copies.
const build = (file, done = new Map()) => {
  if (done.has(file)) return done.get(file);
  const target = path.join(dir, `${done.size}-${path.basename(file, '.ts')}.mjs`);
  done.set(file, target);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/from '([^']+)'/g, (m, spec) => {
    if (spec === 'react-native') return `from '${STUB}'`;
    if (!spec.startsWith('.')) return m;
    return `from '${pathToFileURL(build(path.resolve(path.dirname(file), `${spec}.ts`), done)).href}'`;
  });
  fs.writeFileSync(target, code);
  return target;
};

const executablePath = [
  process.env.PUPPETEER_EXECUTABLE_PATH,
  (() => { try { return puppeteer.executablePath(); } catch { return null; } })(),
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
].find((p) => p && fs.existsSync(p));
const skip = executablePath ? false : 'aucun navigateur installé';

before(async () => {
  if (skip) return;
  dir = fs.mkdtempSync(path.join(path.resolve('tests'), '.tmp-'));
  template = await import(pathToFileURL(build(path.join(SRC, 'features/documents/editorTemplate.ts'))).href);
  const styles = await import(pathToFileURL(build(path.join(SRC, 'features/documents/documentStyle.ts'))).href);
  style = styles.resolveStyle(undefined);
  browser = await puppeteer.launch({ executablePath, args: ['--no-sandbox'] });
});
after(async () => {
  await browser?.close();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

const open = async (html) => {
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 700 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.evaluateOnNewDocument(() => {
    window.sent = [];
    window.ReactNativeWebView = { postMessage: (m) => window.sent.push(JSON.parse(m)) };
  });
  await page.goto('about:blank');
  await page.setContent(template.buildWysiwygHtml(html, 'Chapitre 1', style));
  await page.waitForFunction(() => window.sent.some((m) => m.type === 'ready'));
  return { page, errors, html: () => page.$eval('#editor', (e) => e.innerHTML), last: () => page.evaluate(() => window.sent.filter((m) => m.type === 'change').at(-1)?.html) };
};

test('les légendes gardent leur texte à l’ouverture', { skip }, async () => {
  for (const [from, to] of [
    ['Tableau 1 : Budget du service', 'Budget du service'],
    ['Tableaux des coûts', 'Tableaux des coûts'],
    ['Table des effectifs', 'Table des effectifs'],
    ['Tableau des missions', 'Tableau des missions'],
    ['Figure 1 : Organigramme', 'Organigramme'],
    ['Figure 2.1 : Plan', 'Plan'],
    ['Budget du service', 'Budget du service'],
  ]) {
    const { page, errors } = await open(`<p class="doc-table-caption">${from}</p><table><tbody><tr><td>a</td></tr></tbody></table>`);
    assert.equal(await page.$eval('.doc-table-caption', (e) => e.textContent), to);
    assert.deepEqual(errors, []);
    await page.close();
  }
});

test('Annuler et Rétablir après un remplacement, puis après une frappe', { skip }, async () => {
  const e = await open('<p>Mon texte.</p>');
  await e.page.evaluate(() => setEditorContent('<p>Texte IA.</p>'));
  assert.equal(await e.html(), '<p>Texte IA.</p>');
  await e.page.click('[data-action="undo"]');
  assert.equal(await e.html(), '<p>Mon texte.</p>');
  assert.equal(await e.last(), '<p>Mon texte.</p>', 'le retour est envoyé à l’app');
  await e.page.click('[data-action="undo"]');
  assert.equal(await e.html(), '<p>Mon texte.</p>');
  await e.page.click('[data-action="redo"]');
  assert.equal(await e.html(), '<p>Texte IA.</p>');
  await e.page.click('#editor p');
  await e.page.keyboard.press('End');
  await e.page.keyboard.type(' Suite');
  assert.match(await e.html(), /Texte IA\. Suite|Texte IA\.&nbsp;Suite/);
  await e.page.keyboard.down('Control');
  await e.page.keyboard.press('z');
  await e.page.keyboard.up('Control');
  assert.equal(await e.html(), '<p>Texte IA.</p>');
  assert.deepEqual(e.errors, []);
  await e.page.close();
});

test('sans curseur, un texte inséré va à la fin ; avec un curseur, à sa place', { skip }, async () => {
  const e = await open('<p>Un.</p><p>Deux.</p>');
  await e.page.evaluate(() => insertAiContent('<p>IA</p>'));
  assert.equal(await e.html(), '<p>Un.</p><p>Deux.</p><p>IA</p>');
  await e.page.close();
  const f = await open('<p>Un.</p><p>Deux.</p>');
  await f.page.click('#editor p');
  await f.page.keyboard.press('End');
  await f.page.evaluate(() => { document.activeElement.blur(); insertAiContent('<p>IA</p>'); });
  assert.match(await f.html(), /IA.*Deux/s);
  // The text was replaced: the old caret means nothing any more.
  await f.page.evaluate(() => setEditorContent('<p>Neuf.</p><p>Texte.</p>'));
  await new Promise((resolve) => setTimeout(resolve, 60));
  await f.page.evaluate(() => insertAiContent('<p>IA</p>'));
  assert.equal(await f.html(), '<p>Neuf.</p><p>Texte.</p><p>IA</p>');
  await f.page.close();
});

test('repères surlignés sans toucher au texte, touchés et retrouvés', { skip }, async () => {
  const html = `<p>Né le [À COMPLÉTER&nbsp;: <strong>date</strong>] [1] [...].</p>${'<p>Ligne.</p>'.repeat(60)}<p>Avec 12 agents (à vérifier) et [date] puis [date].</p>`;
  const e = await open(html);
  const found = await e.page.evaluate(() => ({ n: CSS.highlights.get('doc-todo').size, todos: findTodos().map((t) => [t.raw, t.occurrence]) }));
  assert.deepEqual(found.todos, [['[À COMPLÉTER : date]', 0], ['(à vérifier)', 0], ['[date]', 0], ['[date]', 1]]);
  assert.equal(found.n, 4);
  // Same markers, same order, in the app.
  const numbering = await import(pathToFileURL(build(path.join(SRC, 'features/documents/documentNumbering.ts'))).href);
  assert.deepEqual(numbering.findTodoMarkers(html).map((t) => [t.raw, t.occurrence]), found.todos);
  assert.equal(await e.html(), html);
  await e.page.evaluate(() => focusTodo('[date]', 1));
  assert.equal(await e.page.evaluate(() => getSelection().toString()), '[date]');
  const box = await e.page.evaluate(() => { const b = findTodos()[3].range.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, h: innerHeight }; });
  assert.ok(box.y > 0 && box.y < box.h, 'le repère est à l’écran');
  await e.page.evaluate(() => getSelection().removeAllRanges());
  await e.page.mouse.click(box.x, box.y);
  assert.deepEqual(await e.page.evaluate(() => window.sent.filter((m) => m.type === 'todo')), [{ type: 'todo', raw: '[date]', occurrence: 1 }]);
  await e.page.keyboard.type('x');
  assert.doesNotMatch(await e.last(), /mark|highlight/);
  assert.deepEqual(e.errors, []);
  await e.page.close();
});
