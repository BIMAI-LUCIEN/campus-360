// Pure, unified stage matching core (zero external imports).
// Source of truth shared identically with `src/features/stages/stageMatchingCore.ts`
// (parity enforced by `mobile-api/tests/stage-matching.test.mjs`).

export type DomainId =
  | 'TECH_DEV'
  | 'DATA_IA'
  | 'RESEAUX_TELECOM'
  | 'DESIGN_MEDIA'
  | 'GENIE_ELECTRIQUE'
  | 'BTP_CIVIL'
  | 'FINANCE_COMPTA'
  | 'ECONOMIE_GESTION'
  | 'MARKETING_COM'
  | 'RH_ADMIN'
  | 'DROIT'
  | 'LOGISTIQUE'
  | 'SANTE'
  | 'AGRO';

export type MatchJobInput = {
  title: string;
  description?: string | null;
  requirements?: readonly string[] | null;
  industry?: string | null;
  location?: string | null;
  kind?: string | null;
  contractType?: string | null;
};

export type MatchStudentInput = {
  major?: string | null;
  educationLevel?: string | null;
  university?: string | null;
  skills?: readonly string[] | null;
  location?: string | null;
  address?: string | null;
};

export type MatchBreakdown = {
  skillsOverlap: number; // 0..50
  majorAffinity: number; // 0..35
  locationProximity: number; // 0..10
  studyLevelContract: number; // 0..5
};

export type DeterministicMatchResult = {
  score: number; // 0..100
  domainAffinity: number; // 0..1
  matchedDirect: string[];
  matchedRelated: string[];
  missingRequirements: string[];
  matchedRequirements: string[];
  studentDomains: DomainId[];
  jobDomains: DomainId[];
  breakdown: MatchBreakdown;
  matchedPoints: string[];
  strategicAdvice: string;
  keyStrengths: string[];
};

const LIST_SPLIT_RE = /\s+\/\s+|\s+&\s+|[,;|()]+/;
const STOP_WORDS = new Set([
  'de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'au', 'aux', 'pour', 'avec', 'sur', 'par', 'un', 'une', 'd', 'l',
]);
const GENERIC_SKILL_WORDS = new Set([
  'gestion', 'maitrise', 'bonne', 'bon', 'outil', 'outils', 'travail', 'analyse', 'suivi',
  'niveau', 'bases', 'base', 'pratique', 'connaissance', 'connaissances', 'experience',
  'communication', 'organisation', 'methodologie', 'developpement', 'technique', 'techniques',
  'assistant', 'assistante', 'stagiaire', 'stage', 'emploi', 'junior', 'professionnel',
  'professionnelle', 'avances', 'avance', 'avancee', 'generale', 'general', 'interne',
]);

const computeNormalizedText = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Scoring 100+ offers normalizes the same keywords, synonyms and skills hundreds of thousands of
// times. Short strings are kept in memory, otherwise one ranking blocks the phone for seconds.
const NORMALIZE_CACHE_MAX_LENGTH = 80;
const CACHE_MAX_ENTRIES = 5000;
const normalizeCache = new Map<string, string>();

const remember = <V>(cache: Map<string, V>, key: string, value: V): V => {
  if (cache.size >= CACHE_MAX_ENTRIES) cache.clear();
  cache.set(key, value);
  return value;
};

export const normalizeText = (value: string): string => {
  if (!value) return '';
  if (value.length > NORMALIZE_CACHE_MAX_LENGTH) return computeNormalizedText(value);
  return normalizeCache.get(value) ?? remember(normalizeCache, value, computeNormalizedText(value));
};

export const tokenizeWords = (normalized: string): string[] =>
  normalized ? normalized.split(' ').filter(Boolean) : [];

const tokenMatchesWord = (token: string, word: string): boolean => {
  if (token === word) return true;
  if (token === `${word}s` || token === `${word}x`) return true;
  if (word.length >= 5 && token.startsWith(word)) return true;
  return false;
};

/** Word-boundary-safe keyword check on normalized text/tokens (no raw substring false positives). */
export const hasKeyword = (normalizedText: string, tokens: readonly string[], keyword: string): boolean => {
  const kw = normalizeText(keyword);
  if (!kw || tokens.length === 0) return false;
  // Every match below implies the keyword is a substring: reject the common case natively.
  if (!normalizedText.includes(kw)) return false;
  if (!kw.includes(' ')) {
    return tokens.some((token) => tokenMatchesWord(token, kw));
  }
  const kwWords = kw.split(' ').filter(Boolean);
  if (kwWords.length === 0 || kwWords.length > tokens.length) return false;
  for (let i = 0; i <= tokens.length - kwWords.length; i += 1) {
    let allMatch = true;
    for (let j = 0; j < kwWords.length; j += 1) {
      const target = kwWords[j];
      const tok = tokens[i + j];
      const isLast = j === kwWords.length - 1;
      const matches = isLast ? tokenMatchesWord(tok, target) : tok === target;
      if (!matches) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) return true;
  }
  return false;
};

