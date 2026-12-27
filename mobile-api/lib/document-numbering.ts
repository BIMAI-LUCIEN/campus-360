import { chapterLabel, chapterNumberOf, classifySection, escapeHtml, normalizeHeadings, toRoman, type SectionKind } from './document-render';
import type { DocumentStyle } from './document-style';

// Numbers headings and captions as text for the exports (PDF and Word) and lists
// them for the table of contents and the lists of figures and tables. Optionally
// adds an invisible marker to each entry so the PDF renderer can find its page.

export type NumberedSection = {
  id: string;
  title: string;
  kind: SectionKind;
  preliminary: boolean;
  chapter: number | null;
  chapterLabel: string | null;
  html: string;
  // Marker of the section title (its table of contents entry); empty for the cover.
  sectionMarker: string;
};

// `chapter`: the title of a chapter section, set apart in the table of contents.
export type TocEntry = { marker: string; level: 0 | 1 | 2; label: string; text: string; chapter?: boolean };
export type CaptionEntry = { marker: string; kind: 'figure' | 'table'; label: string; text: string };

export type NumberedDocument = {
  sections: NumberedSection[];
  toc: TocEntry[];
  figures: CaptionEntry[];
  tables: CaptionEntry[];
};

const stripTags = (html: string) =>
  html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// Older captions carry their own number ("Figure 1 : Organigramme").
// A number or a colon is required: « Tableau des missions » is a title, not a label.
export const LEGACY_LABEL = /^(figure|fig\.?|tableau|tab\.?)\s*(?:n°\s*)?(?:\d{1,2}(?:[.\-]\d{1,2})*(?:\s*[:.\-–]\s*|\s+|$)|[IVX]+(?:[.\-]\d{1,2})*\s*[:.\-–]\s*|:\s*)/i;
export const captionText = (html: string) => stripTags(html).replace(LEGACY_LABEL, '').trim();

// ── Structure found automatically in the student's text ─────────────────────
// Tables and images get a caption even when nobody added one (so they appear in
// the lists of tables and figures), AI suggestion cards never reach the printed
// document, and bracketed gaps are listed for the student to complete.

const SUGGESTION_BLOCK = /<aside\b[^>]*class="[^"]*\bdoc-ai-suggestion\b[^"]*"[^>]*>[\s\S]*?<\/aside>/gi;
export const stripAiSuggestions = (html: string) => html.replace(SUGGESTION_BLOCK, '');

export type AiSuggestion = { kind: 'figure' | 'table'; text: string };
export const findAiSuggestions = (html: string): AiSuggestion[] =>
  Array.from(html.matchAll(SUGGESTION_BLOCK), (m) => ({
    kind: /doc-suggest-table/.test(m[0]) ? 'table' as const : 'figure' as const,
    text: stripTags(m[0]),
  }));

const TABLE_LABEL = /^(tableau|tab\.?)\s*[\dIVXivx.]*\s*[:.\-–]/i;
const FIGURE_LABEL = /^(figure|fig\.?|image|illustration|photo|schéma|graphique)\s*[\dIVXivx.]*\s*[:.\-–]/i;
const CAPTION_ABOVE = /<p[^>]*class="[^"]*doc-table-caption[^"]*"[^>]*>(?:(?!<\/p>)[\s\S])*<\/p>\s*$/i;

// Text of the last heading before `index`, else the fallback (the section title).
const headingBefore = (html: string, index: number, fallback: string) => {
  const headings = Array.from(html.slice(0, index).matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi));
  const last = headings.length ? stripTags(headings[headings.length - 1][1]) : '';
  return last || fallback;
};

const altOf = (imgTag: string) => {
  const alt = /\balt\s*=\s*"([^"]*)"/i.exec(imgTag)?.[1]?.trim() ?? '';
  // File names are not captions.
  return alt && !/\.(png|jpe?g|webp|gif|heic)$/i.test(alt) && !/^(image|img|photo)\s*\d*$/i.test(alt) ? alt : '';
};

const BLOCK = /<table\b[\s\S]*?<\/table>|<p(?:\s[^>]*)?>(?:(?!<\/p>)[\s\S])*<\/p>/gi;

