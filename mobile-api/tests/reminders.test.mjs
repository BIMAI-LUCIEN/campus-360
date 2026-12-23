import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const read = (file) => fs.readFileSync(file, 'utf8');
const compile = (file) => ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const core = {};
runInNewContext(compile('lib/reminders-core.ts'), { exports: core });

const facts = { streak: 0, inactiveDays: 1, newOffers: 0, documentTitle: null, coins: 0, hasSkills: true, hasApplied: true };

test('rappels : créneaux à l’heure de Douala, rien la nuit', () => {
  assert.equal(core.slotAt(new Date('2026-12-23T11:05:00Z')), 'midday');
  assert.equal(core.slotAt(new Date('2026-12-23T17:30:00Z')), 'evening');
  for (const hour of ['06', '10', '13', '15', '20', '23']) assert.equal(core.slotAt(new Date(`2026-12-23T${hour}:30:00Z`)), null, hour);
});

test('rappels : le soir, une série de 2 jours passe toujours devant', () => {
  const message = core.pickReminder('evening', { ...facts, streak: 4, newOffers: 9 }, ['streak'], 0);
  assert.equal(message.key, 'streak');
  assert.match(message.title, /4 jours/);
  assert.notEqual(core.pickReminder('midday', { ...facts, streak: 4 }, [], 0).key, 'streak');
});

test('rappels : aucun message ne parle d’offres, de coins ou de document qui n’existent pas', () => {
  const seen = [];
  for (let day = 0; day < 30; day += 1) seen.unshift(core.pickReminder('midday', facts, seen, day).key);
  for (const key of ['offers', 'coins', 'document', 'skills', 'first_application', 'streak', 'missing']) assert.ok(!seen.includes(key), key);
  for (let i = 1; i < seen.length; i += 1) assert.notEqual(seen[i], seen[i - 1]);
});

test('rappels : avec tous les faits, neuf messages différents avant de se répéter', () => {
  const all = { ...facts, inactiveDays: 5, newOffers: 3, documentTitle: 'Rapport', coins: 50, hasSkills: false, hasApplied: false };
  const seen = [];
  for (let i = 0; i < 9; i += 1) seen.unshift(core.pickReminder('midday', all, seen, i).key);
  assert.equal(new Set(seen).size, 9);
  assert.equal(seen.at(-1), 'offers');
});

test('rappels : singulier et titre long', () => {
  assert.match(core.pickReminder('midday', { ...facts, newOffers: 1 }, [], 0).title, /1 nouvelle offre /);
  const body = core.pickReminder('midday', { ...facts, documentTitle: 'x'.repeat(200) }, [], 0).body;
  assert.ok(body.length < 120);
});

test('rappels : migration sans perte, réglage de l’app et cron des alertes', () => {
  const sql = read('sql/0040_daily_reminders.sql').toLowerCase();
  for (const forbidden of ['drop table', 'delete from', 'truncate', 'drop column']) assert.ok(!sql.includes(forbidden), forbidden);
  assert.match(sql, /reminders_enabled boolean not null default true/);
  assert.match(read('app/api/mobile/stages/alerts/route.ts'), /runDailyReminders\(\)\.catch/);
  const app = read('../src/AppShell.tsx');
  assert.match(app, /switch-reminders/);
  assert.match(app, /type === 'reminder'/);
});