// Removes phrases like "reseaux sociaux" before checking network/telecom keywords,
// and generic "outil informatique" before checking software keywords in non-IT offers.
const stripSocialNetworkNoise = (normalized: string): string =>
  normalized
    .replace(/\breseaux? sociaux?\b/g, ' ')
    .replace(/\bmedia sociaux?\b/g, ' ')
    .replace(/\boutils? informatiques?\b/g, ' ')
    .replace(/\bbureautique\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

type DomainDef = {
  id: DomainId;
  studentMajorHints: readonly string[];
  offerKeywords: readonly string[];
  ignoreSocialNoise?: boolean;
};

const DOMAIN_DEFS: readonly DomainDef[] = [
  {
    id: 'TECH_DEV',
    studentMajorHints: [
      'informatique', 'genie logiciel', 'ingenierie logicielle', 'developpement', 'developpeur',
      'web', 'mobile', 'logiciel', 'software', 'gl', 'si', 'systeme d information', 'full stack',
      'fullstack', 'frontend', 'backend', 'programmation', 'cloud', 'devops',
    ],
    offerKeywords: [
      'informatique', 'informaticien', 'genie logiciel', 'ingenierie logicielle', 'developpeur',
      'developpeuse', 'developpement web', 'developpement mobile', 'developpement logiciel',
      'developpement d application', 'developpement d applications', 'developpement informatique',
      'logiciel', 'software', 'fullstack', 'full stack', 'frontend', 'backend', 'programmeur',
      'programmation', 'devops', 'cloud', 'react', 'react native', 'flutter', 'angular', 'vue',
      'next js', 'node js', 'javascript', 'typescript', 'java', 'php', 'laravel', 'symfony',
      'django', 'fastapi', 'api rest', 'developpeur web', 'developpeur mobile', 'webmaster', 'wordpress',
    ],
    ignoreSocialNoise: true,
  },
  {
    id: 'DATA_IA',
    studentMajorHints: [
      'data', 'intelligence artificielle', 'ia', 'machine learning', 'deep learning',
      'big data', 'business intelligence', 'data science', 'statistique', 'statistiques',
    ],
    offerKeywords: [
      'data analyst', 'data scientist', 'data engineer', 'data science', 'analyse de donnees',
      'analyste de donnees', 'science des donnees', 'big data', 'intelligence artificielle', 'ia',
      'machine learning', 'deep learning', 'power bi', 'business intelligence', 'bi', 'tableau',
      'prompt engineering', 'llm', 'data mining',
    ],
    ignoreSocialNoise: true,
  },
  {
    id: 'RESEAUX_TELECOM',
    studentMajorHints: [
      'reseau', 'reseaux', 'telecom', 'telecoms', 'telecommunications', 'cybersecurite',
      'securite informatique', 'administration systeme', 'systemes et reseaux',
    ],
    offerKeywords: [
      'reseau', 'reseaux', 'telecom', 'telecoms', 'telecommunication', 'telecommunications',
      'cybersecurite', 'fibre optique', 'cisco', 'ccna', 'administrateur systeme',
      'administrateur reseau', 'technicien reseau', 'infrastructure informatique', 'infrastructure it',
      'routage', 'linux', 'sysadmin', 'pare feu', 'firewall', 'virtualisation', 'helpdesk',
      'support informatique', 'support it', 'maintenance informatique',
    ],
    ignoreSocialNoise: true,
  },
  {
    id: 'DESIGN_MEDIA',
    studentMajorHints: [
      'design', 'multimedia', 'ui', 'ux', 'ui ux', 'graphisme', 'infographie', 'audiovisuel',
      'creation graphique', 'motion design', 'conception produit',
    ],
    offerKeywords: [
      'design', 'designer', 'ui', 'ux', 'ui ux', 'graphiste', 'graphique', 'infographiste',
      'infographie', 'figma', 'photoshop', 'illustrator', 'montage video', 'monteur video',
      'motion design', 'multimedia', 'branding', 'identite visuelle', 'webdesign', 'webdesigner',
      'directeur artistique', 'videaste', 'creatif', 'adobe',
    ],
  },
  {
    id: 'GENIE_ELECTRIQUE',
    studentMajorHints: [
      'genie electrique', 'electrique', 'electricite', 'energie', 'energies renouvelables',
      'automatisme', 'electromecanique', 'electronique', 'maintenance industrielle', 'genie industriel',
      'mecanique',
    ],
    offerKeywords: [
      'electricite', 'electricien', 'electrique', 'electronique', 'electrotechnique',
      'electromecanique', 'automatisme', 'automaticien', 'energie', 'energies renouvelables',
      'solaire', 'photovoltaique', 'maintenance industrielle', 'industriel', 'industrielle',
      'mecanique', 'mecanicien', 'courant fort', 'courant faible', 'haute tension',
      'technicien de maintenance', 'genie electrique', 'froid et climatisation',
    ],
  },
  {
    id: 'BTP_CIVIL',
    studentMajorHints: [
      'btp', 'genie civil', 'batiment', 'travaux publics', 'architecture', 'topographie',
      'urbanisme', 'construction', 'geotechnique',
    ],
    offerKeywords: [
      'btp', 'genie civil', 'chantier', 'batiment', 'construction', 'travaux publics',
      'conducteur de travaux', 'chef de chantier', 'topographe', 'topographie', 'geotechnique',
      'architecture', 'architecte', 'urbanisme', 'autocad', 'bim', 'revit', 'metreur',
      'devis quantitatif', 'calcul de structures', 'voirie', 'ouvrages',
    ],
  },
  {
    id: 'FINANCE_COMPTA',
    studentMajorHints: [
      'comptabilite', 'finance', 'audit', 'banque', 'controle de gestion', 'fiscalite',
      'microfinance', 'actuariat', 'fintech', 'assurance',
    ],
    offerKeywords: [
      'comptable', 'comptabilite', 'aide comptable', 'assistant comptable', 'finance',
      'financier', 'financiere', 'audit', 'auditeur', 'auditrice', 'banque', 'bancaire',
      'microfinance', 'tresorerie', 'tresorier', 'fiscal', 'fiscalite', 'controle de gestion',
      'controleur de gestion', 'syscohada', 'cobac', 'cemac', 'sage saari', 'sage', 'bilan',
      'expertise comptable', 'analyste financier', 'analyste credit', 'assurance',
    ],
  },
  {
    id: 'ECONOMIE_GESTION',
    studentMajorHints: [
      'economie', 'economique', 'gestion', 'management', 'administration des affaires',
      'sciences economiques', 'gestion de projet',
    ],
    offerKeywords: [
      'economie', 'economiste', 'economique', 'econometrie', 'etude de marche',
      'analyse de marche', 'gestion de projet', 'chef de projet', 'charge de projet',
      'business development', 'business analyst', 'suivi et evaluation', 'suivi evaluation',
      'administration des affaires', 'management', 'conseiller clientele',
    ],
  },
  {
    id: 'MARKETING_COM',
    studentMajorHints: [
      'marketing', 'communication', 'commerce', 'commercial', 'vente', 'negociation',
      'relations publiques', 'digital marketing', 'e commerce', 'publicite',
    ],
    offerKeywords: [
      'marketing', 'commercial', 'commerciale', 'technico commercial', 'communication',
      'community manager', 'community management', 'reseaux sociaux', 'media sociaux',
      'vente', 'ventes', 'vendeur', 'vendeuse', 'sales', 'prospection', 'teleconseiller',
      'relation client', 'service client', 'seo', 'copywriting', 'publicite', 'e commerce',
      'digital marketing', 'marketing digital', 'merchandiser', 'chef de produit',
    ],
  },
  {
    id: 'RH_ADMIN',
    studentMajorHints: [
      'ressources humaines', 'rh', 'grh', 'gestion administrative', 'secretariat', 'assistanat',
      'assistant de direction', 'administration',
    ],
    offerKeywords: [
      'ressources humaines', 'rh', 'grh', 'recrutement', 'charge de recrutement', 'paie',
      'gestion de la paie', 'assistant administratif', 'assistante administrative',
      'gestion administrative', 'secretariat', 'secretaire', 'assistant de direction',
      'assistante de direction', 'office manager', 'accueil', 'standardiste', 'archivage',
    ],
  },
  {
    id: 'DROIT',
    studentMajorHints: [
      'droit', 'juridique', 'juriste', 'sciences politiques', 'droit des affaires',
      'droit public', 'droit prive', 'contentieux', 'notariat',
    ],
    offerKeywords: [
      'droit', 'juridique', 'juriste', 'assistant juridique', 'contentieux', 'ohada',
      'droit des affaires', 'droit du travail', 'avocat', 'notaire', 'notarial',
      'conformite', 'compliance', 'redaction de contrats', 'veille juridique', 'cabinet d avocats',
    ],
  },
  {
    id: 'LOGISTIQUE',
    studentMajorHints: [
      'logistique', 'transport', 'supply chain', 'transit', 'douane', 'achat', 'achats',
      'commerce international', 'gestion des stocks',
    ],
    offerKeywords: [
      'logistique', 'logisticien', 'supply chain', 'transport', 'transit', 'transitaire',
      'douane', 'douanier', 'dedouanement', 'fret', 'import export', 'entrepot',
      'gestion des stocks', 'gestionnaire de stock', 'magasinier', 'approvisionnement',
      'acheteur', 'achats', 'camcis', 'portuaire',
    ],
  },
  {
    id: 'SANTE',
    studentMajorHints: [
      'medecine', 'pharmacie', 'sante', 'biologie', 'biochimie', 'biomedical', 'soins',
      'infirmier', 'laboratoire', 'sante publique',
    ],
    offerKeywords: [
      'sante', 'sante publique', 'medical', 'medicale', 'medecin', 'infirmier', 'infirmiere',
      'pharmacie', 'pharmacien', 'pharmaceutique', 'biologie medicale', 'biologiste',
      'biochimie', 'biomedical', 'laboratoire', 'clinique', 'hopital', 'epidemiologie',
      'soins', 'delegue medical', 'sage femme',
    ],
  },
  {
    id: 'AGRO',
    studentMajorHints: [
      'agronomie', 'agro', 'agro industrie', 'agroalimentaire', 'agriculture', 'elevage',
      'environnement', 'foresterie', 'productions animales', 'productions vegetales',
    ],
    offerKeywords: [
      'agronome', 'agronomie', 'agricole', 'agriculture', 'agroalimentaire', 'agro industrie',
      'exploitation agricole', 'elevage', 'production vegetale', 'irrigation', 'phytosanitaire',
      'environnement', 'foresterie', 'halieutique', 'genie rural',
    ],
  },
];

const CROSS_DOMAIN_AFFINITY: Record<DomainId, Partial<Record<DomainId, number>>> = {
  TECH_DEV: { TECH_DEV: 1.0, DATA_IA: 0.70, RESEAUX_TELECOM: 0.60, DESIGN_MEDIA: 0.50 },
  DATA_IA: { DATA_IA: 1.0, TECH_DEV: 0.70, ECONOMIE_GESTION: 0.55, FINANCE_COMPTA: 0.50 },
  RESEAUX_TELECOM: { RESEAUX_TELECOM: 1.0, TECH_DEV: 0.60, GENIE_ELECTRIQUE: 0.45 },
  DESIGN_MEDIA: { DESIGN_MEDIA: 1.0, MARKETING_COM: 0.60, TECH_DEV: 0.50 },
  GENIE_ELECTRIQUE: { GENIE_ELECTRIQUE: 1.0, BTP_CIVIL: 0.50, RESEAUX_TELECOM: 0.45 },
  BTP_CIVIL: { BTP_CIVIL: 1.0, GENIE_ELECTRIQUE: 0.50, LOGISTIQUE: 0.35 },
  FINANCE_COMPTA: { FINANCE_COMPTA: 1.0, ECONOMIE_GESTION: 0.75, DROIT: 0.50, RH_ADMIN: 0.50, DATA_IA: 0.45 },
  ECONOMIE_GESTION: { ECONOMIE_GESTION: 1.0, FINANCE_COMPTA: 0.75, MARKETING_COM: 0.60, RH_ADMIN: 0.60, LOGISTIQUE: 0.50, DATA_IA: 0.50 },
  MARKETING_COM: { MARKETING_COM: 1.0, DESIGN_MEDIA: 0.60, ECONOMIE_GESTION: 0.60, LOGISTIQUE: 0.40 },
  RH_ADMIN: { RH_ADMIN: 1.0, DROIT: 0.65, ECONOMIE_GESTION: 0.60, FINANCE_COMPTA: 0.50 },
  DROIT: { DROIT: 1.0, RH_ADMIN: 0.65, FINANCE_COMPTA: 0.50 },
  LOGISTIQUE: { LOGISTIQUE: 1.0, ECONOMIE_GESTION: 0.50, MARKETING_COM: 0.40, BTP_CIVIL: 0.35 },
  SANTE: { SANTE: 1.0, AGRO: 0.35 },
  AGRO: { AGRO: 1.0, SANTE: 0.35, LOGISTIQUE: 0.35 },
};

export const detectStudentDomains = (majorText?: string | null): DomainId[] => {
  const norm = normalizeText(majorText || '');
  if (!norm || norm === 'non renseigne') return [];
  const tokens = tokenizeWords(norm);
  const cleanNorm = stripSocialNetworkNoise(norm);
  const cleanTokens = tokenizeWords(cleanNorm);

  const detected: DomainId[] = [];
  for (const def of DOMAIN_DEFS) {
    const t = def.ignoreSocialNoise ? cleanNorm : norm;
    const toks = def.ignoreSocialNoise ? cleanTokens : tokens;
    const hit =
      def.studentMajorHints.some((kw) => hasKeyword(t, toks, kw)) ||
      def.offerKeywords.some((kw) => hasKeyword(t, toks, kw));
    if (hit) detected.push(def.id);
  }
  return detected;
};

export const detectOfferDomains = (job: MatchJobInput): DomainId[] => {
  const primaryNorm = normalizeText([job.title, job.industry ?? ''].join(' '));
  const primaryTokens = tokenizeWords(primaryNorm);
  const primaryClean = stripSocialNetworkNoise(primaryNorm);
  const primaryCleanTokens = tokenizeWords(primaryClean);

  const primaryDomains: DomainId[] = [];
  for (const def of DOMAIN_DEFS) {
    const t = def.ignoreSocialNoise ? primaryClean : primaryNorm;
    const toks = def.ignoreSocialNoise ? primaryCleanTokens : primaryTokens;
    if (def.offerKeywords.some((kw) => hasKeyword(t, toks, kw))) {
      primaryDomains.push(def.id);
    }
  }
  if (primaryDomains.length > 0) return primaryDomains;

  // Fallback to requirements + description only when title and industry revealed no domain.
  const secondaryNorm = normalizeText([...(job.requirements ?? []), job.description ?? ''].join(' '));
  const secondaryClean = stripSocialNetworkNoise(secondaryNorm);
  const secondaryTokens = tokenizeWords(secondaryNorm);
  const secondaryCleanTokens = tokenizeWords(secondaryClean);

  const secondaryDomains: DomainId[] = [];
  for (const def of DOMAIN_DEFS) {
    const t = def.ignoreSocialNoise ? secondaryClean : secondaryNorm;
    const toks = def.ignoreSocialNoise ? secondaryCleanTokens : secondaryTokens;
    if (def.offerKeywords.some((kw) => hasKeyword(t, toks, kw))) {
      secondaryDomains.push(def.id);
    }
  }
  return secondaryDomains;
};

export const fieldMatches = (faculty: string | null | undefined, job: MatchJobInput): boolean => {
  const studentDomains = detectStudentDomains(faculty);
  if (studentDomains.length === 0) return false;
  const offerDomains = detectOfferDomains(job);
  return studentDomains.some((sd) => offerDomains.includes(sd));
};

export const calculateDomainAffinity = (studentDomains: readonly DomainId[], jobDomains: readonly DomainId[]): number => {
  if (studentDomains.length === 0 || jobDomains.length === 0) return 0.20;
  if (studentDomains.some((sd) => jobDomains.includes(sd))) return 1.0;
  let best = 0;
  for (const sd of studentDomains) {
    for (const jd of jobDomains) {
      const aff = CROSS_DOMAIN_AFFINITY[sd]?.[jd] ?? 0;
      if (aff > best) best = aff;
    }
  }
  return best;
};

// Symmetric skill synonym clusters covering all 14 academicCatalog.ts faculties.
const SKILL_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['react', 'react native', 'expo', 'next js', 'frontend', 'javascript', 'typescript'],
  ['typescript', 'javascript', 'node js'],
  ['node js', 'express', 'nestjs', 'api rest', 'apis rest', 'apis', 'backend', 'json', 'postman'],
  ['flutter', 'dart', 'react native', 'mobile', 'android', 'ios'],
  ['html', 'css', 'tailwind', 'frontend', 'web', 'wordpress'],
  ['php', 'laravel', 'symfony', 'backend'],
  ['python', 'django', 'fastapi', 'flask', 'pandas'],
  ['python', 'machine learning', 'deep learning', 'data science', 'prompt engineering', 'llm'],
  ['sql', 'bases de donnees', 'base de donnees', 'postgresql', 'mysql', 'mongodb', 'sqlite'],
  ['git', 'github', 'gitlab', 'ci cd', 'versioning'],
  ['docker', 'devops', 'cloud', 'linux', 'virtualisation', 'deploiement'],
  ['power bi', 'tableau', 'excel avance', 'business intelligence', 'statistiques', 'analyse de donnees'],
  ['administration reseaux', 'reseaux telecoms', 'cisco', 'ccna', 'routage ip', 'tcp ip', 'switch', 'linux'],
  ['cybersecurite', 'securite informatique', 'firewall', 'pare feu', 'audit securite'],
  ['fibre optique', 'cablage', 'reseaux telecoms', 'telecommunications'],
  ['virtualisation', 'vmware', 'proxmox', 'hyper v', 'linux', 'windows server'],
  ['figma', 'ui ux', 'adobe xd', 'wireframes', 'prototypage', 'design interface'],
  ['photoshop', 'illustrator', 'canva', 'graphisme', 'infographie', 'branding', 'identite visuelle'],
  ['montage video', 'motion design', 'premiere pro', 'after effects', 'capcut', 'audiovisuel'],
  ['electricite industrielle', 'schemas electriques', 'courant fort', 'electrotechnique', 'maintenance industrielle'],
  ['automatismes', 'automatismes api', 'api industrielle', 'plc', 'automates programmables', 'electromecanique'],
  ['energies renouvelables', 'solaire', 'photovoltaique', 'energie solaire'],
  ['autocad', 'autocad electrique', 'bim', 'revit', 'archicad', 'cao', 'dao'],
  ['calcul de structures', 'genie civil', 'gestion de chantier', 'btp', 'metreur', 'devis quantitatif', 'topographie'],
  ['qhse', 'hse', 'hygiene securite environnement', 'securite au travail', 'normes iso'],
  ['syscohada', 'comptabilite', 'comptabilite generale', 'comptabilite analytique', 'sage', 'sage saari', 'bilan'],
  ['analyse financiere', 'finance', 'etats financiers', 'ratios financiers', 'tresorerie', 'modelisation financiere'],
  ['audit', 'controle de gestion', 'tableaux de bord', 'kpis', 'budget'],
  ['fiscalite', 'droit fiscal', 'declarations fiscales', 'impots', 'dgi'],
  ['cobac', 'cemac', 'banque', 'conformite bancaire', 'analyse credit'],
  ['excel', 'excel avance', 'tableaux croises dynamiques', 'vba', 'pack office', 'bureautique'],
  ['word', 'powerpoint', 'pack office', 'bureautique', 'secretariat', 'saisie'],
  ['marketing digital', 'reseaux sociaux', 'community management', 'seo', 'google analytics', 'meta ads', 'copywriting'],
  ['vente', 'negociation', 'prospection', 'relation client', 'sens commercial', 'crm'],
  ['recrutement', 'gestion administrative', 'paie', 'communication interne', 'ressources humaines'],
  ['droit ohada', 'droit des affaires', 'redaction de contrats', 'contrats', 'contentieux', 'veille juridique', 'conformite'],
  ['droit du travail', 'droit social', 'contrats de travail', 'paie'],
  ['gestion des stocks', 'inventaire', 'inventaires', 'approvisionnement', 'magasinage', 'wms'],
  ['supply chain', 'logistique', 'transport international', 'transit', 'douane', 'camcis', 'import export', 'fret'],
  ['erp', 'sap', 'odoo', 'progiciel'],
  ['gestion de projet', 'planification', 'suivi evaluation', 'scrum', 'agile', 'ms project'],
  ['analyse de marche', 'etude de marche', 'statistiques', 'econometrie', 'spss', 'stata'],
  ['sante publique', 'epidemiologie', 'gestion hospitaliere', 'soins', 'pharmacologie', 'biologie medicale'],
  ['controle qualite', 'haccp', 'normes iso', 'assurance qualite', 'normes sanitaires'],
  ['production vegetale', 'agro alimentaire', 'agroalimentaire', 'gestion d exploitation', 'irrigation', 'elevage', 'agronomie'],
  ['anglais professionnel', 'anglais', 'bilingue', 'english'],
  ['communication', 'travail d equipe', 'resolution de problemes', 'rigueur', 'organisation'],
];

