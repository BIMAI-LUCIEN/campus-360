// ── Grille Tarifaire Officielle Campus 360 (Pay-Per-Action en FCFA) ─────
export const PRICE_STAGE_APPLY = 300; // Candidature à une offre non rémunérée, CV adapté compris (500 si rémunérée, voir features/stages/stagePricing.ts)
export const PRICE_REPORT = 2000;      // Rapport de stage IA (plan gratuit)
export const PRICE_THESIS = 4000;      // Mémoire IA au forfait (ou 1 000 par chapitre ; plan gratuit)
export const PRICE_THESIS_CHAPTER = 1000;
export const PRICE_PDF = 0;            // Lecture de tous les PDF gratuite (l'IA : 5 demandes/jour, puis Pass Révision)
export const MIN_WALLET_RECHARGE = 500;// Seuil de recharge minimum Mobile Money

export type Transaction = {
  id: string;
  label: string;
  amount: number;
  type: 'topup' | 'purchase' | 'withdrawal' | 'commission' | 'report' | 'stage_token' | 'subscription' | 'contribution_reward' | 'pack_purchase' | 'pass_purchase' | 'bonus';
  status: 'success' | 'pending' | 'failed';
  date: string;
};

export type CompanyStatus = 'UNVERIFIED' | 'VERIFIED' | 'SUSPENDED';
// LINK: the offer is applied to on its own website (scraped offers with no contact).
export type ApplyMethod = 'WHATSAPP' | 'EMAIL' | 'LINK' | 'PHYSICAL';
export type JobSource = 'INTERNAL' | 'SCRAPED';
export type AppStatus =
  | 'PENDING'
  | 'SENT_PENDING'
  | 'DELIVERED'
  | 'FAILED'
  | 'REVIEWING'
  | 'INTERVIEW'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'WITHDRAWN';

export type StageCompany = {
  id: string;
  name: string;
  industry: string;
  address: string;
  contactEmail: string;
  contactWhatsapp?: string;
  kybScore: number;
  status: CompanyStatus;
  isPremium: boolean;
  logoUrl?: string;
};

export type JobKind = 'stage' | 'emploi';

export type StageJob = {
  id: string;
  companyId: string;
  title: string;
  description: string;
  requirements: string[];
  applyMethod: ApplyMethod;
  isSponsored: boolean;
  source: JobSource;
  sourceUrl?: string; // URL of the posting, used when applyMethod is 'LINK'
  kind?: JobKind; // 'stage' | 'emploi' (classified by the scraping pipeline)
  createdAt: string;
  expiresAt: string;
  location?: string;
  duration?: string; // ex: '3 mois', '6 mois'
  contractType?: string; // ex: 'Stage PFE', 'Premier Emploi', 'Alternance'
  stipend?: string; // ex: 'Rémunéré (50 000 FCFA/mois)', 'Non rémunéré'
  isPaid?: boolean; // offre rémunérée (envoyé par le serveur)
  applyPriceCoins?: number; // prix de la candidature en coins (1 coin = 1 FCFA)
  applyCredits?: number; // crédits de pack consommés (1 offre non rémunérée, 2 offre rémunérée)
  company?: StageCompany;
  matchScore?: number; // Calculé dynamiquement (ex: 85)
  matchHeadline?: string; // ex: 'Match Exceptionnel (95%)'
  matchBadgeColor?: string; // ex: '#10B981'
  matchReasons?: string[]; // Raisons clés du match
  matchingSkills?: string[];
  matchMissingSkills?: string[];
  matchAdvice?: string;
  matchSource?: 'deterministic' | 'ai' | 'cache';
  flyerUrl?: string;
  videoUrl?: string;
  workspacePhotos?: string[];
};

export type FollowupState = 'due' | 'ask' | 'waiting' | 'exhausted' | 'unconfirmed' | 'none';

export type ApplicationFollowup = {
  state: FollowupState;
  reminderCount: number;
  recipient?: string;
  message?: string;
};

export type StageApplication = {
  id: string;
  studentId: string;
  jobId: string;
  status: AppStatus;
  appliedAt: string;
  cvFileUrl?: string;
  letterFileUrl?: string;
  generatedCvText?: string;
  generatedLetterText?: string;
  lastRemindedAt?: string;
  followup?: ApplicationFollowup;
  statusUpdatedAt?: string;
  job?: StageJob;
  notes?: string;
  officialCv?: OfficialCvData;
};

export type StudentProfileData = {
  id: string;
  authId: string;
  fullName: string;
  phoneWhatsapp?: string;
  email: string;
  educationLevel: string;
  major: string;
  skills: string[];
  portfolioUrl?: string;
  tokens: number;
  isPremium: boolean;
  boostEndsAt?: string;
  completionRate?: number;
  createdAt: string;
};

