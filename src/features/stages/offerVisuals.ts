import type { StageJob } from '../../types';

type Sector = 'tech' | 'finance' | 'btp' | 'marketing' | 'logistique' | 'sante' | 'droit' | 'admin' | 'default';

const BANNER_POOLS: Record<Sector, string[]> = {
  tech: [
    'https://images.unsplash.com/photo-1555066931-4365d14bab8c?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=900&auto=format&fit=crop&q=80',
  ],
  finance: [
    'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1554224155-8d04cb21cd6c?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1460925895917-afdab827c52f?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1590283603385-17ffb3a7f29f?w=900&auto=format&fit=crop&q=80',
  ],
  btp: [
    'https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1541888946425-d81bb19240f5?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1503387762-592deb58ef4e?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=900&auto=format&fit=crop&q=80',
  ],
  marketing: [
    'https://images.unsplash.com/photo-1533750349088-cd871a92f312?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1511578314322-379afb476865?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1557804506-669a67965ba0?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1552664730-d307ca884978?w=900&auto=format&fit=crop&q=80',
  ],
  logistique: [
    'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1494412574643-ff11b0a5c1c3?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1578575437130-527eed3abbec?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1587293852726-70cdb56c2866?w=900&auto=format&fit=crop&q=80',
  ],
  sante: [
    'https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1532938911079-1b06ac7ceec7?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?w=900&auto=format&fit=crop&q=80',
  ],
  droit: [
    'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1479142506502-19b3a3b7ff33?w=900&auto=format&fit=crop&q=80',
  ],
  admin: [
    'https://images.unsplash.com/photo-1521737604893-d14cc237f11d?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1497215728101-856f4ea42174?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1497366216548-37526070297c?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1600880292203-757bb62b4baf?w=900&auto=format&fit=crop&q=80',
  ],
  default: [
    'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1531482615713-2afd69097998?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1556761175-b413da4baf72?w=900&auto=format&fit=crop&q=80',
    'https://images.unsplash.com/photo-1542744173-8e7e53415bb0?w=900&auto=format&fit=crop&q=80',
  ],
};

// Checked in this order. Word starts only: « com » must not match « compétences », nor « port » « support ».
const SECTOR_WORDS: [Sector, RegExp][] = [
  ['finance', /(^|[^a-zà-ÿ])(financ|banqu|banc|audit|compta|account|cobac|cemac|bourse|trésor|assurance|fiscal)/],
  ['sante', /(^|[^a-zà-ÿ])(santé|pharmac|médica(l|ux)|médecin|biolog|biochim|biomédic|laborat|infirmi|soignant)/],
  ['droit', /(^|[^a-zà-ÿ])(droit|jurid|juriste|contentieux|légal|avocat|ohada)/],
  ['btp', /(^|[^a-zà-ÿ])(btp|génie civil|bâtiment|travaux publics|architect|construction|chantier|électricien|topograph)/],
  ['marketing', /(^|[^a-zà-ÿ])(market|commerc|communica|community|com(?![a-zà-ÿ])|vente|vendeu|sales|publicit|brand|événement|cosmét|contenu|journalis|graphi)/],
  ['logistique', /(^|[^a-zà-ÿ])(logisti|transit|supply|douan|portuaire|fret|stock|entrepôt|magasinier|fleet|chauffeur)/],
  ['tech', /(^|[^a-zà-ÿ])(tech(?!nic)|développeu|développement (?:web|mobile|logiciel|d.un)|automatis|ia(?![a-zà-ÿ])|noc(?![a-zà-ÿ])|developer|devops|informati|software|logiciel|web|mobile|télécom|cloud|réseau|cyber|data|fibre|transmission|it(?![a-zà-ÿ]))/],
  ['admin', /(^|[^a-zà-ÿ])(admin|secrét|gestion|ressources humaines|rh(?![a-zà-ÿ])|organisation|assistant|service)/],
];

const sectorIn = (text = ''): Sector | undefined =>
  SECTOR_WORDS.find(([, words]) => words.test(text.toLowerCase()))?.[0];

/** A description mentions a bit of everything: its sector is the one named the most, twice at least. */
const mainSectorOf = (text = ''): Sector | undefined => {
  let best: Sector | undefined;
  let most = 1;
  for (const [sector, words] of SECTOR_WORDS) {
    const count = text.toLowerCase().split(new RegExp(words.source.replace(/\((?!\?)/g, '(?:'))).length - 1;
    if (count > most) [best, most] = [sector, count];
  }
  return best;
};

const sectorOf = (job: StageJob): Sector =>
  sectorIn(job.title) ?? sectorIn(job.company?.industry) ?? mainSectorOf(job.description) ?? 'default';

const seedOf = (id: string): number => {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i) * (i + 1);
  return sum;
};

/** The offer's own flyer when it has one, otherwise a photo of its sector. */
export function getRotatingJobBanner(job: StageJob, index: number = 0): string {
  if (job.flyerUrl && !job.flyerUrl.includes('placeholder')) return job.flyerUrl;
  const pool = BANNER_POOLS[sectorOf(job)];
  return pool[(seedOf(job.id) + index) % pool.length];
}

export function getSectorFallbackBanner(job: StageJob, index: number = 0): string {
  return getRotatingJobBanner({ ...job, flyerUrl: undefined }, index);
}

export function getWorkspacePhotos(job: StageJob): string[] {
  return job.workspacePhotos?.length ? job.workspacePhotos : BANNER_POOLS[sectorOf(job)].slice(0, 5);
}

/**
 * Sector photo of every offer of a grid. Two offers close to each other do not get the same one
 * as long as their sector has another.
 */
export function assignSectorPhotos(jobs: StageJob[], spread = 8): Map<string, string> {
  const photos = new Map<string, string>();
  const recent: string[] = [];
  for (const job of jobs) {
    const pool = BANNER_POOLS[sectorOf(job)];
    const start = seedOf(job.id) % pool.length;
    const inOrder = pool.map((_, i) => pool[(start + i) % pool.length]);
    // All taken: the one seen the longest ago.
    const photo = inOrder.find((uri) => !recent.includes(uri))
      ?? inOrder.reduce((best, uri) => (recent.lastIndexOf(uri) < recent.lastIndexOf(best) ? uri : best));
    photos.set(job.id, photo);
    recent.push(photo);
    if (recent.length > spread) recent.shift();
  }
  return photos;
}