export const expandSkillAtoms = (skills: readonly string[]): string[] => {
  const atoms = new Set<string>();
  for (const raw of skills) {
    const full = normalizeText(raw);
    if (full.length >= 2) atoms.add(full);

    // Split explicit list separators ("React / React Native", "Node.js & APIs") without tearing "CI/CD".
    const parts = (raw || '').split(LIST_SPLIT_RE);
    for (const part of parts) {
      const norm = normalizeText(part);
      if (norm.length >= 2 && !STOP_WORDS.has(norm)) {
        atoms.add(norm);
        if (norm === 'ui ux') {
          atoms.add('ui');
          atoms.add('ux');
        }
      }
    }
  }
  return Array.from(atoms);
};

const atomContainsPhrase = (haystack: string, needle: string): boolean => {
  if (!haystack.includes(normalizeText(needle))) return false;
  return hasKeyword(haystack, tokenizeWords(haystack), needle);
};

const skillClusterCache = new Map<string, readonly number[]>();

const findSkillClusterMatches = (atom: string): readonly number[] =>
  skillClusterCache.get(atom) ?? remember(skillClusterCache, atom, computeSkillClusterMatches(atom));

const computeSkillClusterMatches = (atom: string): number[] => {
  const indices: number[] = [];
  for (let i = 0; i < SKILL_SYNONYM_GROUPS.length; i += 1) {
    const group = SKILL_SYNONYM_GROUPS[i];
    if (group.some((item) => item === atom || (item.length >= 4 && atomContainsPhrase(atom, item)) || (atom.length >= 4 && atomContainsPhrase(item, atom)))) {
      indices.push(i);
    }
  }
  return indices;
};

