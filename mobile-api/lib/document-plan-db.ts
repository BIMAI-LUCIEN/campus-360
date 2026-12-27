// The detailed plan in the database (module 46): propose, correct, validate.
// SQL on the caller's client and the model injected, for tests on a throwaway Postgres.

import { isDocumentField, OTHER_FIELD, STUDY_FIELD_LABELS, type DocumentField, type OutlineKind } from './document-outlines';
import {
  applyPlanOn,
  buildPlan,
  editPlan,
  keepWritten,
  parseProposal,
  partKindOf,
  planError,
  planPages,
  proposalMessages,
  refreshParts,
  type PlanInputPart,
  type PlanMessage,
  type PlanSection,
  type ProposedChapter,
  type WritingPlan,
} from './document-plan';
import { MAX_ANSWER_LENGTH } from './interview';
import { jobView, type WritingJob } from './full-writing';
import { materialKey, materialMessages, parseMaterial, waitingCount, withQuestions } from './material-check';
import { MobileApiError } from './mobile-error';
import { lengthError, lengthLimits } from './writing-length';

type Client = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };
/** Runs its work in one transaction. */
export type Transaction = <T>(work: (client: Client) => Promise<T>) => Promise<T>;

export type PlanDocument = {
  id: string;
  title: string;
  description: string | null;
  kind: OutlineKind;
  fromTemplate: boolean;
  field: DocumentField;
  customField: string | null;
  totalPages: number;
  plan: WritingPlan | null;
  validatedAt: string | null;
  job: WritingJob | null;
  sections: PlanSection[];
};

/** The document, its sections and its plan. Another account gets the same answer as nothing. */
export const loadPlanOn = async (client: Client, documentId: string, userId: string, lock = false): Promise<PlanDocument> => {
  const { rows } = await client.query(
    `select id, title, description, template_type, template_id, field, custom_field, target_pages, writing_plan, plan_validated_at, writing_job
       from public.app_documents where id = $1 and user_id = $2 ${lock ? 'for update' : ''}`,
    [documentId, userId],
  );
  const doc = rows[0];
  if (!doc || (doc.template_type !== 'stage' && doc.template_type !== 'memoire')) throw new MobileApiError('Document introuvable.', 404);
  const { rows: sections } = await client.query(
    `select id, title, content_html, later_part, interview_answers
       from public.app_document_sections where document_id = $1 order by sort_order asc`,
    [documentId],
  );
  const kind = doc.template_type as OutlineKind;
  const saved = doc.writing_plan as WritingPlan | null;
  return {
    id: doc.id,
    title: doc.title,
    description: doc.description,
    kind,
    fromTemplate: Boolean(doc.template_id),
    field: isDocumentField(doc.field) ? doc.field : OTHER_FIELD,
    customField: doc.custom_field,
    totalPages: Number(doc.target_pages) || lengthLimits(kind).suggested,
    plan: saved ? { ...saved, parts: refreshParts(saved.parts, sections, saved.draft) } : null,
    validatedAt: doc.plan_validated_at ? new Date(doc.plan_validated_at).toISOString() : null,
    job: doc.writing_job,
    sections,
  };
};

export const fieldLabelOf = (doc: Pick<PlanDocument, 'field' | 'customField'>): string =>
  doc.customField || (doc.field === OTHER_FIELD ? 'non précisée' : STUDY_FIELD_LABELS[doc.field]);

/** What the app receives: never the discussion. */
export const planView = (doc: PlanDocument) => ({
  kind: doc.kind,
  field: doc.field,
  customField: doc.customField,
  targetPages: doc.totalPages,
  limits: lengthLimits(doc.kind),
  validatedAt: doc.validatedAt,
  writing: jobView(doc.job),
  plan: doc.plan && {
    source: doc.plan.source,
    draft: doc.plan.draft,
    parts: doc.plan.parts,
    pages: planPages(doc.plan.parts),
    /** Sub-parts whose questions wait for the student. */
    waiting: waitingCount(doc.plan.parts),
    error: planError(doc.kind, doc.plan.parts),
  },
});

const savePlanOn = async (client: Client, documentId: string, plan: WritingPlan, pages?: number): Promise<void> => {
  await client.query(
    `update public.app_documents set writing_plan = $2::jsonb, target_pages = coalesce($3, target_pages), updated_at = now() where id = $1`,
    [documentId, JSON.stringify(plan), pages ?? null],
  );
};

const MAX_MESSAGES = 60;

export type ProposeInput = {
  messages?: PlanMessage[];
  targetPages?: number;
  /** The usual plan of the field, without the AI. */
  withoutAi?: boolean;
  /** The student wants another cut than the one on screen. */
  another?: boolean;
};

/**
 * Proposes a plan and saves it as a draft: the sections do not move before the student
 * validates. Without an answer of the AI, the plan of the field, and `fallback` says so.
 */