// Puts every table caption above its table. Tables and captions that touch form a run:
// one that starts with a table and ends with a caption has its captions below.
const captionsAbove = (html: string): string => {
  type Block = { at: number; end: number; html: string; kind: 'table' | 'caption' | 'label' };
  const runs: Block[][] = [];
  for (const m of html.matchAll(BLOCK)) {
    const text = m[0];
    const kind = /^<table/i.test(text)
      ? 'table'
      : /^<p[^>]*class="[^"]*doc-table-caption/i.test(text) ? 'caption' : TABLE_LABEL.test(stripTags(text)) ? 'label' : null;
    if (!kind) continue;
    const block: Block = { at: m.index, end: m.index + text.length, html: text, kind };
    const run = runs[runs.length - 1];
    const last = run?.[run.length - 1];
    const touches = last && !html.slice(last.end, block.at).trim() && (last.kind === 'table') !== (kind === 'table');
    if (touches) run.push(block);
    else runs.push([block]);
  }
  const asCaption = (b: Block) => (b.kind === 'label' ? `<p class="doc-table-caption">${escapeHtml(captionText(b.html))}</p>` : b.html);
  let out = '';
  let from = 0;
  for (const run of runs) {
    const below = run[0].kind === 'table' && run[run.length - 1].kind !== 'table';
    run.forEach((block, i) => {
      out += html.slice(from, block.at);
      from = block.end;
      if (block.kind === 'table') out += below ? `${asCaption(run[i + 1])}${block.html}` : block.html;
      else if (!below) out += run[i + 1] ? asCaption(block) : block.html;
    });
  }
  return out + html.slice(from);
};

export const autoCaptionHtml = (input: string, fallback: string): string => {
  let html = input;
  // 1. <caption> inside the table → caption paragraph above it.
  html = html.replace(/<table(\s[^>]*)?>(\s*)<caption(?:\s[^>]*)?>([\s\S]*?)<\/caption>/gi, (_m, attrs = '', ws: string, cap: string) => {
    const text = captionText(cap);
    return `${text ? `<p class="doc-table-caption">${escapeHtml(text)}</p>` : ''}<table${attrs}>${ws}`;
  });
  // 2. Captions written below their table, or as a plain paragraph « Tableau 3 : Titre ».
  html = captionsAbove(html);
  // 3. Tables still without a caption: titled after the nearest heading.
  html = html.replace(/<table\b/gi, (m, offset: number, whole: string) => {
    if (CAPTION_ABOVE.test(whole.slice(Math.max(0, offset - 600), offset))) return m;
    return `<p class="doc-table-caption">${escapeHtml(headingBefore(whole, offset, fallback))}</p>${m}`;
  });

  // 4. Figures: every image sits in a <figure> with a <figcaption>.
  const parts = html.split(/(<figure\b[\s\S]*?<\/figure>)/gi);
  let offset = 0;
  html = parts
    .map((part) => {
      const start = offset;
      offset += part.length;
      if (/^<figure\b/i.test(part)) {
        if (/<figcaption\b/i.test(part)) return part;
        const img = /<img\b[^>]*>/i.exec(part)?.[0] ?? '';
        const text = altOf(img) || headingBefore(html, start, fallback);
        return part.replace(/<\/figure>$/i, `<figcaption>${escapeHtml(text)}</figcaption></figure>`);
      }
      const wrap = (img: string, at: number) =>
        `<figure class="academic-figure">${img}<figcaption>${escapeHtml(altOf(img) || headingBefore(html, start + at, fallback))}</figcaption></figure>`;
      return part
        .replace(/<p(?:\s[^>]*)?>\s*(<img\b[^>]*>)\s*<\/p>/gi, (_m, img: string, at: number) => wrap(img, at))
        .replace(/(<figure\b[\s\S]*?<\/figure>)|(<img\b[^>]*>)/gi, (m, fig: string | undefined, img: string | undefined, at: number) => (fig ? m : wrap(img as string, at)));
    })
    .join('');
  // 5. "Figure 2 : Titre" written as a paragraph right after an image: it becomes the caption.
  html = html.replace(/<figcaption>([^<]*)<\/figcaption><\/figure>(\s*)<p(?:\s[^>]*)?>((?:(?!<\/p>)[\s\S])*?)<\/p>/gi, (m, _auto: string, ws: string, inner: string) =>
    FIGURE_LABEL.test(stripTags(inner)) ? `<figcaption>${escapeHtml(captionText(inner))}</figcaption></figure>${ws}` : m,
  );
  return html;
};