export const skillAtomSimilarity = (userSkillAtoms: readonly string[], reqRaw: string): number => {
  const reqAtoms = expandSkillAtoms([reqRaw]);
  if (userSkillAtoms.length === 0 || reqAtoms.length === 0) return 0;

  let best = 0;
  for (const rAtom of reqAtoms) {
    for (const uAtom of userSkillAtoms) {
      if (uAtom === rAtom) return 1.0;
      if ((rAtom.length >= 4 && atomContainsPhrase(uAtom, rAtom)) || (uAtom.length >= 4 && atomContainsPhrase(rAtom, uAtom))) {
        best = Math.max(best, 0.92);
      }
    }
  }
  if (best >= 0.92) return best;

  // Bidirectional synonym cluster lookup.
  for (const rAtom of reqAtoms) {
    const reqClusters = findSkillClusterMatches(rAtom);
    if (reqClusters.length === 0) continue;
    for (const uAtom of userSkillAtoms) {
      const uClusters = findSkillClusterMatches(uAtom);
      if (uClusters.some((c) => reqClusters.includes(c))) {
        best = Math.max(best, 0.75);
      }
    }
  }
  if (best >= 0.75) return best;

  // Meaningful domain word overlap (>= 5 chars, non-generic).
  for (const rAtom of reqAtoms) {
    const rWords = tokenizeWords(rAtom).filter((w) => w.length >= 5 && !GENERIC_SKILL_WORDS.has(w));
    if (rWords.length === 0) continue;
    for (const uAtom of userSkillAtoms) {
      const uWords = tokenizeWords(uAtom).filter((w) => w.length >= 5 && !GENERIC_SKILL_WORDS.has(w));
      if (rWords.some((rw) => uWords.some((uw) => uw === rw || uw.slice(0, 6) === rw.slice(0, 6)))) {
        best = Math.max(best, 0.45);
      }
    }
  }
  return best;
};

