// The list of abbreviations, filled from the acronyms the document really uses.
// The meaning comes from the text, else from a short list of settled ones, else
// a bracket is left for the student. Rows already there are never changed.
// Pure rules; no I/O.

import { escapeHtml } from './document-render';
import { missingInfo } from './writing-rules';

const KNOWN: Record<string, string> = {
  API: 'Application Programming Interface',
  BTS: 'Brevet de technicien supérieur',
  CSS: 'Cascading Style Sheets',
  DUT: 'Diplôme universitaire de technologie',
  ERP: 'Enterprise Resource Planning (progiciel de gestion intégré)',
  FCFA: 'Franc de la Communauté financière africaine',
  HTML: 'HyperText Markup Language',
  HTTP: 'HyperText Transfer Protocol',
  IUT: 'Institut universitaire de technologie',
  JSON: 'JavaScript Object Notation',
  MVC: 'Modèle-Vue-Contrôleur',
  ORM: 'Object-Relational Mapping',
  PDF: 'Portable Document Format',
  PHP: 'PHP: Hypertext Preprocessor',
  PME: 'Petites et moyennes entreprises',
  SGBD: 'Système de gestion de base de données',
  SQL: 'Structured Query Language',
  TIC: 'Technologies de l’information et de la communication',
  TVA: 'Taxe sur la valeur ajoutée',
  UML: 'Unified Modeling Language',
};

const MAX_ACRONYMS = 40;
const NOT_ACRONYMS = new Set(['OK', 'NB', 'NON', 'OUI', 'ET', 'OU', 'DE', 'LE', 'LA', 'LES', 'DU', 'DES', 'UN', 'UNE', 'EN', 'AU']);
const LINK_WORDS = new Set(['de', 'des', 'du', 'd', 'la', 'le', 'les', 'l', 'et', 'en', 'a', 'au', 'aux', 'pour', 'of', 'the', 'and', 'for']);

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const toText = (html: string) =>
  html
    .replace(/<aside\b[\s\S]*?<\/aside>/gi, ' ')
    .replace(/<\/(p|h[1-6]|li|td|th|tr|figcaption|blockquote)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;|&rsquo;/g, '’')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    // Gaps left for the student are not text of the document.
    .replace(/\[[^\]\n]{0,200}\]/g, ' ');

/** Acronyms written in the HTML, in alphabetical order. `people`: names, sometimes in capitals. */
export const findAcronyms = (html: string, people: string[] = []): string[] => {
  // Titles and names in capitals are not acronyms.
  const text = toText(html).replace(/(?<![\p{L}\p{N}])\p{Lu}{2,}(?:[ '’]\p{Lu}{2,}){2,}(?![\p{L}\p{N}])/gu, ' ');
  const names = new Set(people.join(' ').split(/[^\p{L}\p{N}]+/u));
  const found = new Set<string>();
  for (const [word] of text.matchAll(/(?<![\p{L}\p{N}])[A-Z][A-Z0-9]{1,5}(?![\p{L}\p{N}])/gu)) {
    if ((word.match(/[A-Z]/g) ?? []).length < 2) continue;
    if (/^[IVX]+$/.test(word) || NOT_ACRONYMS.has(word) || names.has(word)) continue;
    found.add(word);
  }
  return [...found].sort();
};

const spells = (words: string[], acronym: string) => {
  const initials = (list: string[]) => list.map((w) => fold(w)[0]?.toUpperCase() ?? '').join('');
  return initials(words) === acronym || initials(words.filter((w) => !LINK_WORDS.has(fold(w).toLowerCase()))) === acronym;
};
const wordsOf = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** The meaning written next to the acronym, only when its initials spell it. */
const meaningInText = (text: string, acronym: string): string | null => {
  // « MVC (Modèle-Vue-Contrôleur) »
  for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${acronym} ?\\(([^()\\n]{3,120})\\)`, 'gu'))) {
    if (spells(wordsOf(m[1]), acronym)) return m[1].trim();
  }
  // « système de gestion de base de données (SGBD) »
  for (const m of text.matchAll(new RegExp(`([^()\\n.;:!?]{3,160}) \\(${acronym}\\)`, 'gu'))) {
    const starts = Array.from(m[1].matchAll(/[\p{L}\p{N}]+/gu), (w) => w.index ?? 0).reverse();
    for (const start of starts.slice(0, 14)) {
      const phrase = m[1].slice(start).trim();
      const words = wordsOf(phrase);
      if (!LINK_WORDS.has(fold(words[0] ?? '').toLowerCase()) && spells(words, acronym)) return phrase;
    }
  }
  return null;
};

const cellsOf = (row: string) => Array.from(row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi), (m) => m[1].replace(/<[^>]+>/g, '').trim());
const isGap = (cell: string) => !cell || /^\[[^\]]*\]$/.test(cell);

/**
 * The section « Liste des abréviations » completed with the acronyms of `written`
 * (what was just written); meanings are looked up in `whole` too. Null: nothing to change.
 */
export const fillAcronyms = (current: string, written: string, whole: string, people: string[] = []): string | null => {
  const blank = !current.replace(/<[^>]+>|&nbsp;/g, '').trim();
  const table = /<tbody\b[^>]*>([\s\S]*?)<\/tbody>/i.exec(current);
  // Written another way by the student: left alone.
  if (!blank && !table) return null;

  const rows = Array.from((table?.[1] ?? '').matchAll(/<tr\b[\s\S]*?<\/tr>/gi), (m) => m[0]);
  const kept = rows.filter((row) => !cellsOf(row).every(isGap));
  const listed = new Set(kept.map((row) => cellsOf(row)[0]));
  const missing = findAcronyms(written, people).filter((a) => !listed.has(a)).slice(0, MAX_ACRONYMS);
  if (missing.length === 0) return null;

  const text = toText(whole);
  const added = missing.map((a) => {
    const meaning = meaningInText(text, a) ?? KNOWN[a] ?? missingInfo(`signification de ${a}`);
    return `<tr><td>${a}</td><td>${escapeHtml(meaning.charAt(0).toUpperCase() + meaning.slice(1))}</td></tr>`;
  });
  const body = [...kept, ...added].sort((x, y) => (cellsOf(x)[0] ?? '').localeCompare(cellsOf(y)[0] ?? '', 'fr')).join('');
  return table
    ? current.slice(0, table.index) + table[0].replace(table[1], () => body) + current.slice(table.index + table[0].length)
    : `<table><thead><tr><th>Sigle</th><th>Signification</th></tr></thead><tbody>${body}</tbody></table>`;
};