// Gaps left for the student: [À COMPLÉTER : date d'arrivée], [nombre d'employés],
// and facts the AI was not sure of: (à vérifier).
// Citation numbers ([1], [2-4]), [sic] and [...] are not gaps. A source tag left by
// an older version ([Source 2, p.3]) is one: nobody can tell which source it was.
// `raw` is the visible text of the marker; `occurrence` counts identical ones (0 = first).
export type TodoMarker = { raw: string; label: string; kind: 'gap' | 'check'; occurrence: number };
type Span = { start: number; end: number };
type FoundMarker = TodoMarker & { chars: Span[] };

export const TODO = /\[([^[\]\n]{2,1000})\]|\(([^()\n]*(?:à|À|a|A)\s+v[ée]rifier[^()\n]*)\)/gi;
export const CHECK_START = /^\s*(?:à|a)\s+v[ée]rifier/i;
export const NOT_GAPS = [
  /^\s*\d+(\s*[,;\-–]\s*\d+)*\s*(,\s*p\.\s*\d+\s*)?$/,
  /^\s*(\.{2,}|…)\s*$/,
  /^\s*(réf\.?|ref\.?|sic)(?![a-zà-ÿ])/i,
];
const isGap = (inner: string) => !NOT_GAPS.some((pattern) => pattern.test(inner));
export const todoLabel = (raw: string) =>
  /^\s*sources?\s*\d/i.test(raw) ? `source à préciser (${raw.trim()})` : raw.replace(/^\s*[àa]\s*compl[ée]ter\s*[:\-–]?\s*/i, '').trim() || 'information à compléter';

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—', eacute: 'é', agrave: 'à', Agrave: 'À', Eacute: 'É' };
const decodeEntity = (entity: string): string => {
  const name = entity.slice(1, -1);
  if (name[0] !== '#') return ENTITIES[name] ?? entity;
  const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
  return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : entity;
};
const INLINE_TAG = /^<\/?(a|abbr|b|code|em|font|i|mark|s|small|span|strike|strong|sub|sup|u)\b/i;

// The text the student sees, each character with its place in the HTML. Inline
// tags add nothing, <br> is a space, any other tag ends the line. A citation and the
// automatic bibliography are written from the works: their gaps are filled there.
const visibleText = (html: string): { text: string; spans: Span[] } => {
  let text = '';
  const spans: Span[] = [];
  const push = (value: string, start: number, end: number) => {
    for (let i = 0; i < value.length; i += 1) {
      text += /\s/.test(value[i]) && value[i] !== '\n' ? ' ' : value[i];
      spans.push({ start, end });
    }
  };
  const token = /<aside\b[^>]*\bdoc-ai-suggestion\b[^>]*>[\s\S]*?<\/aside>|<cite\b[^>]*\bdoc-cite\b[^>]*>[\s\S]*?<\/cite>|<div\b[^>]*\bdoc-bibliography\b[^>]*>[\s\S]*?<\/div>|<!--[\s\S]*?-->|<[^>]+>|&#?[a-z0-9]+;|[\s\S]/gi;
  for (const m of html.matchAll(token)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    if (m[0].length > 1 && m[0][0] === '<') {
      if (/^<(br|cite)\b/i.test(m[0])) push(' ', start, end);
      else if (!INLINE_TAG.test(m[0]) && !m[0].startsWith('<!--')) push('\n', start, end);
    } else if (m[0].length > 1) push(decodeEntity(m[0]), start, end);
    else push(m[0] === '\n' ? ' ' : m[0], start, end);
  }
  return { text, spans };
};

const locateTodos = (html: string): FoundMarker[] => {
  const { text, spans } = visibleText(html || '');
  const seen = new Map<string, number>();
  const found: FoundMarker[] = [];
  for (const m of text.matchAll(TODO)) {
    const inner = m[1] ?? m[2];
    const check = m[2] !== undefined || CHECK_START.test(inner);
    if (!check && !isGap(inner)) continue;
    const at = m.index ?? 0;
    const occurrence = seen.get(m[0]) ?? 0;
    seen.set(m[0], occurrence + 1);
    // A doubtful fact is recognised by the words before it.
    const before = text.slice(0, at).split('\n').pop()!.trim();
    const context = before.length > 90 ? `…${before.slice(-90).replace(/^\S*\s/, '')}` : before;
    const label = !check ? todoLabel(inner) : context ? `${context} ${m[0]}` : m[0];
    found.push({ raw: m[0], label, kind: check ? 'check' : 'gap', occurrence, chars: spans.slice(at, at + m[0].length) });
  }
  return found;
};