export const isSkillCoveredByStudent = (studentSkills: readonly string[], requirement: string): boolean => {
  const atoms = expandSkillAtoms(studentSkills);
  return skillAtomSimilarity(atoms, requirement) >= 0.75;
};

/** Pure coverage ratio (0-100) of offer requirements by student skills (used by onboarding welcome & alerts). */
export const computeRequirementsCoverage = (
  studentSkills: readonly string[],
  requirements: readonly string[],
): number => {
  const validReqs = requirements.map((r) => r.trim()).filter((r) => normalizeText(r).length >= 2);
  const atoms = expandSkillAtoms(studentSkills);
  if (atoms.length === 0 || validReqs.length === 0) return 0;
  const covered = validReqs.filter((req) => skillAtomSimilarity(atoms, req) >= 0.75).length;
  return Math.round((covered / validReqs.length) * 100);
};

export const scoreOfferForAlert = (
  student: { skills: readonly string[]; faculty?: string | null },
  job: MatchJobInput,
): number => {
  const validSkills = student.skills.map((s) => s.trim()).filter((s) => normalizeText(s).length >= 2);
  const validReqs = (job.requirements ?? []).map((r) => r.trim()).filter((r) => normalizeText(r).length >= 2);
  const field = fieldMatches(student.faculty, job) ? 100 : 0;
  if (validSkills.length === 0) return field ? 70 : 0;

  let skillPart: number;
  if (validReqs.length > 0) {
    skillPart = computeRequirementsCoverage(validSkills, validReqs);
  } else {
    const offerNorm = normalizeText([job.title, job.industry ?? '', job.description ?? ''].join(' '));
    const offerTokens = tokenizeWords(offerNorm);
    const matched = validSkills.filter((skill) =>
      expandSkillAtoms([skill]).some((atom) => atom.length >= 3 && hasKeyword(offerNorm, offerTokens, atom)),
    ).length;
    skillPart = Math.min(100, matched * 35);
  }
  if (field === 0 && skillPart === 0) return 0;
  return Math.round(0.65 * skillPart + 0.35 * field);
};

