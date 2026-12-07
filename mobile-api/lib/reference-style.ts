import { DEFAULT_COVER_TEXT_STYLE, presetStyle, resolveStyle, type CoverBlock, type CoverTextStyle, type DocumentStyle } from './document-style';

// Layout of the reference internship report (IUT de Douala, 2026), given to
// every new report or thesis created without a school template. Same values as
// templates/iut-douala-rapport-de-stage.json, except that the school lines of
// the cover come from the student's profile ({university}, {school},
// {faculty}) so the layout fits any Cameroonian school:
// - cover: bilingual national header with the school logo in the middle,
//   department and company logos, type of document, title in a blue band,
//   period and degree, author and matriculation number, the two supervisors
//   side by side, academic year in a blue band;
// - every page: theme title in a blue band at the top, « Rédigé et présenté
//   par » on the left and the framed page number on the right at the bottom;
// - Times 12 at 1.5, centred uppercase titles, CHAPITRE / SECTION numbering,
//   ❖ bullets, grey table headers, captions numbered across the document.
// Built on the « classique » preset so existing documents keep their look.

const BLUE = '#4472C4';
const st = (style: Partial<CoverTextStyle>): CoverTextStyle => ({ ...DEFAULT_COVER_TEXT_STYLE, align: 'center', size: 11, ...style });

const referenceCover = (kind: 'stage' | 'memoire'): CoverBlock[] => [
  {
    id: 'header',
    type: 'bilingual-header',
    center: 'school',
    left: ['RÉPUBLIQUE DU CAMEROUN', 'PAIX - TRAVAIL - PATRIE', '-------------', 'MINISTÈRE DE L’ENSEIGNEMENT SUPÉRIEUR', '{university}', '{school}', '{faculty}'],
    right: ['REPUBLIC OF CAMEROON', 'Peace - Work - Fatherland', '-------------', 'MINISTRY OF HIGHER EDUCATION', '{university}', '{school}', '{faculty}'],
    style: st({ size: 8.5 }),
  },
  { id: 'logos', type: 'logos', left: 'department', center: null, right: 'company', height: 55, centerText: '', rule: false, style: st({}) },
  { id: 'space-logos', type: 'spacer', height: 10, grow: false, style: st({}) },
  { id: 'type-rapport', type: 'heading', text: kind === 'memoire' ? 'MÉMOIRE DE FIN D’ÉTUDES' : 'RAPPORT DE STAGE ACADÉMIQUE', style: st({ bold: true }) },
  { id: 'title', type: 'title-banner', prefix: 'THÈME :', variant: 'band', fill: BLUE, style: st({ size: 12, uppercase: true, color: '#FFFFFF' }) },
  {
    id: 'period',
    type: 'text',
    template: kind === 'memoire'
      ? 'Mémoire présenté en vue de l’obtention du {degree}[ en {specialty}].'
      : 'Stage effectué {period} en vue de l’obtention du {degree}[ en {specialty}].',
    style: st({ align: 'left' }),
  },
  { id: 'author', type: 'author', label: 'Rédigé et présenté par :', matriculeLabel: 'Matricule :', style: st({}) },
  { id: 'space-tutors', type: 'spacer', height: 6, grow: false, style: st({}) },
  {
    id: 'tutors',
    type: 'supervisors',
    layout: 'columns',
    label: 'Sous l’encadrement de :',
    academicLabel: 'Encadreur académique :',
    corporateLabel: 'Encadreur professionnel :',
    authorLabel: '',
    matriculeLabel: '',
    specialtyLabel: '',
    style: st({ align: 'left' }),
  },
  { id: 'space-1', type: 'spacer', height: 4, grow: true, style: st({}) },
  { id: 'year', type: 'year-banner', template: 'ANNÉE ACADÉMIQUE : {year}', variant: 'band', fill: BLUE, style: st({ size: 10, color: '#000000' }) },
];

export const referenceReportStyle = (kind: 'stage' | 'memoire' = 'stage'): DocumentStyle => {
  const base = presetStyle('classique');
  return resolveStyle({
    ...base,
    typography: { ...base.typography, paragraphIndent: false, paragraphSpacing: 'airy' },
    headings: {
      ...base.headings,
      numbering: 'chapter-section-roman',
      uppercaseChapters: true,
      titleAlign: 'center',
      uppercaseSections: true,
      titleSize: 'normal',
    },
    page: { ...base.page, margins: 'wide', accentColor: '#41719C', bandColor: '#5B9BD5' },
    headerFooter: {
      ...base.headerFooter,
      headerLeft: 'none',
      headerRight: 'none',
      headerStyle: 'band',
      headerTextColor: '#FFFFFF',
      headerRule: false,
      footerLeft: 'author',
      footerCenter: 'none',
      footerRight: 'page',
      footerRule: true,
      authorLabel: 'Rédigé et présenté par :',
      pageNumberFrame: 'box',
    },
    cover: { ...base.cover, template: 'classic', blocks: referenceCover(kind) },
    tables: { ...base.tables, style: 'grid', headerColor: '#D9D9D9' },
    captions: { ...base.captions, scope: 'document', boldLabel: false },
    lists: { bullet: 'diamond' },
  });
};
