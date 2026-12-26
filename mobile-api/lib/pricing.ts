// Price list (contexte.md §19 and §27), 1 coin = 1 FCFA.
// Application prices and credit costs live in stage-pricing.ts (the app keeps an
// identical copy of that file). No imports: tests load this file on its own.

export const CREDIT_VALIDITY_DAYS = 30;
export const DAY_MS = 24 * 60 * 60 * 1000;

export type OfferCode = 'STARTER' | 'RECHERCHE_ACTIVE' | 'SOUTENANCE' | 'PASS_24H' | 'PASS_7J';

export type Offer = {
  code: OfferCode;
  kind: 'pack' | 'pass';
  label: string;
  priceCoins: number;
  credits: number;
  passHours: number;
  /** Full reports included, written later without paying again. */
  reports?: number;
  description: string;
};

// AI requests a Revision Pass gives per day (Douala day).
export const PASS_DAILY_USES = 40;

export const OFFERS: readonly Offer[] = [
  {
    code: 'STARTER',
    kind: 'pack',
    label: 'Starter',
    priceCoins: 1000,
    credits: 5,
    passHours: 0,
    description: '5 crédits de candidature, valables 30 jours.',
  },
  {
    code: 'RECHERCHE_ACTIVE',
    kind: 'pack',
    label: 'Recherche active',
    priceCoins: 2000,
    credits: 12,
    passHours: 24,
    description: '12 crédits de candidature + 1 jour de Pass Révision, valables 30 jours.',
  },
  {
    code: 'SOUTENANCE',
    kind: 'pack',
    label: 'Pack Soutenance',
    priceCoins: 2700,
    credits: 0,
    passHours: 7 * 24,
    reports: 1,
    description: '1 rapport de stage complet rédigé avec toi + 7 jours de Pass Révision.',
  },
  {
    code: 'PASS_24H',
    kind: 'pass',
    label: 'Pass Révision 24 h',
    priceCoins: 200,
    credits: 0,
    passHours: 24,
    description: `L'IA sur tous tes PDF pendant 24 h, jusqu'à ${PASS_DAILY_USES} demandes par jour.`,
  },
  {
    code: 'PASS_7J',
    kind: 'pass',
    label: 'Pass Révision 7 jours',
    priceCoins: 1000,
    credits: 0,
    passHours: 7 * 24,
    description: `L'IA sur tous tes PDF pendant 7 jours, jusqu'à ${PASS_DAILY_USES} demandes par jour.`,
  },
];

export const findOffer = (code: string): Offer | undefined => OFFERS.find((offer) => offer.code === code);

// Writing workshop: the plan is free, then the full document is paid.
export const REPORT_PRICE = 2000;
export const THESIS_FLAT_PRICE = 4000;
export const THESIS_CHAPTER_PRICE = 1000;
// CV tailored to an offer found outside the app (inside the app it comes with the application).
export const EXTERNAL_CV_PRICE = 300;

// AI on PDFs: reading is free; 5 free requests a day (question, summary, sheet or quiz).
export const FREE_AI_USES_PER_DAY = 5;

// Free coins. All of them but the contribution reward only pay for applications.
export const LAUNCH_SIGNUP_BONUS = 1000;
export const SIGNUP_BONUS = 300;
// PDF contributions: 50 coins each time 5 of the student's PDFs have been published.
export const CONTRIBUTION_REWARD = 50;
export const CONTRIBUTION_REWARD_EVERY = 5;
// Once a day each (Douala day): opening the app, and sharing it.
export const DAILY_LOGIN_REWARD = 50;
export const DAILY_SHARE_REWARD = 50;
// Both together, per calendar month.
export const DAILY_REWARDS_MONTHLY_CAP = 300;