const resolveCityCluster = (text: string): string => {
  const norm = normalizeText(text);
  if (!norm) return '';
  const tokens = tokenizeWords(norm);
  if (hasKeyword(norm, tokens, 'douala') || hasKeyword(norm, tokens, 'enspd') || hasKeyword(norm, tokens, 'essec') || hasKeyword(norm, tokens, 'iuc') || hasKeyword(norm, tokens, 'iug')) return 'douala';
  if (hasKeyword(norm, tokens, 'yaounde') || hasKeyword(norm, tokens, 'soa') || hasKeyword(norm, tokens, 'ensp') || hasKeyword(norm, tokens, 'enam') || hasKeyword(norm, tokens, 'ucac') || hasKeyword(norm, tokens, 'iai') || hasKeyword(norm, tokens, 'siantou')) return 'yaounde';
  if (hasKeyword(norm, tokens, 'buea') || hasKeyword(norm, tokens, 'limbe') || hasKeyword(norm, tokens, 'tiko') || hasKeyword(norm, tokens, 'kumba')) return 'sud_ouest';
  if (hasKeyword(norm, tokens, 'bafoussam') || hasKeyword(norm, tokens, 'dschang') || hasKeyword(norm, tokens, 'bandjoun') || hasKeyword(norm, tokens, 'foumban') || hasKeyword(norm, tokens, 'mbouda') || hasKeyword(norm, tokens, 'bangangte')) return 'ouest';
  if (hasKeyword(norm, tokens, 'bamenda')) return 'nord_ouest';
  if (hasKeyword(norm, tokens, 'garoua') || hasKeyword(norm, tokens, 'maroua') || hasKeyword(norm, tokens, 'ngaoundere') || hasKeyword(norm, tokens, 'adamaoua')) return 'grand_nord';
  if (hasKeyword(norm, tokens, 'kribi') || hasKeyword(norm, tokens, 'ebolowa') || hasKeyword(norm, tokens, 'sangmelima')) return 'sud';
  if (hasKeyword(norm, tokens, 'edea')) return 'edea';
  if (hasKeyword(norm, tokens, 'bertoua') || hasKeyword(norm, tokens, 'batouri')) return 'est';
  return '';
};