export const findTodoMarkers = (html: string): TodoMarker[] =>
  locateTodos(html).map(({ raw, label, kind, occurrence }) => ({ raw, label, kind, occurrence }));

// Swaps the marker for `answer` (HTML). Tags opened or closed inside it are kept, so
// the HTML stays balanced; the pairs left empty go away.
const replaceMarker = (html: string, raw: string, occurrence: number, answer: string): string => {
  const marker = locateTodos(html).find((m) => m.raw === raw && m.occurrence === occurrence);
  if (!marker) return html;
  let start = marker.chars[0].start;
  const end = marker.chars[marker.chars.length - 1].end;
  const tags = (html.slice(start, end).match(/<[^>]+>/g) || []).filter((tag) => !/^<br\b/i.test(tag)).join('').replace(/<(\w+)[^>]*><\/\1>/g, '');
  // Nothing takes the place of the marker: the space before it goes too.
  if (!answer) start -= /(?:\s|&nbsp;)*$/.exec(html.slice(0, start))![0].length;
  return html.slice(0, start) + answer + tags + html.slice(end);
};

/** Replaces one gap with the student's answer; the HTML comes back unchanged when it is not there. */
export const fillTodoMarker = (html: string, raw: string, value: string, occurrence = 0): string => {
  const answer = escapeHtml(value.trim());
  return answer ? replaceMarker(html, raw, occurrence, answer) : html;
};

/** Same answer for every identical gap. */
export const fillAllTodoMarkers = (html: string, raw: string, value: string): string => {
  let out = html;
  for (let n = locateTodos(html).filter((m) => m.raw === raw).length - 1; n >= 0; n -= 1) out = fillTodoMarker(out, raw, value, n);
  return out;
};

/** « C'est exact » : the words « à vérifier » go, what they were about stays. */
export const confirmTodoMarker = (html: string, raw: string, occurrence = 0): string => {
  const kept = raw.slice(1, -1).replace(/\s*[,;:–-]?\s*(?:à|a)\s+v[ée]rifier\s*[:,–-]?\s*/i, ' ').trim();
  return replaceMarker(html, raw, occurrence, kept ? escapeHtml(raw[0] === '(' ? `(${kept})` : kept) : '');
};

// Highlights the gaps (preview only): text between tags, never inside a tag.
export const highlightTodoMarkers = (html: string): string => {
  const pieces: Span[] = [];
  for (const { chars } of locateTodos(html)) {
    for (const { start, end } of chars) {
      const last = pieces[pieces.length - 1];
      if (last && last.end === start) last.end = end;
      else pieces.push({ start, end });
    }
  }
  return pieces.reduceRight((out, { start, end }) => `${out.slice(0, start)}<mark class="doc-todo">${out.slice(start, end)}</mark>${out.slice(end)}`, html);
};

export const markerToken = (n: number) => `MKR${n}Q`;
const markerSpan = (token: string) => `<span class="mk">${token}</span>`;

