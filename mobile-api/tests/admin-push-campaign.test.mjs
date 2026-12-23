import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const load = (audience, tickets) => {
  const queries = [];
  const sent = [];
  const source = fs.readFileSync('../recruiter-web/lib/admin-app-control.ts', 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const databasePool = {
    query: async (sql, values) => {
      queries.push({ sql, values });
      return { rows: /left join public\.app_user_push_tokens/.test(sql) ? audience : [], rowCount: 0 };
    },
  };
  const exports = {};
  runInNewContext(outputText, {
    exports,
    console,
    require: () => ({ databasePool }),
    fetch: async (_url, init) => {
      sent.push(...JSON.parse(init.body));
      return Response.json({ data: tickets });
    },
  });
  return { lib: exports, queries, sent };
};

const input = { title: 'Info', body: 'Message', segment: { audience: 'all' }, adminEmail: 'admin@example.com' };

test('campagne admin : la boîte reçoit aussi les étudiants sans appareil, une seule fois chacun', async () => {
  const { lib, queries, sent } = load(
    [
      { user_id: 'u1', push_token: 'ExponentPushToken[a]' },
      { user_id: 'u1', push_token: 'ExponentPushToken[b]' },
      { user_id: 'u2', push_token: null },
    ],
    [{ status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }],
  );
  const result = await lib.sendPushCampaign({ ...input, link: 'https://campus360b.site' });
  assert.deepEqual({ ...result }, { users: 2, sent: 1, failed: 1 });

  const inbox = queries.find((q) => /insert into public\.app_notifications/.test(q.sql));
  assert.deepEqual([...inbox.values[0]], ['u1', 'u2']);
  assert.deepEqual(JSON.parse(inbox.values[3]), { type: 'campaign', url: 'https://campus360b.site' });

  assert.equal(sent.length, 2);
  assert.equal(sent[0].priority, 'high');
  assert.equal(sent[0].data.url, 'https://campus360b.site');

  const purge = queries.find((q) => /delete from public\.app_user_push_tokens/.test(q.sql));
  assert.deepEqual([...purge.values[0]], ['ExponentPushToken[b]']);
});

test('campagne admin : aucun appareil, le message part quand même dans la boîte', async () => {
  const { lib, queries, sent } = load([{ user_id: 'u2', push_token: null }], []);
  assert.deepEqual({ ...(await lib.sendPushCampaign(input)) }, { users: 1, sent: 0, failed: 0 });
  assert.equal(sent.length, 0);
  assert.ok(queries.some((q) => /insert into public\.app_notifications/.test(q.sql)));
});

test('app : chaque type de notification envoyé ouvre un écran', () => {
  const app = fs.readFileSync('../src/AppShell.tsx', 'utf8');
  const handler = app.slice(app.indexOf('const openFromNotification'), app.indexOf('notificationTapRef.current = openFromNotification'));
  for (const type of ['job_match', 'job_digest', 'welcome', 'wallet_topup', 'share_bonus', 'contribution_published', 'document_generated', 'application_status', 'application_followup', 'STAGE_REPORT']) {
    assert.ok(handler.includes(`'${type}'`), type);
  }
  assert.match(handler, /\/\^https:/);
});
