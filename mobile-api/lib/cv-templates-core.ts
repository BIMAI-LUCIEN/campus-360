export type CvTemplateCategory = 'classique' | 'moderne' | 'ats' | 'creatif' | 'tech' | 'academique';

export type CvLayoutFamily =
  | 'classic'
  | 'sidebar-left'
  | 'sidebar-right'
  | 'banner-top'
  | 'timeline'
  | 'ats-clean'
  | 'executive-split'
  | 'minimal-swiss'
  | 'editorial'
  | 'compact-grid';

export type CvTemplateThemeConfig = {
  accent?: string;
  headerBg?: string;
  headerText?: string;
  sidebarBg?: string;
  fontFamily?: 'sans' | 'serif' | 'mono-accent';
  density?: 'compact' | 'normal' | 'aere';
  showPhoto?: boolean;
};

export type CvTemplateRecord = {
  id: string;
  label: string;
  description: string;
  category: CvTemplateCategory;
  layoutFamily: CvLayoutFamily;
  themeConfig: CvTemplateThemeConfig;
  customCss: string;
  thumbnailUrl: string | null;
  sortOrder: number;
};

export const VALID_CATEGORIES = new Set<CvTemplateCategory>([
  'classique',
  'moderne',
  'ats',
  'creatif',
  'tech',
  'academique',
]);

export const VALID_LAYOUT_FAMILIES = new Set<CvLayoutFamily>([
  'classic',
  'sidebar-left',
  'sidebar-right',
  'banner-top',
  'timeline',
  'ats-clean',
  'executive-split',
  'minimal-swiss',
  'editorial',
  'compact-grid',
]);

export const CV_TEMPLATE_SLUG_RE = /^[a-z0-9][a-z0-9-]{1,40}$/;
const MAX_CUSTOM_CSS_BYTES = 4096;
const HEX_COLOR_RE = /^#[0-9a-f]{3,8}$/i;

