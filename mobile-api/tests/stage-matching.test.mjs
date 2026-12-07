import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { loadTs } from './helpers/load-ts.mjs';

const core = await loadTs('lib/stage-matching-core.ts');
const {
  analyzeDeterministicMatch,
  computeRequirementsCoverage,
  detectOfferDomains,
  detectStudentDomains,
  isSkillCoveredByStudent,
  scoreOfferForAlert,
} = core;

test('parité stricte entre mobile-api/lib/stage-matching-core.ts et src/features/stages/stageMatchingCore.ts', () => {
  const apiSource = fs.readFileSync(path.resolve('lib/stage-matching-core.ts'), 'utf8');
  const appSource = fs.readFileSync(path.resolve('../src/features/stages/stageMatchingCore.ts'), 'utf8');
  assert.equal(appSource, apiSource, 'Les deux copies du moteur de matching doivent rester identiques');
});

test('pièges de sous-chaînes : aucun faux positif sur ia, soin, rh, java, api', () => {
  // "stagiaire", "commercial", "matériaux", "besoin", "architecture" ne doivent pas déclencher TECH_DEV / DATA_IA / SANTE / RH_ADMIN
  const btpJob = {
    title: 'Stagiaire Commercial Matériaux BTP',
    description: 'Nous avons besoin d’un profil pour le suivi de chantier et l’architecture des devis.',
    requirements: ['Prospection', 'AutoCAD'],
    industry: 'Construction',
  };
  const domains = detectOfferDomains(btpJob);
  assert.ok(!domains.includes('TECH_DEV'), `Ne doit pas détecter TECH_DEV: ${domains}`);
  assert.ok(!domains.includes('DATA_IA'), `Ne doit pas détecter DATA_IA: ${domains}`);
  assert.ok(!domains.includes('SANTE'), `Ne doit pas détecter SANTE sur "besoin": ${domains}`);

  // "Java" ne doit pas matcher "JavaScript"
  assert.equal(isSkillCoveredByStudent(['Java'], 'JavaScript'), false);
  // "Automatismes & API" (Génie Électrique) ne doit pas matcher "API REST" (Backend)
  assert.equal(isSkillCoveredByStudent(['Automatismes & API'], 'API REST'), false);
  // Mais "Node.js & APIs" (Informatique) doit bien couvrir "API REST"
  assert.equal(isSkillCoveredByStudent(['Node.js & APIs'], 'API REST'), true);
});

test('compétences composées et accents (academicCatalog.ts) reconnus fidèlement', () => {
  const studentSkills = ['React / React Native', 'Node.js & APIs', 'Git & CI/CD', 'SQL & bases de données'];
  assert.equal(isSkillCoveredByStudent(studentSkills, 'React'), true);
  assert.equal(isSkillCoveredByStudent(studentSkills, 'React Native'), true);
  assert.equal(isSkillCoveredByStudent(studentSkills, 'Git'), true);
  assert.equal(isSkillCoveredByStudent(studentSkills, 'PostgreSQL'), true);
  assert.equal(isSkillCoveredByStudent(['Comptabilité générale'], 'comptabilite'), true);
  assert.equal(computeRequirementsCoverage(studentSkills, ['React', 'Git', 'PostgreSQL', 'Python']), 75);
});

test('correspondance exacte vs hors domaine : pas de score gonflé', () => {
  const devStudent = {
    major: 'Informatique & Génie Logiciel',
    educationLevel: 'Licence 3',
    university: 'IUT de Douala',
    skills: ['React / React Native', 'TypeScript', 'Git & CI/CD'],
  };

  const perfectJob = {
    title: 'Stagiaire Développeur React / TypeScript',
    description: 'Développement d’interface web et mobile à Douala.',
    requirements: ['React', 'TypeScript', 'Git'],
    industry: 'Informatique',
    location: 'Douala',
    kind: 'stage',
  };
  const perfect = analyzeDeterministicMatch(perfectJob, devStudent);
  assert.equal(perfect.score, 100);
  assert.equal(perfect.missingRequirements.length, 0);

  const sameDomainNoSkills = {
    title: 'Développeur PHP / Laravel',
    description: 'Maintenance applicative.',
    requirements: ['PHP', 'Laravel', 'Symfony'],
    industry: 'Informatique',
    location: 'Douala',
    kind: 'stage',
  };
  const partial = analyzeDeterministicMatch(sameDomainNoSkills, devStudent);
  assert.ok(partial.score <= 49, `0 compétence requise couverte doit rester <= 49, reçu ${partial.score}`);

  const unrelatedJob = {
    title: 'Assistant Comptable',
    description: 'Tenue comptable SYSCOHADA et déclarations fiscales.',
    requirements: ['SYSCOHADA', 'Fiscalité', 'Sage'],
    industry: 'Finance',
    location: 'Douala',
    kind: 'stage',
  };
  const unrelated = analyzeDeterministicMatch(unrelatedJob, devStudent);
  assert.ok(unrelated.score <= 18, `Offre hors domaine et 0 compétence doit être <= 18, reçu ${unrelated.score}`);

  const emptyReqUnrelated = {
    title: 'Conducteur de Travaux BTP',
    description: 'Suivi journalier de chantier gros œuvre.',
    requirements: [],
    industry: 'BTP',
    location: 'Douala',
    kind: 'stage',
  };
  const emptyUnrelated = analyzeDeterministicMatch(emptyReqUnrelated, devStudent);
  assert.equal(emptyUnrelated.breakdown.skillsOverlap, 0);
  assert.ok(emptyUnrelated.score <= 18, `Offre sans reqs mais hors domaine doit être <= 18, reçu ${emptyUnrelated.score}`);
});

test('les 14 filières officielles d’academicCatalog sont reconnues', () => {
  const faculties = [
    'Informatique & Génie Logiciel',
    'Réseaux & Télécommunications',
    'Data & Intelligence Artificielle',
    'Génie Électrique & Énergie',
    'Génie Civil & BTP',
    'Comptabilité, Finance & Audit',
    'Marketing, Communication & Commerce',
    'Gestion des Ressources Humaines',
    'Droit & Sciences Politiques',
    'Logistique & Transport',
    'Économie & Gestion',
    'Médecine, Pharmacie & Santé',
    'Agronomie & Agro-industrie',
    'Design & Multimédia',
  ];
  for (const faculty of faculties) {
    const detected = detectStudentDomains(faculty);
    assert.ok(detected.length >= 1, `Filière non reconnue : ${faculty}`);
  }
  assert.equal(
    scoreOfferForAlert(
      { skills: ['AutoCAD Électrique', 'Électricité industrielle'], faculty: 'Génie Électrique & Énergie' },
      { title: 'Stagiaire Électricien Industriel', requirements: ['Électricité industrielle'], industry: 'Énergie' },
    ),
    100,
  );
});
