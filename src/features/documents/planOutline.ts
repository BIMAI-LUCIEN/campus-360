// Section titles of a plan written by the AI: its main level only, without the
// plan's own title, the sub-headings or the research question.
export const planOutline = (markdown: string): string[] => {
  const lines = markdown
    .split('\n')
    .map((line) => line.trim().replace(/\*\*/g, ''))
    .map((line) => {
      const [, marks, heading] = /^(#{1,4})\s+(.+)$/.exec(line) ?? [];
      if (heading) return { level: marks.length, title: heading };
      if (/^(\d+[.)]\s+|chapitre\s+\d+)/i.test(line)) return { level: 9, title: line };
      return null;
    })
    .filter((line): line is { level: number; title: string } => line !== null)
    .map(({ level, title }) => ({ level, title: title.replace(/^\d+[.)]\s+/, '').trim() }))
    .filter(({ title }) => title.length > 2 && !/^(probl[ée]matique|plan\b)/i.test(title));
  const level = [1, 2, 3, 4, 9].find((l) => lines.filter((line) => line.level === l).length > 1) ?? 0;
  return lines.filter((line) => line.level === level).map((line) => line.title.slice(0, 200)).slice(0, 12);
};
