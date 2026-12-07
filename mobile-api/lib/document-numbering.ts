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
const LEGACY_LABEL = /^(figure|fig\.?|tableau|tab\.?)\s*[\dIVXivx.]*\s*[:.\-–]?\s*/i;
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

export const autoCaptionHtml = (input: string, fallback: string): string => {
  let html = input;
  // 1. <caption> inside the table → caption paragraph above it.
  html = html.replace(/<table(\s[^>]*)?>(\s*)<caption(?:\s[^>]*)?>([\s\S]*?)<\/caption>/gi, (_m, attrs = '', ws: string, cap: string) => {
    const text = captionText(cap);
    return `${text ? `<p class="doc-table-caption">${escapeHtml(text)}</p>` : ''}<table${attrs}>${ws}`;
  });
  // 2. "Tableau 3 : Titre" written as a plain paragraph just above or below a table.
  html = html.replace(/<p(\s[^>]*)?>((?:(?!<\/p>)[\s\S])*?)<\/p>(\s*)(?=<table\b)/gi, (m, attrs = '', inner: string, ws: string) =>
    /doc-table-caption/.test(attrs) || !TABLE_LABEL.test(stripTags(inner)) ? m : `<p class="doc-table-caption">${escapeHtml(captionText(inner))}</p>${ws}`,
  );
  html = html.replace(/(<table\b[\s\S]*?<\/table>)(\s*)<p(?:\s[^>]*)?>((?:(?!<\/p>)[\s\S])*?)<\/p>/gi, (m, table: string, _ws: string, inner: string, offset: number, whole: string) => {
    if (!TABLE_LABEL.test(stripTags(inner)) || CAPTION_ABOVE.test(whole.slice(Math.max(0, offset - 600), offset))) return m;
    return `<p class="doc-table-caption">${escapeHtml(captionText(inner))}</p>${table}`;
  });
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

// Bracketed gaps left for the student: [À COMPLÉTER : date d'arrivée], [nombre d'employés].
// Citation numbers ([1], [2-4]) and source tags ([Source 2, p.3]) are not gaps.
export type TodoMarker = { raw: string; label: string };
const TODO = /\[([^[\]<>]{2,200})\]/g;
const isGap = (inner: string) =>
  !/^\s*\d+(\s*[,;\-–]\s*\d+)*\s*$/.test(inner) && !/^\s*(source|réf\.?|ref\.?|sic|…|\.\.\.)\b/i.test(inner);
const decode = (text: string) =>
  text.replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
export const todoLabel = (raw: string) => raw.replace(/^\s*[àa]\s*compl[ée]ter\s*[:\-–]?\s*/i, '').trim() || 'information à compléter';

export const findTodoMarkers = (html: string): TodoMarker[] => {
  const text = decode(stripAiSuggestions(html || '').replace(/<[^>]+>/g, ' '));
  return Array.from(text.matchAll(TODO))
    .filter((m) => isGap(m[1]))
    .map((m) => ({ raw: m[0], label: todoLabel(m[1]) }));
};

// Replaces the first occurrence of a gap with the student's answer.
export const fillTodoMarker = (html: string, raw: string, value: string): string => {
  const answer = escapeHtml(value.trim());
  if (!answer) return html;
  const variants = Array.from(new Set([raw, escapeHtml(raw), raw.replace(/'/g, '&#39;'), raw.replace(/&/g, '&amp;')]));
  for (const variant of variants) {
    const at = html.indexOf(variant);
    if (at >= 0) return html.slice(0, at) + answer + html.slice(at + variant.length);
  }
  return html;
};

// Highlights the gaps (preview only): text between tags, never inside a tag.
export const highlightTodoMarkers = (html: string): string =>
  html.replace(/(^|>)([^<]+)/g, (_m, gt: string, text: string) =>
    gt + text.replace(TODO, (match, inner: string) => (isGap(decode(inner)) ? `<mark class="doc-todo">${match}</mark>` : match)),
  );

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
