import { readFileSync } from 'node:fs';
import { Client } from 'pg';

import { resolveDbSsl } from './db-ssl';
import { createWalletHub, resolveListenUrl, type ListenClient } from './wallet-live-core';

declare global {
  // eslint-disable-next-line no-var
  var campusWalletHub: ReturnType<typeof createWalletHub> | undefined;
}

// Client dédié, hors du pool : un LISTEN occupe sa connexion en permanence.
const createClient = (): ListenClient => {
  const connectionString = resolveListenUrl(process.env);
  if (!connectionString) throw new Error('DATABASE_URL is required.');
  const ssl = resolveDbSsl(process.env, connectionString, (path) => readFileSync(path, 'utf8'));
  return new Client({ connectionString, keepAlive: true, connectionTimeoutMillis: 10_000, ...(ssl ? { ssl } : {}) }) as unknown as ListenClient;
};

export const walletHub = (globalThis.campusWalletHub ??= createWalletHub(createClient));
