// Pure scoring helper (no imports) shared by the automations and unit-tested in tests/.

export const MATCH_ALERT_THRESHOLD = 70;

const LIST_SPLIT_RE = /\s+\/\s+|\s+&\s+|[,;|()]+/;
const STOP_WORDS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'en', 'au', 'aux', 'pour', 'avec', 'sur', 'par']);

const normalize = (value: string) =>
  (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const expandAtoms = (items: readonly string[]): string[] => {
  const atoms = new Set<string>();
  for (const raw of items) {
    const full = normalize(raw);
    if (full.length >= 2) atoms.add(full);
    for (const part of (raw || '').split(LIST_SPLIT_RE)) {
      const norm = normalize(part);
      if (norm.length >= 2 && !STOP_WORDS.has(norm)) {
        atoms.add(norm);
        if (norm === 'apis') atoms.add('api');
      }
    }
  }
  return Array.from(atoms);
};

const tokenMatch = (haystack: string, needle: string): boolean => {
  const hTokens = haystack.split(' ').filter(Boolean);
  const nTokens = needle.split(' ').filter(Boolean);
  if (nTokens.length === 0 || nTokens.length > hTokens.length) return false;
  if (nTokens.length === 1) {
    const n = nTokens[0];
    return hTokens.some((t) => t === n || t === `${n}s` || (n.length >= 5 && t.startsWith(n)));
  }
  return ` ${haystack} `.includes(` ${needle} `);
};

const skillCoversRequirement = (skillAtoms: readonly string[], requirement: string): boolean => {
  const reqAtoms = expandAtoms([requirement]);
  return reqAtoms.some((r) =>
    skillAtoms.some(
      (s) =>
        s === r ||
        (r.length >= 3 && tokenMatch(s, r)) ||
        (s.length >= 3 && tokenMatch(r, s)),
    ),
  );
};

/**
 * Share (0-100) of the offer's requirements covered by the student's skills.
 * Accent-insensitive, token-aware, and supports compound skills like "React / React Native".
 */
export const computeMatchScore = (skills: readonly string[], requirements: readonly string[]): number => {
  const skillAtoms = expandAtoms(skills);
  const validReqs = requirements.filter((req) => normalize(req).length >= 2);
  if (skillAtoms.length === 0 || validReqs.length === 0) return 0;
  const covered = validReqs.filter((req) => skillCoversRequirement(skillAtoms, req)).length;
  return Math.round((covered / validReqs.length) * 100);
};