const FORBIDDEN_CSS_PATTERNS = [
  /<\/?style/i,
  /<script/i,
  /[<>]/,
  /@import/i,
  /expression\s*\(/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /behavior\s*:/i,
  /-moz-binding/i,
  /url\s*\(\s*['"]?\s*data\s*:\s*text\/html/i,
];

/** Returns the CSS if safe and bounded, or '' when it contains any disallowed construct. */
export const sanitizeCustomCss = (raw: unknown): string => {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_CUSTOM_CSS_BYTES) return '';
  for (const pattern of FORBIDDEN_CSS_PATTERNS) {
    if (pattern.test(trimmed)) return '';
  }
  return trimmed;
};

const safeHex = (value: unknown): string | undefined =>
  typeof value === 'string' && HEX_COLOR_RE.test(value.trim()) ? value.trim() : undefined;

const sanitizeThemeConfig = (raw: unknown): CvTemplateThemeConfig => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const obj = raw as Record<string, unknown>;
  const out: CvTemplateThemeConfig = {};
  const accent = safeHex(obj.accent);
  const headerBg = safeHex(obj.headerBg);
  const headerText = safeHex(obj.headerText);
  const sidebarBg = safeHex(obj.sidebarBg);
  if (accent) out.accent = accent;
  if (headerBg) out.headerBg = headerBg;
  if (headerText) out.headerText = headerText;
  if (sidebarBg) out.sidebarBg = sidebarBg;
  if (obj.fontFamily === 'sans' || obj.fontFamily === 'serif' || obj.fontFamily === 'mono-accent') {
    out.fontFamily = obj.fontFamily;
  }
  if (obj.density === 'compact' || obj.density === 'normal' || obj.density === 'aere') {
    out.density = obj.density;
  }
  if (typeof obj.showPhoto === 'boolean') out.showPhoto = obj.showPhoto;
  return out;
};

const safeThumbnailUrl = (raw: unknown): string | null => {
  if (typeof raw !== 'string') return null;
  const v = raw.trim();
  return v.length <= 500 && /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : null;
};

/** Built-in 25 designs matching sql/0035_cv_templates.sql and 0036_cv_templates_pro.sql (used as fallback when DB is unavailable). */
export const FALLBACK_CV_TEMPLATES: readonly CvTemplateRecord[] = [
  {
    id: 'classic',
    label: 'Officiel',
    description: 'Le gabarit Campus 360, sobre',
    category: 'classique',
    layoutFamily: 'classic',
    themeConfig: { accent: '#0F172A', headerBg: '#FFFFFF', headerText: '#0F172A', sidebarBg: '#F8FAFC', fontFamily: 'sans', density: 'normal', showPhoto: false },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 10,
  },
  {
    id: 'prestige',
    label: 'Prestige',
    description: 'Photo carrée, colonne marine',
    category: 'moderne',
    layoutFamily: 'sidebar-left',
    themeConfig: { accent: '#1E3A5F', headerBg: '#FFFFFF', headerText: '#0F172A', sidebarBg: '#0F2537', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 20,
  },
  {
    id: 'ingenieur',
    label: 'Ingénieur',
    description: 'Frise chronologique, profil technique',
    category: 'tech',
    layoutFamily: 'timeline',
    themeConfig: { accent: '#1D4ED8', headerBg: '#111827', headerText: '#FFFFFF', sidebarBg: '#F1F5F9', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 30,
  },
  {
    id: 'etudiant',
    label: 'Étudiant',
    description: 'Minimaliste, bandeau arrondi',
    category: 'moderne',
    layoutFamily: 'banner-top',
    themeConfig: { accent: '#334155', headerBg: '#F1F5F9', headerText: '#0F172A', sidebarBg: '#FFFFFF', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 40,
  },
  {
    id: 'ats',
    label: 'ATS',
    description: 'Une colonne, lu par les logiciels de tri',
    category: 'ats',
    layoutFamily: 'ats-clean',
    themeConfig: { accent: '#111827', headerBg: '#FFFFFF', headerText: '#111827', sidebarBg: '#FFFFFF', fontFamily: 'sans', density: 'compact', showPhoto: false },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 50,
  },
  {
    id: 'executif',
    label: 'Exécutif',
    description: 'En-tête affirmé, profil cadre & direction',
    category: 'classique',
    layoutFamily: 'executive-split',
    themeConfig: { accent: '#1E293B', headerBg: '#0F172A', headerText: '#FFFFFF', sidebarBg: '#F8FAFC', fontFamily: 'serif', density: 'normal', showPhoto: false },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 60,
  },
  {
    id: 'suisse',
    label: 'Suisse Minimal',
    description: 'Typographie épurée, grille géométrique',
    category: 'moderne',
    layoutFamily: 'minimal-swiss',
    themeConfig: { accent: '#DC2626', headerBg: '#FFFFFF', headerText: '#111827', sidebarBg: '#FAFAFA', fontFamily: 'sans', density: 'normal', showPhoto: false },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 70,
  },
  {
    id: 'royal',
    label: 'Bandeau Royal',
    description: 'En-tête violet royal, moderne et lisible',
    category: 'moderne',
    layoutFamily: 'banner-top',
    themeConfig: { accent: '#7C3AED', headerBg: '#5B21B6', headerText: '#FFFFFF', sidebarBg: '#F5F3FF', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 80,
  },
  {
    id: 'colonne-droite',
    label: 'Colonne Droite',
    description: 'Expériences à gauche, atouts à droite',
    category: 'classique',
    layoutFamily: 'sidebar-right',
    themeConfig: { accent: '#0F766E', headerBg: '#FFFFFF', headerText: '#0F172A', sidebarBg: '#F0FDFA', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 90,
  },
  {
    id: 'creatif',
    label: 'Créatif Studio',
    description: 'Accent dynamique pour marketing & design',
    category: 'creatif',
    layoutFamily: 'editorial',
    themeConfig: { accent: '#C2410C', headerBg: '#FFF7ED', headerText: '#7C2D12', sidebarBg: '#FFF7ED', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 100,
  },
  {
    id: 'finance',
    label: 'Finance Sobre',
    description: 'Serif structuré, banque, audit et gestion',
    category: 'ats',
    layoutFamily: 'ats-clean',
    themeConfig: { accent: '#1E3A8A', headerBg: '#FFFFFF', headerText: '#0F172A', sidebarBg: '#FFFFFF', fontFamily: 'serif', density: 'compact', showPhoto: false },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 110,
  },
  {
    id: 'tech',
    label: 'Tech Dark-Header',
    description: 'En-tête sombre, idéal dev, cloud & data',
    category: 'tech',
    layoutFamily: 'timeline',
    themeConfig: { accent: '#0284C7', headerBg: '#0B1120', headerText: '#F8FAFC', sidebarBg: '#F8FAFC', fontFamily: 'mono-accent', density: 'compact', showPhoto: false },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 120,
  },
  {
    id: 'academique',
    label: 'Académique',
    description: 'Focus diplômes, recherche et projets',
    category: 'academique',
    layoutFamily: 'editorial',
    themeConfig: { accent: '#4338CA', headerBg: '#FFFFFF', headerText: '#1E1B4B', sidebarBg: '#EEF2FF', fontFamily: 'serif', density: 'normal', showPhoto: false },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 130,
  },
  {
    id: 'compact',
    label: 'Compact 1-Page',
    description: 'Densité maîtrisée pour tout tenir sur 1 page',
    category: 'ats',
    layoutFamily: 'compact-grid',
    themeConfig: { accent: '#334155', headerBg: '#F8FAFC', headerText: '#0F172A', sidebarBg: '#F8FAFC', fontFamily: 'sans', density: 'compact', showPhoto: false },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 140,
  },
  {
    id: 'emeraude',
    label: 'Moderne Émeraude',
    description: 'Colonne vert émeraude, frais et contrasté',
    category: 'creatif',
    layoutFamily: 'sidebar-left',
    themeConfig: { accent: '#047857', headerBg: '#FFFFFF', headerText: '#0F172A', sidebarBg: '#064E3B', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '',
    thumbnailUrl: null,
    sortOrder: 150,
  },
  // Designs 16 to 25 (sql/0036_cv_templates_pro.sql): page layouts, colours and type of the
  // "Bibliothèque de Templates PRO" CV pack, redrawn in CSS on the parametric engine (no picture copied).
  {
    id: 'clinique',
    label: 'Clinique',
    description: 'Sobre à deux colonnes séparées par des filets noirs',
    category: 'classique',
    layoutFamily: 'banner-top',
    themeConfig: { accent: '#262626', headerBg: '#FFFFFF', headerText: '#1F1F1F', sidebarBg: '#FFFFFF', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '.p-banner{margin:0 14mm;padding:12mm 0 6mm;border-bottom:1.4px solid #262626;gap:9mm;}.p-photo{width:34mm;height:34mm;flex-basis:34mm;border:0;background:#E5E5E5;color:#262626;}.p-name{font-size:28pt;font-weight:700;letter-spacing:0;}.p-job{font-size:15pt;font-weight:400;opacity:1;}.p-chips{color:#404040;}.p-summary{padding:6mm 14mm 0;color:#262626;}.p-summary::before{content:"PROFIL";display:block;font-weight:800;font-size:12pt;margin-bottom:2mm;}.p-body{padding:6mm 14mm 12mm;gap:0;}.p-aside-box{background:none;border-radius:0;padding:0 7mm 0 0;border-right:1.4px solid #262626;}.p-body main{padding-left:7mm;}.p-sec-title,.p-side-title-dark{border:0;color:#262626;font-size:12pt;letter-spacing:0;padding:0;}.p-side-sec{border-bottom:1.4px solid #262626;padding-bottom:4mm;margin-bottom:5mm;}.p-side-sec:last-child{border-bottom:0;}.p-side-list{list-style:disc;padding-left:4mm;}.p-item-date{color:#525252;font-weight:400;}.p-item-title{font-size:10.2pt;}',
    thumbnailUrl: null,
    sortOrder: 160,
  },
  {
    id: 'banque',
    label: 'Banque Bordeaux',
    description: 'Colonne bordeaux, parcours présenté en frise',
    category: 'classique',
    layoutFamily: 'sidebar-left',
    themeConfig: { accent: '#9B2C2C', headerBg: '#FFFFFF', headerText: '#111111', sidebarBg: '#3F0B0E', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '.p-grid{grid-template-columns:66mm 1fr;}.p-aside{background:linear-gradient(180deg,#A12A2A,#5C0F12);padding:12mm 8mm;}.p-photo{border-radius:50%;width:46mm;height:46mm;background:rgba(255,255,255,0.2);}.p-side-title-light{border:0;font-size:14pt;text-transform:none;letter-spacing:0;font-weight:700;}.p-side-list{list-style:disc;padding-left:4mm;}.p-contact-row{font-size:9pt;margin-bottom:3mm;}.p-main{padding:14mm 12mm 12mm 10mm;}.p-name{font-size:28pt;color:#9B2C2C;}.p-job{color:#C0504D;font-size:13pt;font-weight:700;}.p-summary{background:none;border:0;padding:0;font-size:9.5pt;color:#111111;}.p-sec-title{border:0;text-transform:none;font-size:16pt;letter-spacing:0;padding:0;margin-bottom:4mm;}.p-item{position:relative;margin:0 0 0 1.5mm;padding:0 0 3.5mm 7mm;border-left:1.2px solid #C0504D;}.p-item::before{content:"";position:absolute;left:-1.7mm;top:0.6mm;width:3.2mm;height:3.2mm;border-radius:50%;background:#B03A3A;}.p-item-title{color:#C0504D;}.p-item-date{color:#111111;}.p-item-sub{color:#111111;font-weight:600;}',
    thumbnailUrl: null,
    sortOrder: 170,
  },
  {
    id: 'fil',
    label: 'Fil Minimal',
    description: 'Rubriques posées sur un fil vertical, sans photo, lisible par les ATS',
    category: 'ats',
    layoutFamily: 'timeline',
    themeConfig: { accent: '#111111', headerBg: '#FFFFFF', headerText: '#111111', sidebarBg: '#FFFFFF', fontFamily: 'sans', density: 'normal', showPhoto: false },
    customCss: '.p-banner{margin:0 13mm;padding:13mm 0 6mm;border-bottom:1.2px solid #111111;text-align:center;}.p-name{font-size:30pt;font-weight:500;letter-spacing:5px;text-transform:uppercase;}.p-job{color:#111111;font-weight:500;letter-spacing:2px;text-transform:uppercase;font-size:10pt;}.p-chips{justify-content:center;opacity:1;font-size:9pt;}.p-wrap{padding:9mm 13mm 12mm;background:linear-gradient(#111111,#111111) 56mm 9mm / 1.2px calc(100% - 9mm) no-repeat;}.p-summary,.p-sec{position:relative;margin:0 0 6mm 49mm;padding:0;border:0;color:#111111;}.p-summary::before,.p-sec-title{position:absolute;left:-49mm;top:0;width:38mm;text-align:right;font-size:10.5pt;font-weight:600;letter-spacing:1.2px;text-transform:uppercase;color:#111111;border:0;padding:0;margin:0;line-height:1.25;}.p-summary::before{content:"Profil";}.p-summary::after,.p-sec::after{content:"";position:absolute;left:-7.8mm;top:0.8mm;width:3.6mm;height:3.6mm;border-radius:50%;background:#111111;}.p-tl-row{display:block;margin-bottom:3.5mm;}.p-tl-line{display:none;}.p-tl-date{color:#111111;font-size:8.6pt;letter-spacing:0.4px;}.p-item-title{text-transform:uppercase;font-weight:800;font-size:9.6pt;}.p-item-sub{color:#111111;text-transform:uppercase;}.missions{list-style:circle;}.p-skills-bar{display:block;margin:0;}.p-pill{display:list-item;list-style:circle;margin-left:4.5mm;background:none;border:0;padding:0;font-size:9.5pt;}',
    thumbnailUrl: null,
    sortOrder: 180,
  },
  {
    id: 'anthracite',
    label: 'Anthracite Doré',
    description: 'Bandeau sombre, photo cerclée d’or, titres en cartouches',
    category: 'creatif',
    layoutFamily: 'banner-top',
    themeConfig: { accent: '#C99A3B', headerBg: '#2B2B2B', headerText: '#FFFFFF', sidebarBg: '#ECEDED', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '.p-banner{border-top:3mm solid #C99A3B;padding:9mm 14mm 9mm 12mm;gap:12mm;}.p-photo{width:40mm;height:40mm;flex-basis:40mm;border:2.2mm solid #C99A3B;}.p-name{font-size:24pt;letter-spacing:5px;text-transform:uppercase;}.p-job{font-size:13pt;letter-spacing:2.5px;font-weight:600;}.p-summary{padding:6mm 14mm 0 82mm;color:#4B4B4B;}.p-body{grid-template-columns:66mm 1fr;padding:0 14mm 0 0;gap:9mm;}.p-aside-box{border-radius:0;padding:7mm 6mm 12mm;margin-top:-14mm;}.p-body main{padding-top:6mm;}.p-sec-title,.p-side-title-dark{background:#E7E8E8;border:0;border-left:2.2mm solid #C99A3B;padding:1.8mm 4mm;color:#222222;font-size:12pt;letter-spacing:0.4px;}.p-side-title-dark{background:#FFFFFF;}.p-item-title{text-transform:uppercase;font-weight:600;}.p-item-sub{text-transform:uppercase;color:#333333;}.missions li::marker{color:#C99A3B;}.missions{color:#6B6B6B;}',
    thumbnailUrl: null,
    sortOrder: 190,
  },
  {
    id: 'cyan',
    label: 'Cyan Contraste',
    description: 'Colonne graphite coiffée d’un bloc cyan, nom en capitales',
    category: 'creatif',
    layoutFamily: 'sidebar-left',
    themeConfig: { accent: '#0AA5E2', headerBg: '#FFFFFF', headerText: '#3A3B3F', sidebarBg: '#3A3B3F', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '.p-grid{grid-template-columns:74mm 1fr;}.p-aside{background:linear-gradient(#0AA5E2 0,#0AA5E2 72mm,#3A3B3F 72mm);padding:10mm 9mm 12mm;}.p-photo{border-radius:50%;width:52mm;height:52mm;margin-bottom:16mm;background:#2B2C30;}.p-side-title-light{color:#0AA5E2;border:0;font-size:12pt;font-weight:800;}.p-main{padding:22mm 12mm 12mm 11mm;}.p-name{font-size:32pt;letter-spacing:4px;text-transform:uppercase;color:#3A3B3F;}.p-job{color:#0AA5E2;font-size:13pt;font-weight:400;letter-spacing:3px;margin-bottom:12mm;}.p-summary{background:none;border:0;padding:0;color:#555555;}.p-sec-title{border:0;font-size:13pt;padding:0;}.p-item-title{text-transform:uppercase;font-weight:600;color:#333333;}.p-item-sub{text-transform:uppercase;color:#333333;}.missions{color:#777777;}.missions li::marker{color:#0AA5E2;}',
    thumbnailUrl: null,
    sortOrder: 200,
  },
  {
    id: 'jaune',
    label: 'Jaune Minimal',
    description: 'Titres condensés soulignés de jaune, sans photo',
    category: 'moderne',
    layoutFamily: 'minimal-swiss',
    themeConfig: { accent: '#F2C200', headerBg: '#FFFFFF', headerText: '#333333', sidebarBg: '#FFFFFF', fontFamily: 'sans', density: 'normal', showPhoto: false },
    customCss: '.p-wrap{position:relative;padding:16mm 15mm 13mm;}.p-wrap::before{content:"";position:absolute;top:0;left:50%;width:2.6mm;height:8mm;background:#F2C200;}.p-top{border-top:0;padding-top:0;grid-template-columns:1fr 66mm;}.p-name,.p-sec-title,.p-side-title-dark{font-family:"Oswald","Bebas Neue","Bahnschrift Condensed","Roboto Condensed","Avenir Next Condensed",sans-serif-condensed,"Arial Narrow",sans-serif;font-stretch:condensed;}.p-name{font-size:34pt;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#333333;}.p-job{display:inline-block;background:#F2C200;color:#222222;padding:0.5mm 4mm 0.5mm 1mm;font-size:12pt;letter-spacing:1px;}.p-summary{color:#555555;}.p-cols{grid-template-columns:58mm 1fr;}.p-cols aside{text-align:right;}.p-sec-title,.p-side-title-dark{border:0;color:#333333;font-size:15pt;letter-spacing:0.5px;padding:0;}.p-sec-title::after,.p-side-title-dark::after{content:"";display:block;width:11mm;height:0.9mm;background:#F2C200;margin-top:2mm;}.p-cols aside .p-side-title-dark::after{margin-left:auto;}.p-item-date{color:#555555;font-weight:400;}.p-item-sub,.missions{color:#6B6B6B;}.p-contact-row{justify-content:flex-end;}',
    thumbnailUrl: null,
    sortOrder: 210,
  },
  {
    id: 'bleu-ciel',
    label: 'Bleu Ciel',
    description: 'Colonne bleu clair, onglets ardoise arrondis',
    category: 'moderne',
    layoutFamily: 'sidebar-left',
    themeConfig: { accent: '#4A5A6E', headerBg: '#FFFFFF', headerText: '#4A5A6E', sidebarBg: '#C9DDF7', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '.p-grid{grid-template-columns:76mm 1fr;}.p-aside{background:linear-gradient(#FFFFFF 0,#FFFFFF 62mm,#C9DDF7 62mm);padding:10mm 0 12mm;text-align:center;}.p-photo{border-radius:50%;width:48mm;height:48mm;margin-bottom:14mm;background:#D9D9D9;color:#4A5A6E;}.p-side-title-dark{background:#4A5A6E;color:#FFFFFF;border:0;border-radius:0 7mm 7mm 0;margin:0 -5mm 3mm 0;padding:2.4mm 6mm;font-size:12pt;letter-spacing:0.5px;}.p-side-list,.p-side-inline,.p-contact-row{padding:0 8mm;color:#4A5A6E;}.p-contact-row{justify-content:flex-start;text-align:left;}.p-main{padding:14mm 12mm 12mm 11mm;}.p-name{font-size:24pt;text-transform:uppercase;color:#4A5A6E;}.p-job{color:#7E9CC6;font-weight:500;}.p-summary{background:none;border:0;padding:0;color:#7E9CC6;}.p-sec-title{position:relative;padding:0 0 1mm;border-bottom:1.4px solid #4A5A6E;font-size:12.5pt;color:#4A5A6E;margin-left:6mm;}.p-sec-title::before{content:"";position:absolute;left:-6.5mm;top:0.8mm;width:3.8mm;height:3.8mm;border-radius:50%;background:#8FB0DD;box-shadow:0 0 0 1mm #DCE8F8;}.p-item{margin-left:6mm;}.p-item-title{text-transform:uppercase;color:#4A5A6E;}.p-item-date{color:#4A5A6E;}.p-item-sub,.missions{color:#7E9CC6;}',
    thumbnailUrl: null,
    sortOrder: 220,
  },
  {
    id: 'azur',
    label: 'Azur',
    description: 'Bandeau dégradé bleu, deux colonnes claires',
    category: 'moderne',
    layoutFamily: 'banner-top',
    themeConfig: { accent: '#16A6E0', headerBg: '#0B6FC2', headerText: '#FFFFFF', sidebarBg: '#FFFFFF', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '.p-banner{background:linear-gradient(90deg,#12A9E9,#0458A6);border-bottom:1.6mm solid #D5D8DC;padding:9mm 14mm 9mm 10mm;gap:14mm;}.p-photo{width:40mm;height:40mm;flex-basis:40mm;border:1mm solid #FFFFFF;box-shadow:0 0 0 1.4mm #12A9E9;}.p-name{font-size:30pt;letter-spacing:2px;text-transform:uppercase;}.p-job{font-size:12pt;font-weight:400;letter-spacing:3px;text-transform:uppercase;}.p-job::after{content:"";display:block;width:14mm;height:0.9mm;background:#FFFFFF;margin-top:2mm;}.p-summary{padding:6mm 14mm 0;color:#555555;}.p-body{grid-template-columns:62mm 1fr;padding:6mm 14mm 12mm;gap:10mm;}.p-aside-box{padding:0;border-radius:0;}.p-sec-title,.p-side-title-dark{position:relative;font-family:"Oswald","Bebas Neue","Bahnschrift Condensed","Roboto Condensed","Avenir Next Condensed",sans-serif-condensed,"Arial Narrow",sans-serif;font-stretch:condensed;font-size:15pt;color:#2F2F2F;border-bottom:1px solid #D9D9D9;padding-bottom:1.5mm;}.p-sec-title::after,.p-side-title-dark::after{content:"";position:absolute;left:0;bottom:-1px;width:8mm;height:0.9mm;background:#16A6E0;}.p-item-title{font-family:"Oswald","Bebas Neue","Bahnschrift Condensed","Roboto Condensed","Avenir Next Condensed",sans-serif-condensed,"Arial Narrow",sans-serif;font-stretch:condensed;font-size:12pt;font-weight:600;color:#555555;text-transform:uppercase;}.p-item-sub{color:#16A6E0;text-transform:uppercase;letter-spacing:1.5px;font-weight:600;}.missions{color:#6B6B6B;}',
    thumbnailUrl: null,
    sortOrder: 230,
  },
  {
    id: 'gris',
    label: 'Gris Élégant',
    description: 'Colonne anthracite, missions présentées sur deux colonnes',
    category: 'classique',
    layoutFamily: 'sidebar-left',
    themeConfig: { accent: '#3D3D3D', headerBg: '#FFFFFF', headerText: '#3D3D3D', sidebarBg: '#3D3D3D', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '.p-grid{grid-template-columns:72mm 1fr;}.p-aside{background:linear-gradient(#FFFFFF 0,#FFFFFF 62mm,#3D3D3D 62mm);padding:10mm 0 12mm 9mm;}.p-photo{border-radius:50%;width:42mm;height:42mm;margin:0 0 18mm 8mm;background:#D4D4D4;color:#3D3D3D;}.p-side-title-light{border-bottom:1.2px solid #8C8C8C;font-size:12pt;font-weight:800;padding-bottom:1.6mm;}.p-side-title-light::before,.p-sec-title::before{content:"";display:inline-block;width:4.6mm;height:4.6mm;border-radius:50%;margin-right:2.5mm;vertical-align:-1mm;background:#FFFFFF;}.p-side-sec,.p-contact-row{padding-right:6mm;}.p-main{padding:14mm 0 12mm 9mm;}.p-name{font-size:30pt;font-weight:700;color:#3D3D3D;letter-spacing:0.3px;}.p-job{font-size:12.5pt;color:#3D3D3D;letter-spacing:1px;margin-bottom:21mm;}.p-summary{background:none;border:0;padding:0 9mm 0 0;color:#7A7A7A;}.p-sec-title{border-bottom:1.2px solid #BDBDBD;color:#3D3D3D;font-size:12.5pt;text-transform:uppercase;}.p-sec-title::before{background:#3D3D3D;}.p-item{display:grid;grid-template-columns:36mm 1fr;column-gap:5mm;padding-right:9mm;}.p-item-head{grid-row:1 / span 3;display:flex;flex-direction:column;justify-content:flex-start;align-items:flex-start;gap:1.5mm;}.p-item-title{font-weight:600;font-size:9.6pt;}.p-item-date{color:#555555;font-weight:400;}.p-item-sub{grid-column:2;font-weight:700;color:#3D3D3D;font-size:10pt;margin:0;}.p-item .missions{grid-column:2;color:#8A8A8A;}',
    thumbnailUrl: null,
    sortOrder: 240,
  },
  {
    id: 'arche',
    label: 'Arche',
    description: 'Colonne en arche tracée au trait, noir et blanc',
    category: 'moderne',
    layoutFamily: 'sidebar-left',
    themeConfig: { accent: '#222222', headerBg: '#FFFFFF', headerText: '#222222', sidebarBg: '#FFFFFF', fontFamily: 'sans', density: 'normal', showPhoto: true },
    customCss: '.p-grid{grid-template-columns:72mm 1fr;}.p-aside{margin:10mm 0 12mm 11mm;border:1px solid #333333;border-bottom:1px solid #333333;border-radius:31mm 31mm 0 0;padding:7mm 6mm 8mm 9mm;background:#FFFFFF;}.p-photo{border-radius:50%;width:44mm;height:44mm;margin:0 auto 9mm;border:1.8mm solid #2B2B2B;background:#E5E5E5;color:#222222;}.p-side-title-dark{border:0;color:#222222;font-size:13pt;font-weight:800;padding:0;}.p-side-list{list-style:disc;padding-left:4mm;}.p-main{padding:16mm 14mm 12mm 9mm;}.p-name{font-size:28pt;letter-spacing:1.5px;text-transform:uppercase;color:#222222;}.p-job{color:#333333;font-weight:400;letter-spacing:2.5px;text-transform:uppercase;font-size:10.5pt;margin-bottom:8mm;}.p-summary{background:none;border:0;border-left:1.2px solid #333333;padding:0 0 0 6mm;margin-left:2mm;color:#333333;}.p-sec-title{border:0;color:#222222;font-size:15pt;padding:0;}.p-item{border-left:1.2px solid #333333;padding:0 0 2mm 6mm;margin:0 0 1mm 2mm;}.p-item-title{text-transform:uppercase;font-weight:800;}.p-item-date{color:#222222;font-weight:800;font-size:8pt;}.p-item-sub{color:#333333;font-weight:600;}',
    thumbnailUrl: null,
    sortOrder: 250,
  },
];

export type CvTemplateDbRow = {
  id: string;
  label: string;
  description: string;
  category: string;
  layout_family: string;
  theme_config: unknown;
  custom_css: string | null;
  thumbnail_url: string | null;
  sort_order: number;
};

export const normalizeCvTemplateRow = (row: CvTemplateDbRow): CvTemplateRecord | null => {
  const id = String(row.id ?? '').trim().toLowerCase();
  if (!CV_TEMPLATE_SLUG_RE.test(id)) return null;
  const label = String(row.label ?? '').trim();
  const description = String(row.description ?? '').trim();
  if (label.length < 2 || description.length < 4) return null;
  if (!VALID_CATEGORIES.has(row.category as CvTemplateCategory)) return null;
  if (!VALID_LAYOUT_FAMILIES.has(row.layout_family as CvLayoutFamily)) return null;
  return {
    id,
    label: label.slice(0, 60),
    description: description.slice(0, 180),
    category: row.category as CvTemplateCategory,
    layoutFamily: row.layout_family as CvLayoutFamily,
    themeConfig: sanitizeThemeConfig(row.theme_config),
    customCss: sanitizeCustomCss(row.custom_css ?? ''),
    thumbnailUrl: safeThumbnailUrl(row.thumbnail_url),
    sortOrder: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : 100,
  };
};

export type CvTemplateQueryable = {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
};

export async function listCvTemplatesOn(
  db: CvTemplateQueryable,
): Promise<{ templates: CvTemplateRecord[]; source: 'db' | 'fallback' }> {
  try {
    const { rows } = await db.query<CvTemplateDbRow>(
      `select id, label, description, category, layout_family, theme_config, custom_css, thumbnail_url, sort_order
         from public.cv_templates
        where is_active = true
        order by sort_order asc, id asc`,
    );
    const valid = rows
      .map(normalizeCvTemplateRow)
      .filter((item): item is CvTemplateRecord => item !== null)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
    if (valid.length > 0) return { templates: valid, source: 'db' };
  } catch (error) {
    console.warn('[cv-templates] fallback to built-in catalog:', error instanceof Error ? error.message : 'unavailable');
  }
  return {
    templates: FALLBACK_CV_TEMPLATES.map((t) => ({ ...t, themeConfig: { ...t.themeConfig } })),
    source: 'fallback',
  };
}
