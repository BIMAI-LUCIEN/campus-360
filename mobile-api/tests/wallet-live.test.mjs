import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const { createWalletHub, resolveListenUrl } = await loadTs('lib/wallet-live-core.ts');
const { readWalletEvents } = await loadTs('../src/features/wallet/walletEvents.ts');

const fakeClient = () => {
  const client = new EventEmitter();
  client.queries = [];
  client.connect = async () => {};
  client.query = async (sql) => client.queries.push(sql);
  client.end = async () => {};
  return client;
};

test('le pooler Supabase transaction est remplacé par le mode session', () => {
  assert.equal(
    resolveListenUrl({ DATABASE_URL: 'postgres://u:p@aws-1.pooler.supabase.com:6543/postgres' }),
    'postgres://u:p@aws-1.pooler.supabase.com:5432/postgres',
  );
  assert.equal(resolveListenUrl({ DATABASE_URL: 'postgres://u:p@localhost:6543/db' }), 'postgres://u:p@localhost:6543/db');
  assert.equal(resolveListenUrl({ DATABASE_URL: 'a', DATABASE_LISTEN_URL: 'b' }), 'b');
});

test('une notification ne réveille que son utilisateur, sur une seule connexion', async () => {
  const clients = [];
  const hub = createWalletHub(() => clients[clients.push(fakeClient()) - 1]);
  const seen = [];
  const offA = await hub.subscribe('a', () => seen.push('a'), () => {});
  await hub.subscribe('b', () => seen.push('b'), () => {});
  clients[0].emit('notification', { payload: 'a' });
  offA();
  clients[0].emit('notification', { payload: 'a' });
  assert.deepEqual(seen, ['a']);
  assert.equal(clients.length, 1);
  assert.deepEqual(clients[0].queries, ['listen wallet_changed']);
});

test('plafond par utilisateur et reconnexion après une coupure', async () => {
  const clients = [];
  const hub = createWalletHub(() => clients[clients.push(fakeClient()) - 1], 2);
  const closed = [];
  for (const id of [1, 2, 3]) await hub.subscribe('a', () => {}, () => closed.push(id));
  assert.deepEqual(closed, [1]);
  clients[0].emit('error', new Error('coupé'));
  assert.deepEqual(closed, [1, 2, 3]);
  await hub.subscribe('a', () => {}, () => {});
  assert.equal(clients.length, 2);
});

test('le flux SSE est lu même coupé en plein bloc', () => {
  const first = readWalletEvents('retry: 3000\n\n: ping\n\nevent: wallet\ndata: {"balance');
  assert.deepEqual(first.balances, []);
  const second = readWalletEvents(`${first.rest}Coins":1500}\n\n`);
  assert.deepEqual(second.balances, [1500]);
  assert.equal(second.rest, '');
});