const evaluateLocationScore = (jobLocation?: string | null, student?: MatchStudentInput): number => {
  const jobLoc = normalizeText(jobLocation || '');
  if (/remote|teletravail|en ligne|hybride|partout|national/.test(jobLoc)) return 10;

  const studentCity =
    resolveCityCluster(student?.location || '') ||
    resolveCityCluster(student?.address || '') ||
    resolveCityCluster(student?.university || '') ||
    resolveCityCluster(student?.major || '');
  const jobCity = resolveCityCluster(jobLoc);

  if (!studentCity || !jobCity) return 5;
  if (studentCity === jobCity) return 10;
  if ((studentCity === 'douala' && jobCity === 'edea') || (studentCity === 'edea' && jobCity === 'douala')) return 9;
  if ((studentCity === 'douala' && jobCity === 'sud_ouest') || (studentCity === 'sud_ouest' && jobCity === 'douala')) return 8;
  if ((studentCity === 'ouest' && jobCity === 'nord_ouest') || (studentCity === 'nord_ouest' && jobCity === 'ouest')) return 7.5;
  if ((studentCity === 'sud' && (jobCity === 'douala' || jobCity === 'yaounde')) || ((studentCity === 'douala' || studentCity === 'yaounde') && jobCity === 'sud')) return 6;
  if ((studentCity === 'douala' && jobCity === 'yaounde') || (studentCity === 'yaounde' && jobCity === 'douala')) return 4;
  return 2;
};

const evaluateStudyLevelScore = (educationLevel?: string | null, kind?: string | null, contractType?: string | null): number => {
  const levelStr = normalizeText(educationLevel || '');
  const offerType = normalizeText(`${contractType || ''} ${kind || ''}`);
  if (!levelStr || !offerType) return 2.5;

  const isJunior = /bts|dut|deug|licence 1|licence 2|l1|l2|bac\+2/.test(levelStr);
  const isMid = /licence 3|licence pro|l3|bachelor|bac\+3/.test(levelStr);
  const isSenior = /master|ingenieur|m1|m2|dea|dess|doctorat|bac\+5/.test(levelStr);

  const isJob = /emploi|cdi|cdd|premier emploi/.test(offerType) && !/stage/.test(offerType);
  const isPfe = /pfe|fin d etudes|memoire/.test(offerType);

  if (isMid) return isJob ? 4 : 5;
  if (isSenior) return isPfe || isJob ? 5 : 4;
  if (isJunior) return isJob ? 1.5 : isPfe ? 3 : 5;
  return 3.5;
};

const capitalize = (value: string): string =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : value;