export const proposePlan = async (
  transaction: Transaction,
  documentId: string,
  userId: string,
  input: ProposeInput,
  ask: (messages: ReturnType<typeof proposalMessages>, doc: PlanDocument) => Promise<string | null>,
  sourcesFor: (doc: PlanDocument, question: string) => Promise<string | undefined> = async () => undefined,
): Promise<{ doc: PlanDocument; fallback: boolean }> => {
  const before = await transaction((client) => loadPlanOn(client, documentId, userId));
  const limits = lengthLimits(before.kind);
  if (input.targetPages !== undefined) {
    const refused = lengthError(before.kind, input.targetPages);
    if (refused) throw new MobileApiError(refused, 400);
  }
  const totalPages = input.targetPages ?? Math.min(limits.max, Math.max(limits.min, before.totalPages));
  const messages = (input.messages?.length ? input.messages : before.plan?.messages ?? before.job?.messages ?? []).slice(-MAX_MESSAGES);

  let chapters: ProposedChapter[] | null = null;
  if (!input.withoutAi) {
    const said = messages.filter((m) => m.role === 'user').map((m) => m.content).join(' ');
    // The sources help, the plan does not wait for them.
    const sourcesContext = await sourcesFor(before, `${before.title} ${said}`.slice(0, 2000)).catch(() => undefined);
    const hasText = (s: PlanSection) => Boolean(String(s.content_html ?? '').replace(/<[^>]*>|&nbsp;/g, '').trim());
    const chapterSections = before.sections.filter((s) => partKindOf(s.title) === 'chapter');
    const raw = await ask(
      proposalMessages({
        kind: before.kind,
        fieldLabel: fieldLabelOf(before),
        title: before.title,
        description: before.description,
        totalPages,
        messages,
        sourcesContext,
        imposedChapters: before.fromTemplate ? chapterSections.map((s) => s.title) : [],
        writtenChapters: before.fromTemplate ? [] : chapterSections.filter(hasText).map((s) => s.title),
        rejected: input.another ? before.plan?.parts.filter((p) => p.kind === 'chapter' && !p.written && !p.locked).map((p) => p.title) : undefined,
      }),
      before,
    ).catch(() => null);
    chapters = parseProposal(raw);
  }

  const doc = await transaction(async (client) => {
    // Read again: the student may have written while the AI was thinking.
    const now = await loadPlanOn(client, documentId, userId, true);
    const built = buildPlan({ kind: now.kind, field: now.field, totalPages, sections: now.sections, fromTemplate: now.fromTemplate, previous: now.plan }, chapters);
    const plan: WritingPlan = { ...built, messages, draft: true };
    await savePlanOn(client, documentId, plan, totalPages);
    return { ...now, plan, totalPages };
  });
  return { doc, fallback: !input.withoutAi && !chapters };
};

/** Saves the student's corrections. The pages of the document follow the sum of the plan. */
export const savePlanEdit = async (transaction: Transaction, documentId: string, userId: string, input: PlanInputPart[]) =>
  transaction(async (client) => {
    const doc = await loadPlanOn(client, documentId, userId, true);
    if (!doc.plan) throw new MobileApiError('Demande d’abord une proposition de plan.', 409);
    const { parts, restored, merged } = editPlan(doc.plan.parts, input);
    const plan: WritingPlan = { ...doc.plan, parts, draft: true };
    const totalPages = Math.min(240, Math.max(1, Math.ceil(planPages(parts))));
    await savePlanOn(client, documentId, plan, totalPages);
    return { doc: { ...doc, plan, totalPages }, restored, merged };
  });

/**
 * Looks for the sub-parts without enough information and asks up to three questions for
 * each. The same plan, discussion and sources are not judged twice. Nothing is debited.
 */
export const checkMaterial = async (
  transaction: Transaction,
  documentId: string,
  userId: string,
  sourceIds: string[],
  ask: (messages: ReturnType<typeof materialMessages>, doc: PlanDocument) => Promise<string | null>,
  sourcesFor: (doc: PlanDocument, question: string) => Promise<string | undefined> = async () => undefined,
): Promise<PlanDocument> => {
  const before = await transaction((client) => loadPlanOn(client, documentId, userId));
  if (!before.plan) throw new MobileApiError('Demande d’abord une proposition de plan.', 409);
  const { parts, messages } = before.plan;
  const key = materialKey(parts, messages, sourceIds);
  if (before.plan.checkedFor === key) return before;

  const titles = parts.flatMap((p) => p.subparts.map((s) => s.title)).join(' ');
  const sourcesContext = await sourcesFor(before, titles.slice(0, 2000)).catch(() => undefined);
  const raw = await ask(materialMessages({ parts, kind: before.kind, fieldLabel: fieldLabelOf(before), messages, sourcesContext }), before).catch(() => null);
  return transaction(async (client) => {
    const now = await loadPlanOn(client, documentId, userId, true);
    // Changed while the AI was reading: its references no longer point to the right sub-parts.
    if (!now.plan || materialKey(now.plan.parts, now.plan.messages, sourceIds) !== key) return now;
    const checked = withQuestions(now.plan.parts, parseMaterial(raw), { kind: now.kind, field: now.field, messages: now.plan.messages });
    const plan: WritingPlan = { ...now.plan, parts: checked, checkedFor: key };
    await savePlanOn(client, documentId, plan);
    return { ...now, plan };
  });
};

