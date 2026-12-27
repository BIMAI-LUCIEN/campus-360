import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { enforceAiQuota } from '@/lib/ai-quota';
import { inTransaction } from '@/lib/bonus';
import { cleanDoi, CrossrefError, workByDoi } from '@/lib/crossref';
import { databasePool } from '@/lib/database';
import { corsPreflight, mobileErrorResponse, requireMobileUser, withCors } from '@/lib/mobile-access';
import { askReference } from '@/lib/reference-reader';
import {
  addReference,
  changeReference,
  listReferences,
  readSourceReferences,
  referencesView,
  removeReference,
  setCitationStyle,
  switchToAutoBibliography,
  type Owner,
} from '@/lib/references';
import { enforceRateLimit } from '@/lib/route-rate-limit';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Bibliography of a report or a thesis (module 46). Every answer carries the whole list,
// so the screen never guesses what the server kept.

export const OPTIONS = async (request: NextRequest) => corsPreflight(request);

type RouteContext = { params: Promise<{ id: string }> };
const uuid = z.string().uuid();

const text = (max: number) =>
  z.string().trim().max(max).nullable().transform((v) => v || null);
const workFields = {
  authors: z.array(z.string().trim().min(1).max(160)).max(20),
  year: text(12).refine((v) => !v || /^\d{4}[a-z]?$/.test(v), 'L’année s’écrit avec 4 chiffres.'),
  title: z.string().trim().min(1, 'Indique le titre.').max(500),
  container: text(300),
  publisher: text(200),
  doi: text(220).refine((v) => !v || cleanDoi(v) !== null, 'Ce DOI n’est pas valide.').transform((v) => (v ? cleanDoi(v) : null)),
  url: text(2048).refine((v) => !v || /^https?:\/\/\S+$/i.test(v), 'L’adresse commence par http:// ou https://.'),
};
const manualSchema = z.object({ ...workFields, year: workFields.year.default(null), container: workFields.container.default(null), publisher: workFields.publisher.default(null), doi: workFields.doi.default(null), url: workFields.url.default(null), authors: workFields.authors.default([]) });

const actionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('read'), fileId: uuid.optional() }),
  z.object({ action: z.literal('add-doi'), doi: z.string().trim().min(1).max(220) }),
  z.object({ action: z.literal('add'), work: manualSchema }),
  z.object({ action: z.literal('style'), style: z.enum(['apa', 'ieee']) }),
  z.object({ action: z.literal('auto-bibliography') }),
]);
const patchSchema = z.object({ id: uuid, changes: z.object(workFields).partial().optional(), verified: z.boolean().optional() });

const withDocument = async (
  request: NextRequest,
  context: RouteContext,
  answer: (owner: Owner) => Promise<NextResponse>,
): Promise<NextResponse> => {
  try {
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const { id } = await context.params;
    if (!uuid.safeParse(id).success) return withCors(NextResponse.json({ error: 'Document introuvable.' }, { status: 404 }), request);
    return withCors(await answer({ documentId: id, userId: access.user.id }), request);
  } catch (error) {
    if (error instanceof CrossrefError) return withCors(NextResponse.json({ error: error.message, code: 'CROSSREF_DOWN' }, { status: 502 }), request);
    return withCors(mobileErrorResponse(error, request), request);
  }
};
const invalid = (error: z.ZodError) => NextResponse.json({ error: error.issues.find((i) => i.code === 'custom')?.message ?? 'Demande invalide.' }, { status: 400 });

export const GET = (request: NextRequest, context: RouteContext) =>
  withDocument(request, context, async (owner) => NextResponse.json(await referencesView(databasePool, owner)));

export const POST = (request: NextRequest, context: RouteContext) =>
  withDocument(request, context, async (owner) => {
    const parsed = actionSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return invalid(parsed.error);
    const input = parsed.data;
    const view = () => referencesView(databasePool, owner);
    // Someone else's document costs nothing: neither an AI request nor a search.
    await listReferences(databasePool, owner);

    if (input.action === 'read') {
      await enforceAiQuota(request, { userId: owner.userId, route: 'document-references' });
      const { read, failed } = await readSourceReferences(databasePool, owner, askReference(owner.userId), { fileId: input.fileId });
      if (read === 0 && failed > 0) return NextResponse.json({ error: 'L’IA n’a pas pu lire ces sources. Réessaie, ou saisis l’ouvrage à la main.' }, { status: 502 });
      return NextResponse.json({ ...(await view()), read, failed });
    }
    if (input.action === 'add-doi') {
      const doi = cleanDoi(input.doi);
      if (!doi) return NextResponse.json({ error: 'Ce DOI n’est pas valide.' }, { status: 400 });
      await enforceRateLimit(request, { bucket: 'references-search', max: 40, windowMs: 10 * 60_000, userId: owner.userId });
      const work = await workByDoi(doi);
      if (!work) return NextResponse.json({ error: 'Aucun ouvrage n’a ce DOI.' }, { status: 404 });
      const { id, added } = await inTransaction((client) => addReference(client, owner, 'crossref', work));
      return NextResponse.json({ ...(await view()), id, added });
    }
    if (input.action === 'add') {
      const { id, added } = await inTransaction((client) => addReference(client, owner, 'manual', input.work));
      return NextResponse.json({ ...(await view()), id, added });
    }
    if (input.action === 'style') {
      await inTransaction((client) => setCitationStyle(client, owner, input.style));
      return NextResponse.json(await view());
    }
    const section = await inTransaction((client) => switchToAutoBibliography(client, owner));
    return NextResponse.json({ ...(await view()), section });
  });

export const PATCH = (request: NextRequest, context: RouteContext) =>
  withDocument(request, context, async (owner) => {
    const parsed = patchSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return invalid(parsed.error);
    const { id, changes, verified } = parsed.data;
    await inTransaction((client) => changeReference(client, owner, id, { ...changes, verified }));
    return NextResponse.json(await referencesView(databasePool, owner));
  });

export const DELETE = (request: NextRequest, context: RouteContext) =>
  withDocument(request, context, async (owner) => {
    const id = uuid.safeParse(request.nextUrl.searchParams.get('reference'));
    if (!id.success) return NextResponse.json({ error: 'Ouvrage introuvable.' }, { status: 404 });
    await inTransaction((client) => removeReference(client, owner, id.data));
    return NextResponse.json(await referencesView(databasePool, owner));
  });
