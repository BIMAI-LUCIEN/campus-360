import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

// Real answers of api.crossref.org, saved on 2026-12-27.
const real = JSON.parse(fs.readFileSync('tests/fixtures/crossref.json', 'utf8'));
const x = await loadTsWithPackages('lib/crossref.ts', []);
const answering = (body, status = 200) => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url: String(url), headers: init.headers });
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
  return { calls, fetcher };
};

test('réponse réelle : titres, auteurs et années, sans les fiches qui ne sont pas des ouvrages', async () => {
  const works = await x.searchWorks('durabilité du béton armé', answering(real.search).fetcher);
  assert.equal(works.length, 6, 'une bourse et une revue entière sont écartées');
  const perchat = works.find((w) => w.doi === '10.51257/a-v2-c2317');
  assert.deepEqual(perchat, {
    title: 'Béton armé - Règles BAEL - Pathologie des constructions en béton armé',
    authors: ['Perchat, Jean'], year: '1998', container: 'Les superstructures du bâtiment',
    publisher: 'Editions Techniques de l Ingenieur', doi: '10.51257/a-v2-c2317', url: null, abstract: null,
  });
  assert.equal(works.find((w) => w.authors[0] === 'Soufi, Abderrahmane').year, null, 'année absente : pas inventée');
  const [first] = await x.searchWorks('corrosion', answering(real.abstracts).fetcher);
  assert.match(first.abstract, /^Steel corrosion poses formidable concerns/);
  assert.doesNotMatch(JSON.stringify(first), /<jats|&lt;/);
});

test('seuls les mots cherchés partent', async () => {
  const { calls, fetcher } = answering(real.search);
  await x.searchWorks('  béton armé & marin  ', fetcher);
  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, 'https://api.crossref.org/works');
  assert.deepEqual([...url.searchParams.keys()].sort(), ['query.bibliographic', 'rows', 'select']);
  assert.equal(url.searchParams.get('query.bibliographic'), 'béton armé & marin');
  assert.deepEqual(Object.keys(calls[0].headers).sort(), ['Accept', 'User-Agent']);
  assert.doesNotMatch(JSON.stringify(calls[0].headers), /campus|@|mailto/i);
});

test('aucun résultat, puis panne : dit comme tel', async () => {
  assert.deepEqual(await x.searchWorks('zzzz', answering({ message: { items: [] } }).fetcher), []);
  const down = (e) => e.name === 'CrossrefError' && /à la main/.test(e.message);
  await assert.rejects(x.searchWorks('béton', answering('oups', 503).fetcher), down);
  await assert.rejects(x.searchWorks('béton', answering('pas du json').fetcher), down);
  await assert.rejects(x.searchWorks('béton', async () => { throw new Error('ECONNRESET'); }), down);
});

test('par DOI : la fiche est redemandée à Crossref', async () => {
  assert.equal(x.cleanDoi(' https://doi.org/10.51257/a-v2-c2317 '), '10.51257/a-v2-c2317');
  assert.equal(x.cleanDoi('doi:10.1000/x'), '10.1000/x');
  assert.equal(x.cleanDoi('10.1/../../etc'), null);
  const { calls, fetcher } = answering({ message: real.search.message.items[1] });
  assert.equal((await x.workByDoi('10.51257/a-v2-c2317', fetcher)).year, '1998');
  assert.equal(calls[0].url, 'https://api.crossref.org/works/10.51257%2Fa-v2-c2317');
  assert.equal(await x.workByDoi('10.9999/rien', answering('Resource not found.', 404).fetcher), null);
});