export const analyzeDeterministicMatch = (
  job: MatchJobInput,
  student: MatchStudentInput,
): DeterministicMatchResult => {
  const studentSkills = (student.skills ?? []).map((s) => s.trim()).filter((s) => normalizeText(s).length >= 2);
  const jobRequirements = (job.requirements ?? []).map((r) => r.trim()).filter((r) => normalizeText(r).length >= 2);
  const studentDomains = detectStudentDomains(student.major);
  const jobDomains = detectOfferDomains(job);
  const domainAffinity = calculateDomainAffinity(studentDomains, jobDomains);

  // 1. Skills overlap (0..50)
  const userAtoms = expandSkillAtoms(studentSkills);
  const offerNorm = normalizeText([job.title, job.industry ?? '', job.description ?? ''].join(' '));
  const offerTokens = tokenizeWords(offerNorm);

  const matchedDirect: string[] = [];
  const matchedRelated: string[] = [];
  const matchedRequirements: string[] = [];
  const missingRequirements: string[] = [];

  let skillsRatio = 0;

  if (studentSkills.length === 0) {
    skillsRatio = 0;
  } else if (jobRequirements.length > 0) {
    let totalPoints = 0;
    for (const req of jobRequirements) {
      const sim = skillAtomSimilarity(userAtoms, req);
      if (sim >= 0.9) {
        totalPoints += 1.0;
        matchedRequirements.push(req);
        const matchedSkill = studentSkills.find((s) => skillAtomSimilarity(expandSkillAtoms([s]), req) >= 0.9) || req;
        if (!matchedDirect.includes(matchedSkill)) matchedDirect.push(matchedSkill);
      } else if (sim >= 0.7) {
        totalPoints += 0.75;
        matchedRequirements.push(req);
        const matchedSkill = studentSkills.find((s) => skillAtomSimilarity(expandSkillAtoms([s]), req) >= 0.7) || req;
        if (!matchedRelated.includes(matchedSkill)) matchedRelated.push(matchedSkill);
      } else if (sim >= 0.4) {
        totalPoints += 0.45;
        missingRequirements.push(req);
      } else {
        missingRequirements.push(req);
      }
    }

    // Check extra student skills mentioned explicitly in the title/description only if there's already domain or req fit.
    if (totalPoints > 0 || domainAffinity >= 0.5) {
      for (const s of studentSkills) {
        if (matchedDirect.includes(s) || matchedRelated.includes(s)) continue;
        const foundInText = expandSkillAtoms([s]).some(
          (atom) => atom.length >= 3 && hasKeyword(offerNorm, offerTokens, atom),
        );
        if (foundInText) {
          totalPoints += 0.25;
          matchedRelated.push(s);
        }
      }
    }

    skillsRatio = Math.min(1, Math.max(0, totalPoints / jobRequirements.length));
  } else {
    // No explicit requirements listed on the offer: look strictly for student skills in title/description.
    for (const s of studentSkills) {
      const foundDirect = expandSkillAtoms([s]).some(
        (atom) => atom.length >= 3 && hasKeyword(offerNorm, offerTokens, atom),
      );
      if (foundDirect) {
        matchedDirect.push(s);
      } else {
        const hasClusterHit = expandSkillAtoms([s]).some((atom) => {
          const clusters = findSkillClusterMatches(atom);
          return clusters.some((idx) =>
            SKILL_SYNONYM_GROUPS[idx].some((syn) => syn.length >= 4 && hasKeyword(offerNorm, offerTokens, syn)),
          );
        });
        if (hasClusterHit) matchedRelated.push(s);
      }
    }
    const effectiveHits = matchedDirect.length + matchedRelated.length * 0.65;
    skillsRatio = effectiveHits === 0 ? 0 : Math.min(1, effectiveHits / 3);
  }

  const scoreSkillsOverlap = Math.round(skillsRatio * 50 * 10) / 10;
  const scoreMajorAffinity = Math.round(domainAffinity * 35 * 10) / 10;
  const scoreLocation = evaluateLocationScore(job.location, student);
  const scoreStudyLevel = evaluateStudyLevelScore(student.educationLevel, job.kind, job.contractType);

  let rawScore = scoreSkillsOverlap + scoreMajorAffinity + scoreLocation + scoreStudyLevel;

  // Hard guardrails against artificial inflation on mismatched offers:
  const totalSkillHits = matchedDirect.length + matchedRelated.length;
  if (studentDomains.length > 0 && jobDomains.length > 0 && domainAffinity < 0.35 && totalSkillHits === 0) {
    rawScore = Math.min(rawScore, 18);
  } else if (studentSkills.length > 0 && jobRequirements.length > 0 && totalSkillHits === 0) {
    rawScore = Math.min(rawScore, 49);
  } else if (studentSkills.length === 0 && domainAffinity < 0.5) {
    rawScore = Math.min(rawScore, 30);
  }

  const finalScore = Math.round(Math.min(100, Math.max(0, rawScore)));
  const uniqueStrengths = Array.from(new Set([...matchedDirect, ...matchedRelated]));

  const matchedPoints: string[] = [];
  if (domainAffinity >= 0.8) {
    matchedPoints.push(
      `Ta filière (${student.major || 'Universitaire'}) correspond directement au poste de ${job.title}.`,
    );
  } else if (domainAffinity >= 0.5) {
    matchedPoints.push(
      `Profil connexe : ta formation (${student.major || 'Universitaire'}) partage des bases utiles avec ce secteur.`,
    );
  } else if (studentDomains.length > 0 && jobDomains.length > 0) {
    matchedPoints.push(
      `Domaine différent : cette offre cible un autre métier que ta filière (${student.major}).`,
    );
  } else {
    matchedPoints.push(
      `Complète ta filière et tes compétences dans ton profil pour affiner ce score.`,
    );
  }

  if (matchedDirect.length > 0) {
    matchedPoints.push(
      `Compétences directement alignées : ${matchedDirect.slice(0, 3).map(capitalize).join(', ')}.`,
    );
  } else if (matchedRelated.length > 0) {
    matchedPoints.push(
      `Compétences transférables détectées : ${matchedRelated.slice(0, 3).map(capitalize).join(', ')}.`,
    );
  } else if (missingRequirements.length > 0) {
    matchedPoints.push(
      `Compétences demandées absentes de ton profil : ${missingRequirements.slice(0, 3).join(', ')}.`,
    );
  } else {
    matchedPoints.push(
      studentSkills.length === 0
        ? 'Ajoute tes compétences réelles dans Mon Profil pour calculer la correspondance exacte.'
        : 'Aucune de tes compétences déclarées n’apparaît explicitement dans cette annonce.',
    );
  }

  let strategicAdvice = '';
  if (finalScore >= 80) {
    strategicAdvice = matchedDirect.length > 0
      ? `Mets en avant ${matchedDirect.slice(0, 2).map(capitalize).join(' et ')} dès le haut de ton CV et dans ta lettre.`
      : 'Ton profil colle bien à cette offre : personnalise tes réalisations concrètes avant d’envoyer.';
  } else if (finalScore >= 60) {
    strategicAdvice = missingRequirements.length > 0
      ? `Tu as une bonne base ; précise ton niveau sur ${missingRequirements.slice(0, 2).join(', ')} pour rassurer le recruteur.`
      : 'Appuie-toi sur tes projets académiques ou personnels proches des missions demandées.';
  } else if (finalScore >= 40) {
    strategicAdvice = missingRequirements.length > 0
      ? `Offre exigeante sur ${missingRequirements.slice(0, 2).join(', ')} : vérifie si tu maîtrises ces outils et ajoute-les à ton profil.`
      : 'Profil partiellement aligné : mets en avant tes compétences transférables si tu postules.';
  } else {
    strategicAdvice =
      'Correspondance faible avec ton profil actuel : privilégie les offres mieux alignées avec ta filière et tes compétences.';
  }

  return {
    score: finalScore,
    domainAffinity,
    matchedDirect,
    matchedRelated,
    missingRequirements,
    matchedRequirements,
    studentDomains,
    jobDomains,
    breakdown: {
      skillsOverlap: scoreSkillsOverlap,
      majorAffinity: scoreMajorAffinity,
      locationProximity: scoreLocation,
      studyLevelContract: scoreStudyLevel,
    },
    matchedPoints,
    strategicAdvice,
    keyStrengths: uniqueStrengths,
  };
};
