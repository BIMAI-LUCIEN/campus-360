// Citations and bibliography of a report or a thesis (module 46). The text keeps which
// work is cited and at which page, never how: « (Nkolo, 2020, p. 3) » or « [1, p. 3] » is
// written when the document is shown or exported, so the style can change without
// touching a word. Only cited works enter the bibliography. Pure code.
// Same file on the server and in the app (twin-files.test.mjs).

import { escapeHtml } from './document-render';

export type CitationStyle = 'apa' | 'ieee';
export type Reference = {
  id: string;
  /** « Nom, Prénom »; without a comma, an organisation. */
  authors: string[];
  year: string | null;
  title: string;
  container: string | null;
  publisher: string | null;
  doi: string | null;
  url: string | null;
  /** Checked by the student: what is still empty does not exist. */
  verified: boolean;
};
export type CitedWork = { id: string; page: number | null };
type Section = { title: string; content_html: string };

const CITE = /<cite\b[^>]*\bclass="([^"]*\bdoc-cite\b[^"]*)"[^>]*>([\s\S]*?)<\/cite>/gi;
const AUTO_BIBLIOGRAPHY = /<div\b[^>]*\bdoc-bibliography\b[^>]*>[\s\S]*?<\/div>/gi;
const NOTHING_CITED = '[À COMPLÉTER : ouvrages que tu as réellement consultés, à citer dans le texte]';
export const UNKNOWN_WORK = '[À COMPLÉTER : source à préciser]';

/** A citation as stored in a section. `label` is only what an older app shows. */
export const citeTag = (works: CitedWork[], label: string): string =>
  `<cite class="doc-cite ${works.map((w) => `ref-${w.id.toLowerCase()}${w.page ? ` page-${w.page}` : ''}`).join(' ')}" contenteditable="false">${label}</cite>`;

const worksOf = (classes: string): CitedWork[] => {
  const works: CitedWork[] = [];
  for (const m of classes.matchAll(/(?:^|\s)(?:ref-([0-9a-f-]{36})|page-(\d{1,5}))(?=\s|$)/gi)) {
    if (m[1]) works.push({ id: m[1].toLowerCase(), page: null });
    else if (works.length > 0) works[works.length - 1].page = Number(m[2]);
  }
  return works;
};

const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
export const isBibliography = (title: string): boolean => /\b(bibliographie|webographie|references)\b/.test(plain(title));
/** A bibliography typed by the student: never replaced without their agreement. */
export const isOwnBibliography = (html: string): boolean =>
  !/\bdoc-bibliography\b/.test(html) && html.replace(/<[^>]+>|&nbsp;/g, '').trim() !== '';

/** Ids of the works cited, in the order of the text. */
export const citedIds = (sections: Section[]): string[] => {
  const ids = new Set<string>();
  for (const s of sections) if (!isBibliography(s.title)) for (const m of (s.content_html || '').matchAll(CITE)) worksOf(m[1]).forEach((w) => ids.add(w.id));
  return Array.from(ids);
};

/** What the student still has to find. Nothing once the work is marked as checked. */
export const missingFields = (ref: Reference): string[] =>
  ref.verified
    ? []
    : [
        ref.authors.length === 0 ? 'auteur' : '',
        ref.year ? '' : 'année',
        ref.container || ref.publisher || ref.url ? '' : 'éditeur ou revue',
      ].filter(Boolean);

const gap = (what: string) => `[À COMPLÉTER : ${what}]`;
const familyOf = (author: string) => author.split(',')[0].trim();
const initialsOf = (author: string) =>
  (author.split(',')[1] ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((name) => name.split('-').filter(Boolean).map((part) => `${part[0].toUpperCase()}.`).join('-'))
    .join(' ');
const shortTitle = (title: string) => (title.length > 60 ? `${title.slice(0, 57).trimEnd()}…` : title);
const yearOf = (ref: Reference) => ref.year || (ref.verified ? 's. d.' : gap('année'));
const inlineAuthor = (ref: Reference) => {
  const names = ref.authors.map(familyOf);
  if (names.length === 0) return ref.verified ? `« ${shortTitle(ref.title)} »` : gap('auteur');
  if (names.length <= 2) return names.join(' & ');
  return `${names[0]} et al.`;
};
const linkOf = (ref: Reference) => (ref.doi ? `https://doi.org/${ref.doi}` : ref.url ?? '');
const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);

const apaEntry = (ref: Reference, year: string): string => {
  const names = ref.authors.map((a) => [familyOf(a), initialsOf(a)].filter(Boolean).join(', '));
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')}, & ${names[names.length - 1]}` : names[0] ?? (ref.verified ? '' : gap('auteur'));
  const title = ref.container ? escapeHtml(ref.title) : `<em>${escapeHtml(ref.title)}</em>`;
  const place = ref.container ? `<em>${escapeHtml(ref.container)}</em>` : '';
  const publisher = [ref.publisher ?? '', !ref.verified && !ref.container && !ref.publisher && !ref.url ? gap('éditeur ou revue') : ''].filter(Boolean).map(escapeHtml)[0] ?? '';
  return [
    ...(who ? [`${escapeHtml(who)} (${escapeHtml(year)}).`, sentence(title)] : [`${sentence(title)} (${escapeHtml(year)}).`]),
    place && sentence(place),
    publisher && sentence(publisher),
    escapeHtml(linkOf(ref)),
  ].filter(Boolean).join(' ');
};

const ieeeEntry = (ref: Reference, number: number): string => {
  const names = ref.authors.map((a) => [initialsOf(a), familyOf(a)].filter(Boolean).join(' '));
  const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0] ?? (ref.verified ? '' : gap('auteur'));
  const parts = [
    escapeHtml(who),
    ref.container ? `« ${escapeHtml(ref.title)} »` : `<em>${escapeHtml(ref.title)}</em>`,
    ref.container ? `<em>${escapeHtml(ref.container)}</em>` : '',
    escapeHtml(ref.publisher ?? (!ref.verified && !ref.container && !ref.url ? gap('éditeur ou revue') : '')),
    escapeHtml(yearOf(ref)),
    ref.doi ? `doi : ${escapeHtml(ref.doi)}` : ref.url ? `disponible sur : ${escapeHtml(ref.url)}` : '',
  ];
  return `[${number}] ${sentence(parts.filter(Boolean).join(', '))}`;
};

