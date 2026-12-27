// Default outlines of internship reports and theses, by field of study. The
// order of the pages follows the reference report (IUT de Douala, 2026). Every
// outline shares the same frame (cover, preliminary pages, introduction,
// chapters, conclusion, references, appendices); only the chapters change, and
// the section titles are what `classifySection` recognises for the layout.
// This file exists twice, identical: mobile-api/lib/document-outlines.ts and
// src/features/documents/documentOutlines.ts (a test compares them).

export const STUDY_FIELDS = ['informatique', 'gestion', 'marketing', 'btp', 'droit', 'sante', 'agronomie', 'education', 'genie_electrique'] as const;
export type StudyField = (typeof STUDY_FIELDS)[number];

export const STUDY_FIELD_LABELS: Record<StudyField, string> = {
  informatique: 'Informatique et réseaux',
  gestion: 'Gestion et comptabilité',
  marketing: 'Marketing et commerce',
  btp: 'BTP et génie civil',
  droit: 'Droit et sciences sociales',
  sante: 'Santé',
  agronomie: 'Agronomie et élevage',
  education: 'Éducation',
  genie_electrique: 'Génie électrique et industriel',
};

/** « Autre filière »: its name is written by the student (custom_field). */
export const OTHER_FIELD = 'autre';
export type DocumentField = StudyField | typeof OTHER_FIELD;

/** Older app versions that send no field, and nothing in the profile. The app itself asks. */
export const DEFAULT_FIELD: StudyField = 'gestion';

export const isDocumentField = (value: unknown): value is DocumentField => value === OTHER_FIELD || isStudyField(value);

export const isStudyField = (value: unknown): value is StudyField =>
  typeof value === 'string' && (STUDY_FIELDS as readonly string[]).includes(value);

const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Best guess from the profile (faculty, speciality, level). Null when nothing matches.
export const fieldFromProfile = (...hints: (string | null | undefined)[]): StudyField | null => {
  const t = fold(hints.filter(Boolean).join(' '));
  if (!t.trim()) return null;
  // No outline fits these: the student is asked instead of getting a plan at random.
  if (/(\bdesign|multimedia|infograph|logistique|transport)/.test(t) && !/(informati|genie logiciel|genie civil|\bbtp\b)/.test(t)) return null;
  if (/(medecin|pharmac|\bsante\b|infirmi|sage.femme|\bsoins\b|biomedic|kinesith)/.test(t)) return 'sante';
  if (/(agronom|agricol|agro|elevage|veterinair|halieuti|foret|forest)/.test(t)) return 'agronomie';
  if (/(informati|genie logiciel|reseau|telecom|data|developpe|numerique|\bia\b|\bsi\b|systemes? d.information)/.test(t)) return 'informatique';
  if (/(genie electrique|electrotech|electroniq|electricit|electromec|mecaniq|industriel|automatism|energie|energetiq|maintenance)/.test(t)) return 'genie_electrique';
  if (/(btp|genie civil|batiment|travaux publics|architect|topograph)/.test(t)) return 'btp';
  if (/(marketing|commerce|commercial|vente|communication)/.test(t)) return 'marketing';
  if (/(droit|juridi|sciences? (sociales|politiques)|sociolog|sciences humaines|relations internationales)/.test(t)) return 'droit';
  if (/(gestion|comptab|finance|banque|audit|economi|ressources humaines|\bgrh\b|management|fiscal)/.test(t)) return 'gestion';
  if (/(education|pedagog|enseignement|didactiq|ecole normale)/.test(t)) return 'education';
  return null;
};

const REPORT_CHAPTERS: Record<DocumentField, string[]> = {
  informatique: [
    'Chapitre 1 : Présentation de l’entreprise et déroulement du stage',
    'Chapitre 2 : Analyse et conception de la solution technique',
    'Chapitre 3 : Mise en œuvre, résultats et difficultés rencontrées',
  ],
  gestion: [
    'Chapitre 1 : Présentation de la structure d’accueil',
    'Chapitre 2 : Organisation du service et déroulement du stage',
    'Chapitre 3 : Travaux réalisés et procédures observées',
    'Chapitre 4 : Analyse critique et recommandations',
  ],
  marketing: [
    'Chapitre 1 : Présentation de l’entreprise et de son marché',
    'Chapitre 2 : Organisation commerciale et déroulement du stage',
    'Chapitre 3 : Actions menées et résultats obtenus',
    'Chapitre 4 : Analyse critique et recommandations',
  ],
  btp: [
    'Chapitre 1 : Présentation de l’entreprise et du projet',
    'Chapitre 2 : Organisation du chantier et déroulement du stage',
    'Chapitre 3 : Travaux suivis, méthodes et calculs',
    'Chapitre 4 : Difficultés rencontrées et recommandations',
  ],
  droit: [
    'Chapitre 1 : Présentation de la structure d’accueil',
    'Chapitre 2 : Déroulement du stage et activités menées',
    'Chapitre 3 : Analyse d’un dossier ou d’une question étudiée',
    'Chapitre 4 : Bilan du stage et recommandations',
  ],
  sante: [
    'Chapitre 1 : Présentation de la structure d’accueil et du service',
    'Chapitre 2 : Déroulement du stage et activités menées',
    'Chapitre 3 : Étude d’un cas ou d’un problème de santé observé',
    'Chapitre 4 : Difficultés rencontrées et recommandations',
  ],
  agronomie: [
    'Chapitre 1 : Présentation de la structure d’accueil et de son milieu',
    'Chapitre 2 : Déroulement du stage et organisation des activités',
    'Chapitre 3 : Travaux réalisés et techniques appliquées',
    'Chapitre 4 : Bilan, difficultés et recommandations',
  ],
  education: [
    'Chapitre 1 : Présentation de l’établissement d’accueil',
    'Chapitre 2 : Déroulement du stage et observation des classes',
    'Chapitre 3 : Préparation et conduite des leçons',
    'Chapitre 4 : Bilan pédagogique et recommandations',
  ],
  genie_electrique: [
    'Chapitre 1 : Présentation de l’entreprise et de ses installations',
    'Chapitre 2 : Organisation du service et déroulement du stage',
    'Chapitre 3 : Travaux réalisés, méthodes et mesures',
    'Chapitre 4 : Bilan, sécurité et recommandations',
  ],
  autre: [
    'Chapitre 1 : Présentation de la structure d’accueil',
    'Chapitre 2 : Déroulement du stage et missions confiées',
    'Chapitre 3 : Travaux réalisés',
    'Chapitre 4 : Bilan du stage et recommandations',
  ],
};

