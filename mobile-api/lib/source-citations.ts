// « [Source 2, p.3] » means something only while the sources are ticked: in a text that
// goes into the document it becomes « (title, p. 3) ». A label or a page the AI made up
// never becomes a reference.
// Same file on the server and in the app (twin-files.test.mjs).

type Cited = { label: number; title: string; page: number | null };

export const UNKNOWN_SOURCE = '[À COMPLÉTER : source à préciser]';

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Brackets in a title would read as a gap.
const clean = (title: string) => title.replace(/\[/g, '(').replace(/\]/g, ')').trim();

export const citeSources = (text: string, citations: Cited[], html = true): string =>
  text.replace(/\[\s*(sources?\s*(?:n°\s*)?\d[^[\]]*)\]/gi, (_match, inner: string) => {
    const names: string[] = [];
    for (const m of inner.matchAll(/(\bp(?:ages?|\.)?\s*)?(\d+)/gi)) {
      if (m[1]) {
        // A page belongs to the source just before it.
        const last = names.length - 1;
        const source = citations.find((c) => clean(c.title) === names[last] && c.page === Number(m[2]));
        if (source) names[last] = `${names[last]}, p. ${m[2]}`;
        continue;
      }
      const source = citations.find((c) => c.label === Number(m[2]));
      if (!source) return UNKNOWN_SOURCE;
      names.push(clean(source.title));
    }
    const joined = Array.from(new Set(names)).join(' ; ');
    return `(${html ? escape(joined) : joined})`;
  });
