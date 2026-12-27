// Search for real works with Crossref (module 46.9). Only the words searched leave, with
// a generic agent name: never the student's name, address or document. Crossref silent or
// down is said as it is, and the student types the work by hand.

import type { FoundWork } from './references';

const API = 'https://api.crossref.org/works';
const HEADERS = { Accept: 'application/json', 'User-Agent': 'academic-reference-search/1.0' };
const FIELDS = 'DOI,title,author,issued,container-title,publisher,abstract,type';
const TIMEOUT_MS = 10_000;
export const SEARCH_RESULTS = 8;
// What cannot be cited as a work: a funding grant, or the record of a whole journal.
const NOT_WORKS = new Set(['grant', 'journal', 'journal-issue', 'journal-volume', 'component', 'peer-review', 'database']);

export const DOI = /^10\.\d{4,9}\/\S{1,200}$/;
/** « https://doi.org/10.1/x » or « doi:10.1/x » → « 10.1/x ». null when it is not a DOI. */
export const cleanDoi = (text: string): string | null => {
  const doi = text.trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi\s*:\s*)/i, '');
  return DOI.test(doi) ? doi : null;
};

export class CrossrefError extends Error {
  constructor() {
    super('La recherche d’ouvrages ne répond pas. Réessaie, ou saisis l’ouvrage à la main.');
    this.name = 'CrossrefError';
  }
}

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&nbsp;': ' ', '&amp;': '&' };
const textOf = (value: unknown, max: number): string =>
  String((Array.isArray(value) ? value[0] : value) ?? '')
    .replace(/<jats:title>[^<]*<\/jats:title>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(lt|gt|quot|apos|nbsp|amp);/g, (e) => ENTITIES[e])
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
// « PERCHAT » → « Perchat ».
const nameOf = (name: string) => (name.length > 2 && name === name.toUpperCase() ? name.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()) : name);

/** One record as a work; null when it has no title or is not a work. */
export const workFrom = (item: any): FoundWork | null => {
  const doi = cleanDoi(String(item?.DOI ?? ''));
  const title = textOf(item?.title, 500);
  if (!doi || !title || NOT_WORKS.has(item?.type)) return null;
  const authors = (Array.isArray(item.author) ? item.author : [])
    .map((a: any) => (a?.family ? [nameOf(textOf(a.family, 80)), nameOf(textOf(a.given, 80))].filter(Boolean).join(', ') : textOf(a?.name, 160)))
    .filter(Boolean)
    .slice(0, 20);
  const year = Number(item.issued?.['date-parts']?.[0]?.[0]);
  return {
    title,
    authors,
    year: Number.isInteger(year) && year > 1000 ? String(year) : null,
    container: textOf(item['container-title'], 300) || null,
    publisher: textOf(item.publisher, 200) || null,
    doi,
    url: null,
    abstract: textOf(item.abstract, 4000) || null,
  };
};

const ask = async (url: string, fetcher: typeof fetch): Promise<any | null> => {
  let response: Response;
  try {
    response = await fetcher(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new CrossrefError();
  }
  if (response.status === 404) return null;
  if (!response.ok) throw new CrossrefError();
  const body = await response.json().catch(() => null);
  if (!body?.message) throw new CrossrefError();
  return body.message;
};

export const searchWorks = async (words: string, fetcher: typeof fetch = fetch): Promise<FoundWork[]> => {
  const query = new URLSearchParams({ 'query.bibliographic': words.trim().slice(0, 200), rows: String(SEARCH_RESULTS * 2), select: FIELDS });
  const message = await ask(`${API}?${query}`, fetcher);
  return (Array.isArray(message?.items) ? message.items : [])
    .map(workFrom)
    .filter((w: FoundWork | null): w is FoundWork => w !== null)
    .slice(0, SEARCH_RESULTS);
};

/** The record of one work, asked again when the student adds it: the app cannot make one up. */
export const workByDoi = async (doi: string, fetcher: typeof fetch = fetch): Promise<FoundWork | null> => {
  const message = await ask(`${API}/${encodeURIComponent(doi)}`, fetcher);
  return message ? workFrom(message) : null;
};