export type CampusDocument = {
  id: string;
  /** Set when opened from « Mes cours » (private PDF belonging to the signed-in student). */
  courseId?: string;
  title: string;
  description: string;
  university: string;
  faculty: string;
  subject: string;
  teacher: string;
  level: string;
  academicYear: string;
  price: number;
  pageCount: number;
  filePath: string;
  previewPath?: string;
  fileSize: string;
  previewPages: number;
  rating: number;
  sales: number;
  downloads: number;
  uploaderName: string;
  status: 'draft' | 'analyzing' | 'needs_review' | 'published' | 'archived';
  kind?: 'cours' | 'ancien_sujet' | 'corrige' | 'rapport' | 'memoire' | 'autre';
  alwaysFree?: boolean;
  commissionRate: number;
  createdAt: string;
  aiSummary?: string;
  aiTags?: string[];
  aiDifficulty?: string;
  suggestedPrice?: number;
  qualityScore?: number;
  studyPlan?: string[];
  quiz?: Array<{ question: string; answer: string }>;
};

export type CampusPdfPack = {
  id: string;
  title: string;
  description: string;
  university: string;
  faculty: string;
  level: string;
  semester: string;
  packType: 'semester' | 'exam_prep' | 'corrections' | 'course_bundle' | 'catch_up' | 'transversal';
  price: number;
  originalPrice: number;
  discountPercent: number;
  documentIds: string[];
  documentCount: number;
  pageCount: number;
  status: 'draft' | 'needs_review' | 'published' | 'archived';
  sales: number;
  revenue: number;
  aiSummary?: string;
  aiConfidence?: number;
  createdAt: string;
};

export type ScrapedStageReport = {
  id: string;
  title: string;
  theme?: string;
  author?: string;
  school?: string;
  company?: string;
  field: string;
  level?: string;
  academic_year?: string;
  abstract?: string;
  table_of_contents?: string[];
  file_url: string;
  source_platform: string;
  source_url: string;
  tags?: string[];
  quality_score: number;
  view_count?: number;
  download_count?: number;
  created_at: string;
};

// ── Official CV Template Types (Gabarit Officiel 2 Colonnes) ─────────────
export type CvPersonalDetails = {
  nom: string;
  prenom: string;
  nationalite?: string;
  age?: string;
  email: string;
  telephone: string;
  /** City shown on the CV. */
  ville?: string;
  /** Former name of `ville`: older CVs are read with it moved into `ville` (normalizeCv). */
  adresse?: string;
  /** LinkedIn, portfolio: https links only. */
  liens?: string[];
  /** Start date, length and rhythm of the internship, mobility: short free text. */
  disponibilite?: string;
};

/**
 * Structured dates, "YYYY-MM". `fin` may also be "present" ("ce jour").
 * When set, they replace the free `periode` text on the printed CV.
 */
export type CvDateRange = {
  debut?: string;
  fin?: string;
};

export type CvExperience = CvDateRange & {
  poste: string;
  entreprise: string;
  ville: string;
  periode: string;
  missions: string[];
};

export type CvFormation = CvDateRange & {
  diplome: string;
  etablissement: string;
  ville: string;
  periode: string;
};

export type CvRubriqueKind = 'activites' | 'certificats' | 'realisations' | 'personnalisee';

/** Optional section; the order of `OfficialCvData.rubriques` is the printed order. */
export type CvRubrique = {
  id: string;
  kind: CvRubriqueKind;
  titre: string;
  items: string[];
};

export type CvLogicielCategory = {
  categorie?: string;
  items: string[];
};

export type CvCompetences = {
  professionnelles: string[];
  habilitesRelationnelles: string[];
  logiciels: CvLogicielCategory[];
};

export type CvLangue = {
  langue: string;
  niveau: string;
};

export type OfficialCvData = {
  titrePoste: string;
  photoUrl?: string;
  /** Short professional summary (3-4 sentences), written by the AI from the student's facts. */
  profil?: string;
  detailsPersonnels: CvPersonalDetails;
  experiences: CvExperience[];
  formations: CvFormation[];
  competences: CvCompetences;
  langues: CvLangue[];
  loisirs: string[];
  /** Extra sections (activities, certificates, achievements, custom). Absent on older CVs. */
  rubriques?: CvRubrique[];
  /** Education printed before experience (no experience related to the offer). */
  formationEnPremier?: boolean;
};

export type StageKitReadyAnswers = {
  presentation: string;
  whyThisRole: string;
  availability: string;
  keySkills: string;
};

export type StageKitCustomQuestion = {
  question: string;
  answer: string;
  createdAt: string;
};

export type StageApplicationKit = {
  id: string;
  userId: string;
  jobId: string;
  letter: string;
  answers: {
    ready?: StageKitReadyAnswers;
    customQuestions: StageKitCustomQuestion[];
  };
  questionsUsed: number;
  questionsRemaining: number;
  createdAt: string;
  updatedAt: string;
};
