import type { TodoMarker } from './documentNumbering';

// « À compléter »: the gaps of the document, identical ones counted together, and
// the answer the cover page already gives. Pure, tested in mobile-api/tests/todo-groups.test.mjs.

export type TodoGroup = { sectionId: string; title: string; todos: TodoMarker[] };
export type TodoItem = TodoMarker & {
  key: string;
  /** Times this exact gap appears in the whole document. */
  total: number;
  suggestion?: string;
};

const fold = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

// Whole labels only: « nombre d'employés de l'entreprise » is not the company name.
const NAME = '(?:nom (?:complet )?(?:de |du |d |de la |de l )?(?:l )?)?';
const COVER_LABELS: [RegExp, string][] = [
  [new RegExp(`^${NAME}(?:entreprise|structure|societe)(?: d accueil)?$`), 'company'],
  [/^(?:nom et prenoms?|nom complet|(?:nom|prenom) de l etudiante?|ton nom|votre nom)$/, 'studentName'],
  [/^(?:numero de )?matricule$/, 'matricule'],
  [new RegExp(`^${NAME}(?:etablissement|ecole|institut)$`), 'school'],
  [new RegExp(`^${NAME}universite$`), 'university'],
  [/^(?:filiere|specialite|filiere et niveau)$/, 'specialty'],
  [new RegExp(`^${NAME}(?:encadreur|encadrant|tuteur|maitre de stage) ?(?:professionnel|en entreprise|de stage)?$`), 'tutorCorporate'],
  [new RegExp(`^${NAME}(?:encadreur|encadrant|directeur) (?:academique|de memoire)$`), 'tutorAcademic'],
  [/^(?:periode|dates?)(?: du| de)? stage$/, 'period'],
  [/^annee academique$/, 'year'],
];

export const coverSuggestion = (label: string, cover: Record<string, unknown>): string | undefined => {
  const key = COVER_LABELS.find(([pattern]) => pattern.test(fold(label)))?.[1];
  const value = key ? cover[key] : undefined;
  // A cover field may itself still be a gap.
  return typeof value === 'string' && value.trim() && !value.includes('[') ? value.trim() : undefined;
};

export const todoItems = (groups: TodoGroup[], cover: Record<string, unknown>): { sectionId: string; title: string; items: TodoItem[] }[] => {
  const totals = new Map<string, number>();
  groups.forEach((group) => group.todos.forEach((todo) => totals.set(todo.raw, (totals.get(todo.raw) ?? 0) + 1)));
  return groups.map((group) => {
    // Counted from the end: filling the first of two identical gaps keeps the row of the other.
    const left = new Map<string, number>();
    group.todos.forEach((todo) => left.set(todo.raw, (left.get(todo.raw) ?? 0) + 1));
    return {
      sectionId: group.sectionId,
      title: group.title,
      items: group.todos.map((todo) => {
        const rank = left.get(todo.raw)!;
        left.set(todo.raw, rank - 1);
        return {
          ...todo,
          key: `${group.sectionId}|${rank}|${todo.raw}`,
          total: totals.get(todo.raw) ?? 1,
          suggestion: todo.kind === 'gap' ? coverSuggestion(todo.label, cover) : undefined,
        };
      }),
    };
  });
};
