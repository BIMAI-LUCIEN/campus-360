import assert from 'node:assert/strict';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

process.env.RESEND_API_KEY = 're_test';
const mailer = await loadTsWithPackages('lib/mailer.ts');

const json = (status, body) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Replaces the network: each entry answers one call, in order. No email is ever sent.
const withNetwork = async (answers, run) => {
  const realFetch = globalThis.fetch;
  const keys = [];
  globalThis.fetch = async (_url, options) => {
    keys.push(new Headers(options.headers).get('Idempotency-Key'));
    return answers[keys.length - 1]();
  };
  try {
    await run();
  } finally {
    globalThis.fetch = realFetch;
  }
  return keys;
};

const cut = () => { throw new TypeError('fetch failed'); };
const sent = () => json(200, { id: 'x' });
const refused = () => json(403, { name: 'invalid_api_Key', message: 'refused' });
const send = () => mailer.sendOtpEmail({ email: 'a@example.com', otp: '123456', type: 'forget-password' });

test('code par e-mail : une coupure réseau est réessayée avec la même clé d’idempotence', async () => {
  const keys = await withNetwork([cut, sent], send);
  assert.equal(keys.length, 2);
  assert.ok(keys[0]);
  assert.equal(keys[0], keys[1]);
});

test('code par e-mail : envoi réussi, un seul appel ; clé différente à chaque e-mail', async () => {
  const first = await withNetwork([sent], send);
  const second = await withNetwork([sent], send);
  assert.equal(first.length, 1);
  assert.notEqual(first[0], second[0]);
});

test('code par e-mail : refus définitif jamais réessayé, trois essais au plus', async () => {
  assert.equal((await withNetwork([refused], send)).length, 1);
  assert.equal((await withNetwork([cut, cut, cut], send)).length, 3);
});