export type MaterialReply = { subpartId: string; answers?: Record<string, string>; accepted?: boolean; pages?: number };

/** The student's answer to the questions of one sub-part: facts, fewer pages, or « continue ». */
export const answerMaterial = async (transaction: Transaction, documentId: string, userId: string, reply: MaterialReply): Promise<PlanDocument> =>
  transaction(async (client) => {
    const doc = await loadPlanOn(client, documentId, userId, true);
    const target = doc.plan?.parts.flatMap((p) => p.subparts).find((s) => s.id === reply.subpartId);
    if (!doc.plan || !target) throw new MobileApiError('Cette sous-partie n’existe plus.', 404);
    const answers = { ...target.answers };
    for (const { id } of target.questions ?? []) {
      const said = reply.answers?.[id];
      if (said !== undefined) answers[id] = said.trim().slice(0, MAX_ANSWER_LENGTH);
    }
    const next = { ...target, answers, accepted: reply.accepted ?? target.accepted, pages: reply.pages ?? target.pages };
    const replaced = doc.plan.parts.map((p) => ({ ...p, subparts: p.subparts.map((s) => (s.id === target.id ? next : s)) }));
    // Other pages: same rules as a correction of the plan, and the student validates it again.
    const resized = next.pages !== target.pages;
    const parts = resized ? editPlan(replaced, replaced).parts : replaced;
    const plan: WritingPlan = { ...doc.plan, parts, draft: doc.plan.draft || resized };
    const totalPages = resized ? Math.ceil(planPages(parts)) : doc.totalPages;
    await savePlanOn(client, documentId, plan, resized ? totalPages : undefined);
    return { ...doc, plan, totalPages };
  });

export class WritingRunningError extends MobileApiError {
  constructor() {
    super('La rédaction est en cours : attends la fin pour changer le plan.', 409);
  }
}

/** What an interrupted writing still owes, without the sections the new plan removed. */
const jobAfter = (job: WritingJob | null, sectionIds: string[]): WritingJob | null => {
  if (!job || job.planned.every((s) => sectionIds.includes(s.id))) return job;
  const keep = (id: string) => sectionIds.includes(id);
  const failed = job.failed.filter(keep);
  return {
    ...job,
    planned: job.planned.filter((s) => keep(s.id)),
    done: job.done.filter(keep),
    failed,
    state: job.state === 'partial' && failed.length === 0 ? 'done' : job.state,
  };
};

/**
 * The plan becomes the sections of the document. `accept`: the student agreed to lose or
 * rename written parts; `keep`: those parts go back into the plan instead. With neither,
 * WrittenChangesError lists them and nothing moves. Nothing is debited here.
 */
export const validatePlan = async (
  transaction: Transaction,
  documentId: string,
  userId: string,
  choice: { accept?: boolean; keep?: boolean } = {},
): Promise<PlanDocument> =>
  transaction(async (client) => {
    const doc = await loadPlanOn(client, documentId, userId, true);
    if (!doc.plan) throw new MobileApiError('Demande d’abord une proposition de plan.', 409);
    if (jobView(doc.job)?.state === 'running') throw new WritingRunningError();
    const wanted = choice.keep ? keepWritten(doc.plan.parts, doc.sections) : doc.plan.parts;
    const refused = planError(doc.kind, wanted);
    if (refused) throw new MobileApiError(refused, 400);
    // Before any writing the student orders the chapters freely; afterwards the chapters of
    // the paid part stay paid, whatever their new place and name.
    const parts = await applyPlanOn(client, documentId, wanted, { accepted: Boolean(choice.accept), started: Boolean(doc.job) });
    const plan: WritingPlan = { ...doc.plan, parts, draft: false };
    const job = jobAfter(doc.job, parts.map((p) => p.sectionId as string));
    const { rows } = await client.query(
      `update public.app_documents
          set writing_plan = $2::jsonb, target_pages = $3, plan_validated_at = now(), writing_job = $4::jsonb, updated_at = now()
        where id = $1 returning plan_validated_at`,
      [documentId, JSON.stringify(plan), Math.ceil(planPages(parts)), job ? JSON.stringify(job) : null],
    );
    const after = await loadPlanOn(client, documentId, userId);
    return { ...after, validatedAt: new Date(rows[0].plan_validated_at).toISOString() };
  });
