import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const { isBotAgent, SHARE_CODE_RE, VISITOR_RE, creditShareVisitOn } = await loadTsWithPackages('lib/share-core.ts', ['lib/bonus-core.ts']);

test('aperçus de lien, robots et scripts ne comptent pas', () => {
  for (const agent of ['', null, 'WhatsApp/2.23.20 A', 'facebookexternalhit/1.1', 'Mozilla/5.0 (compatible; Googlebot/2.1)', 'TelegramBot (like TwitterBot)', 'curl/8.4', 'Mozilla/5.0 HeadlessChrome/120']) assert.ok(isBotAgent(agent), String(agent));
  for (const agent of ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.5 Mobile/15E148 Safari/604.1']) assert.ok(!isBotAgent(agent), agent);
});

test('formats du code et du visiteur', () => {
  assert.ok(SHARE_CODE_RE.test('abcdefgh23'));
  assert.ok(!SHARE_CODE_RE.test("abc' or 1=1"));
  assert.ok(VISITOR_RE.test('3b241101-e2bb-4255-8caf-4136c566a962'));
});

test('code inconnu ou étudiant sur sa propre connexion : rien', async () => {
  const none = { query: async () => ({ rows: [] }) };
  assert.equal(await creditShareVisitOn(none, { code: 'x', visitorHash: 'v', ipHash: 'i', amount: 50 }), null);
  let calls = 0;
  const own = { query: async () => { calls += 1; return { rows: [{ user_id: 'u', owner_ip_hash: 'i' }] }; } };
  assert.equal(await creditShareVisitOn(own, { code: 'x', visitorHash: 'v', ipHash: 'i', amount: 50 }), null);
  assert.equal(calls, 1);
});

test('l’app ne peut plus se créditer le partage elle-même', () => {
  assert.match(fs.readFileSync('app/api/mobile/wallet/bonus/route.ts', 'utf8'), /z\.literal\('login'\)/);
});