const buildLibrary = (sections: Section[], references: Reference[], style: CitationStyle) => {
  const byId = new Map(references.map((r) => [r.id.toLowerCase(), r]));
  const cited = citedIds(sections).map((id) => byId.get(id)).filter((r): r is Reference => Boolean(r));
  const numbers = new Map(cited.map((r, i) => [r.id.toLowerCase(), i + 1]));
  // Two works of one author in the same year: 2020a, 2020b.
  const byTitle = [...cited].sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  const years = new Map<string, string>();
  for (const ref of byTitle) {
    const twins = ref.year ? byTitle.filter((r) => r.year === ref.year && inlineAuthor(r) === inlineAuthor(ref)) : [];
    years.set(ref.id.toLowerCase(), yearOf(ref) + (twins.length > 1 ? String.fromCharCode(97 + twins.indexOf(ref)) : ''));
  }
  const textOf = (works: CitedWork[]): string => {
    if (works.length === 0) return UNKNOWN_WORK;
    const one = (work: CitedWork): string => {
      const ref = byId.get(work.id);
      if (!ref) return UNKNOWN_WORK;
      const page = work.page ? `, p. ${work.page}` : '';
      return style === 'ieee' ? `[${numbers.get(work.id)}${page}]` : `${inlineAuthor(ref)}, ${years.get(work.id)}${page}`;
    };
    const items = Array.from(new Set(works.map(one)));
    return style === 'ieee' || items.every((i) => i === UNKNOWN_WORK) ? items.join(', ') : `(${items.join(' ; ')})`;
  };
  const sortKey = (r: Reference) => plain(`${r.authors.map(familyOf).join(' ') || r.title} ${r.year ?? ''} ${r.title}`);
  const entries =
    style === 'ieee'
      ? cited.map((r, i) => ieeeEntry(r, i + 1))
      : [...cited].sort((a, b) => sortKey(a).localeCompare(sortKey(b), 'fr')).map((r) => apaEntry(r, years.get(r.id.toLowerCase())!));
  return { textOf, bibliography: entries.map((e) => `<p class="doc-reference">${e}</p>`).join('') };
};

/** The bibliography alone, for the preview. */
export const bibliographyHtml = (sections: Section[], references: Reference[], style: CitationStyle): string =>
  buildLibrary(sections, references, style).bibliography;

/**
 * The sections with their citations and their bibliography in the asked style. For an
 * export (`forExport`) they become ordinary text, and a bibliography is added when the
 * document has none; in the editor the marks stay. Unmarked text is returned as it is.
 */
export const applyCitations = <T extends Section>(
  sections: T[],
  references: Reference[],
  style: CitationStyle | null | undefined,
  forExport = false,
): T[] => {
  const marked = sections.some((s) => /\bdoc-(cite|bibliography)\b/.test(s.content_html || ''));
  if (!marked) return sections;
  const library = buildLibrary(sections, references, style ?? 'apa');
  const wrap = (html: string) => (forExport ? html : `<div class="doc-bibliography" contenteditable="false">${html}</div>`);
  const out = sections.map((s) => {
    const html = s.content_html || '';
    if (isBibliography(s.title) && !isOwnBibliography(html)) {
      const kept = html.replace(AUTO_BIBLIOGRAPHY, '');
      const typed = kept.replace(/<[^>]+>|&nbsp;/g, '').trim() ? kept : '';
      const list = library.bibliography || (html === kept ? '' : `<p>${NOTHING_CITED}</p>`);
      return { ...s, content_html: (list ? wrap(list) : '') + typed };
    }
    const next = html.replace(CITE, (tag, classes: string) => {
      const works = worksOf(classes);
      const text = escapeHtml(library.textOf(works));
      return forExport ? text : citeTag(works, text);
    });
    return next === html ? s : { ...s, content_html: next };
  });
  if (!forExport || !library.bibliography || sections.some((s) => isBibliography(s.title))) return out;
  const annexes = out.findIndex((s) => /^annexes?\b/.test(plain(s.title)));
  const added = { ...out[0], id: 'auto-bibliography', title: 'Bibliographie', content_html: library.bibliography } as T;
  return annexes < 0 ? [...out, added] : [...out.slice(0, annexes), added, ...out.slice(annexes)];
};

/** The AI rewrote a passage and gave back « (Nkolo, 2020) » as plain text: the citation is put back. */
export const relinkCitations = (html: string, before: string): string => {
  let out = html;
  for (const [tag, , label] of before.matchAll(CITE)) {
    if (label.length < 5 || out.includes(tag)) continue;
    const at = out.indexOf(label);
    if (at >= 0) out = out.slice(0, at) + tag + out.slice(at + label.length);
  }
  return out;
};