const MEMOIR_CHAPTERS: Record<DocumentField, string[]> = {
  informatique: [
    'Chapitre 1 : Contexte et problématique',
    'Chapitre 2 : État de l’art',
    'Chapitre 3 : Analyse et conception',
    'Chapitre 4 : Réalisation de la solution',
    'Chapitre 5 : Tests, évaluation et discussion',
  ],
  gestion: [
    'Chapitre 1 : Cadre théorique et revue de littérature',
    'Chapitre 2 : Présentation du terrain d’étude',
    'Chapitre 3 : Méthodologie de la recherche',
    'Chapitre 4 : Présentation et analyse des résultats',
    'Chapitre 5 : Discussion et recommandations',
  ],
  marketing: [
    'Chapitre 1 : Cadre théorique et revue de littérature',
    'Chapitre 2 : Présentation du marché et de l’entreprise étudiée',
    'Chapitre 3 : Méthodologie de l’étude',
    'Chapitre 4 : Résultats de l’étude',
    'Chapitre 5 : Discussion et recommandations',
  ],
  btp: [
    'Chapitre 1 : Présentation du projet et problématique',
    'Chapitre 2 : Revue des normes et des méthodes',
    'Chapitre 3 : Études techniques et dimensionnement',
    'Chapitre 4 : Résultats, coûts et planning',
    'Chapitre 5 : Discussion et recommandations',
  ],
  droit: [
    'Chapitre 1 : Cadre juridique et conceptuel',
    'Chapitre 2 : État de la question et revue de littérature',
    'Chapitre 3 : Méthodologie',
    'Chapitre 4 : Analyse et résultats',
    'Chapitre 5 : Discussion et propositions',
  ],
  sante: [
    'Chapitre 1 : Problématique et revue de la littérature',
    'Chapitre 2 : Présentation du terrain d’étude',
    'Chapitre 3 : Méthodologie, population étudiée et éthique',
    'Chapitre 4 : Présentation des résultats',
    'Chapitre 5 : Discussion et recommandations',
  ],
  agronomie: [
    'Chapitre 1 : Contexte et revue de la littérature',
    'Chapitre 2 : Présentation du terrain d’étude',
    'Chapitre 3 : Matériel et méthodes',
    'Chapitre 4 : Présentation des résultats',
    'Chapitre 5 : Discussion et recommandations',
  ],
  education: [
    'Chapitre 1 : Problématique et cadre théorique',
    'Chapitre 2 : Présentation du terrain d’étude',
    'Chapitre 3 : Méthodologie de la recherche',
    'Chapitre 4 : Présentation et analyse des résultats',
    'Chapitre 5 : Discussion et propositions pédagogiques',
  ],
  genie_electrique: [
    'Chapitre 1 : Présentation du système et problématique',
    'Chapitre 2 : État de l’art et normes applicables',
    'Chapitre 3 : Études techniques et dimensionnement',
    'Chapitre 4 : Réalisation, simulation et essais',
    'Chapitre 5 : Résultats, coûts et recommandations',
  ],
  autre: [
    'Chapitre 1 : Contexte et problématique',
    'Chapitre 2 : Revue de la littérature',
    'Chapitre 3 : Méthodologie',
    'Chapitre 4 : Présentation et analyse des résultats',
    'Chapitre 5 : Discussion et recommandations',
  ],
};

export type OutlineKind = 'stage' | 'memoire';

export const outlineFor = (kind: OutlineKind, field: DocumentField): string[] => {
  const memoir = kind === 'memoire';
  return [
    'Page de garde',
    'Dédicace',
    'Remerciements',
    'Sommaire',
    'Résumé',
    'Abstract',
    'Liste des figures',
    'Liste des tableaux',
    'Liste des abréviations',
    'Introduction générale',
    ...(memoir ? MEMOIR_CHAPTERS[field] : REPORT_CHAPTERS[field]),
    'Conclusion générale',
    'Références bibliographiques',
    'Annexes',
    'Table des matières',
  ];
};
