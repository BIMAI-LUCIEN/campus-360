import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTsWithPackages } from './helpers/load-ts.mjs';

const aiMatch = await loadTsWithPackages('lib/stage-ai-match.ts', ['lib/stage-matching-core.ts']);
const { analyzeOfferWithAi, rankOffersWithAi, clearAiMatchCaches } = aiMatch;

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3002').replace(/\/$/, '');
const serverUp = await fetch(`${BASE_URL}/api/health`, { signal: AbortSignal.timeout(3000) }).then(
  () => true,
  () => false,
);
const NO_SERVER = serverUp ? false : `serveur injoignable sur ${BASE_URL}`;

test('garde sécurité : la route ai-match exige session, rate limit, quota stage-match et CORS', () => {
  const route = fs.readFileSync(path.resolve('app/api/mobile/stages/ai-match/route.ts'), 'utf8');
  assert.match(route, /requireMobileUser\(/);
  assert.match(route, /enforceRateLimit\(/);
  assert.match(route, /enforceAiQuota\([^)]*route:\s*'stage-match'/);
  assert.match(route, /withCors\(/);

  const rules = fs.readFileSync(path.resolve('lib/ai-quota-rules.ts'), 'utf8');
  assert.match(rules, /'stage-match':/);
});

test('analyzeOfferWithAi : appelle l’IA une fois, met en cache, et retombe proprement sur le déterministe', async () => {
  clearAiMatchCaches();
  let beforeCalls = 0;
  let modelCalls = 0;

  const student = {
    major: 'Informatique & Génie Logiciel',
    educationLevel: 'Licence 3',
    university: 'IUT de Douala',
    skills: ['React / React Native', 'TypeScript'],
  };
  const job = {
    id: '11111111-1111-1111-1111-111111111111',
    title: 'Stagiaire Développeur Mobile',
    description: 'Conception d’applications Android/iOS cross-platform.',
    requirements: ['React Native', 'Docker'],
    industry: 'Tech',
    location: 'Douala',
    kind: 'stage',
    companyName: 'TechCM',
  };

  const first = await analyzeOfferWithAi(student, job, {
    userId: 'user-1',
    now: () => 1_000_000,
    beforeAiCall: async () => { beforeCalls += 1; },
    callModel: async () => {
      modelCalls += 1;
      return JSON.stringify({
        score: 84,
        verdict: 'Très bonne correspondance mobile',
        matchedSkills: ['React / React Native', 'TypeScript'],
        missingSkills: ['Docker'],
        reasons: ['Ton profil React Native répond au besoin cross-platform.', 'Basé à Douala comme le poste.'],
        advice: 'Présente ton app mobile principale et précise tes notions de déploiement.',
      });
    },
  });

  assert.equal(first.source, 'ai');
  assert.equal(first.score, 84);
  assert.deepEqual(first.missingSkills, ['Docker']);
  assert.equal(beforeCalls, 1);
  assert.equal(modelCalls, 1);

  // Cache hit within TTL: zero LLM / quota calls.
  const cached = await analyzeOfferWithAi(student, job, {
    userId: 'user-1',
    now: () => 1_005_000,
    beforeAiCall: async () => { beforeCalls += 1; },
    callModel: async () => { modelCalls += 1; return null; },
  });
  assert.equal(cached.source, 'cache');
  assert.equal(cached.score, 84);
  assert.equal(beforeCalls, 1);
  assert.equal(modelCalls, 1);

  // Fallback when LLM returns invalid JSON for another user.
  const fallback = await analyzeOfferWithAi(student, job, {
    userId: 'user-2',
    now: () => 1_000_000,
    beforeAiCall: async () => {},
    callModel: async () => 'réponse invalide',
  });
  assert.equal(fallback.source, 'deterministic');
  assert.ok(fallback.score > 0 && fallback.score <= 100);
});

test('rankOffersWithAi : classe les offres candidates par IA avec cache', async () => {
  clearAiMatchCaches();
  let modelCalls = 0;

  const student = {
    major: 'Comptabilité, Finance & Audit',
    educationLevel: 'Master 1',
    skills: ['SYSCOHADA', 'Excel avancé', 'Fiscalité'],
  };
  const jobs = [
    {
      id: 'aaaa1111-1111-1111-1111-111111111111',
      title: 'Assistant Comptable',
      description: 'Déclarations fiscales et états financiers.',
      requirements: ['SYSCOHADA', 'Excel'],
      industry: 'Finance',
      location: 'Douala',
      kind: 'stage',
    },
    {
      id: 'bbbb2222-2222-2222-2222-222222222222',
      title: 'Développeur Flutter',
      description: 'App mobile.',
      requirements: ['Flutter', 'Dart'],
      industry: 'Tech',
      location: 'Douala',
      kind: 'stage',
    },
  ];

  const ranked = await rankOffersWithAi(student, jobs, {
    userId: 'user-3',
    now: () => 2_000_000,
    beforeAiCall: async () => {},
    callModel: async () => {
      modelCalls += 1;
      return JSON.stringify([
        {
          jobId: 'aaaa1111-1111-1111-1111-111111111111',
          score: 94,
          verdict: 'Match comptable très fort',
          matchedSkills: ['SYSCOHADA', 'Excel avancé', 'Fiscalité'],
          missingSkills: [],
          reason: 'Toutes les compétences comptables et fiscales sont couvertes.',
          advice: 'Mets en avant tes travaux sur liasses fiscales.',
        },
        {
          jobId: 'bbbb2222-2222-2222-2222-222222222222',
          score: 8,
          verdict: 'Hors domaine',
          matchedSkills: [],
          missingSkills: ['Flutter', 'Dart'],
          reason: 'Poste technique sans lien avec la comptabilité.',
          advice: 'Privilégie les offres finance/audit.',
        },
      ]);
    },
  });

  assert.equal(ranked.usedAi, true);
  assert.equal(ranked.cached, false);
  assert.equal(ranked.matches['aaaa1111-1111-1111-1111-111111111111'].score, 94);
  assert.equal(ranked.matches['bbbb2222-2222-2222-2222-222222222222'].score, 8);
  assert.equal(modelCalls, 1);

  const cachedRank = await rankOffersWithAi(student, jobs, {
    userId: 'user-3',
    now: () => 2_010_000,
    beforeAiCall: async () => { throw new Error('Should not call quota on cache hit'); },
    callModel: async () => { modelCalls += 1; return null; },
  });
  assert.equal(cachedRank.cached, true);
  assert.equal(cachedRank.matches['aaaa1111-1111-1111-1111-111111111111'].source, 'cache');
  assert.equal(modelCalls, 1);
});

test('HTTP : POST /api/mobile/stages/ai-match refuse sans session (401)', { skip: NO_SERVER }, async () => {
  const res = await fetch(`${BASE_URL}/api/mobile/stages/ai-match`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'rank' }),
  });
  assert.equal(res.status, 401);
});