export const numberDocument = (
  sections: { id: string; title: string; content_html: string }[],
  style: DocumentStyle,
  options: { markers: boolean },
): NumberedDocument => {
  let markerCount = 0;
  const nextMarker = () => markerToken((markerCount += 1));
  const toc: TocEntry[] = [];
  const figures: CaptionEntry[] = [];
  const tables: CaptionEntry[] = [];
  let looseFigure = 0;
  let looseTable = 0;
  const scheme = style.headings.numbering;
  // "document": figures and tables are counted over the whole document (Figure 1, 2, 3…).
  const wholeDocument = style.captions.scope === 'document';

  const numbered = sections.map((section) => {
    const { kind, preliminary } = classifySection(section.title);
    const chapter = kind === 'body' ? chapterNumberOf(section.title) : null;
    const label = chapter ? chapterLabel(chapter, style) : null;
    let html = normalizeHeadings(stripAiSuggestions(section.content_html || ''));
    // Captions are found automatically in the body only (not the acronym table or the identification sheet).
    if (kind === 'body') html = autoCaptionHtml(html, section.title);

    if (kind !== 'cover') {
      toc.push({ marker: nextMarker(), level: 0, label: '', text: section.title, chapter: chapter !== null });
    }
    const sectionMarker = kind !== 'cover' ? toc[toc.length - 1].marker : '';

    // Headings: numbered inside chapters only (introduction and conclusion stay plain).
    // "chapter-section-roman" also numbers h3: SECTION 1 : / I. / 1.
    let h1 = 0;
    let h2 = 0;
    let h3 = 0;
    html = html.replace(/<(h[1-3])(\s[^>]*)?>([\s\S]*?)<\/\1>/gi, (_m, tag: string, attrs = '', inner: string) => {
      const level = Number(tag[1]);
      const text = stripTags(inner);
      if (!text) return `<${tag}${attrs}>${inner}</${tag}>`;
      let prefix = '';
      if (chapter && scheme === 'chapter-section-roman') {
        if (level === 1) {
          h1 += 1;
          h2 = 0;
          h3 = 0;
          prefix = `SECTION ${h1} :`;
        } else if (level === 2) {
          h2 += 1;
          h3 = 0;
          prefix = `${toRoman(h2)}.`;
        } else {
          h3 += 1;
          prefix = `${h3}.`;
        }
      } else if (chapter && scheme !== 'none' && level <= 2) {
        if (level === 1) {
          h1 += 1;
          h2 = 0;
          prefix = scheme === 'decimal' ? `${label}.${h1}` : `${String.fromCharCode(64 + Math.min(h1, 26))}.`;
        } else {
          h2 += 1;
          prefix = scheme === 'decimal' ? `${label}.${h1 || 1}.${h2}` : `${h2}.`;
        }
      }
      let marker = '';
      if (level <= 2 && kind === 'body') {
        marker = nextMarker();
        toc.push({ marker, level: level === 1 ? 1 : 2, label: prefix, text });
      }
      const mk = options.markers && marker ? markerSpan(marker) : '';
      const num = prefix ? `<span class="hn">${escapeHtml(prefix)}</span> ` : '';
      return `<${tag}${attrs}>${mk}${num}${inner}</${tag}>`;
    });

    // Figure captions.
    let fig = 0;
    html = html.replace(/<figcaption(\s[^>]*)?>([\s\S]*?)<\/figcaption>/gi, (_m, attrs = '', inner: string) => {
      const text = captionText(inner);
      const n = chapter && !wholeDocument ? `${label}.${(fig += 1)}` : String((looseFigure += 1));
      const entryLabel = `Figure ${n}`;
      const marker = nextMarker();
      figures.push({ marker, kind: 'figure', label: entryLabel, text });
      const mk = options.markers ? markerSpan(marker) : '';
      return `<figcaption${attrs}>${mk}<span class="cap-label">${escapeHtml(entryLabel)} :</span> ${escapeHtml(text)}</figcaption>`;
    });

    // Table captions (paragraphs inserted from the editor's table bar).
    let tab = 0;
    html = html.replace(/<p(\s[^>]*class="[^"]*doc-table-caption[^"]*"[^>]*)>([\s\S]*?)<\/p>/gi, (_m, attrs: string, inner: string) => {
      const text = captionText(inner);
      const n = chapter && !wholeDocument ? `${label}.${(tab += 1)}` : String((looseTable += 1));
      const entryLabel = `Tableau ${n}`;
      const marker = nextMarker();
      tables.push({ marker, kind: 'table', label: entryLabel, text });
      const mk = options.markers ? markerSpan(marker) : '';
      return `<p${attrs}>${mk}<span class="cap-label">${escapeHtml(entryLabel)} :</span> ${escapeHtml(text)}</p>`;
    });

    const result: NumberedSection = {
      id: section.id,
      title: section.title,
      kind,
      preliminary,
      chapter,
      chapterLabel: label,
      html,
      sectionMarker,
    };
    return result;
  });

  return { sections: numbered, toc, figures, tables };
};

/**
 * Entries printed in a « Sommaire » or « Table des matières » section. A document that has
 * both gets a short sommaire (chapters and sections); the table des matières keeps every level.
 */
export const tocEntriesFor = (numbered: NumberedDocument, sectionTitle: string): TocEntry[] => {
  const isSommaire = (title: string) => /^sommaire\b/i.test(title.trim());
  const short = isSommaire(sectionTitle) && numbered.sections.some((s) => s.kind === 'toc' && !isSommaire(s.title));
  const own = new Set(numbered.sections.filter((s) => s.kind === 'toc').map((s) => s.sectionMarker));
  return numbered.toc.filter((e) => !own.has(e.marker) && (!short || e.level < 2));
};
