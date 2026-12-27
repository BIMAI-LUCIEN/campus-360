import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { corsPreflight, requireMobileUser, mobileErrorResponse, withCors } from '@/lib/mobile-access';
import { getDocumentById, updateDocumentSection, deleteDocumentSection, replaceSectionText } from '@/lib/documents-db';
import { VERSION_REASONS } from '@/lib/section-versions-core';
import { sanitizeHtml } from '@/lib/sanitize-html';

import { publicSubparts } from '@/lib/guided-writing';

export const runtime = 'nodejs';

export async function OPTIONS(request: NextRequest) {
  return corsPreflight(request);
}

const updateSectionSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  content_html: z.string().optional(),
  content_json: z.any().optional(),
  sort_order: z.number().int().optional(),
  // Set when the text is replaced (AI, restore): the previous one is kept.
  snapshot: z.enum(VERSION_REASONS).optional(),
});

type RouteContext = { params: Promise<{ id: string; sectionId: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: documentId, sectionId } = await context.params;
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;

    const document = await getDocumentById(documentId, userId);
    if (!document) {
      return withCors(NextResponse.json({ error: 'Document introuvable.' }, { status: 404 }), request);
    }

    const body = await request.json().catch(() => null);
    const parsed = updateSectionSchema.safeParse(body);
    if (!parsed.success) {
      return withCors(NextResponse.json({ error: 'Données invalides.' }, { status: 400 }), request);
    }

    const { snapshot, ...payload } = parsed.data;
    if (typeof payload.content_html === 'string') {
      payload.content_html = sanitizeHtml(payload.content_html);
    }

    const { content_html: html, ...rest } = payload;
    const section =
      snapshot && typeof html === 'string'
        ? await replaceSectionText(documentId, sectionId, html, snapshot)
        : await updateDocumentSection(documentId, sectionId, payload);
    if (snapshot && Object.keys(rest).length > 0) await updateDocumentSection(documentId, sectionId, rest);
    return withCors(NextResponse.json({ section: { ...section, subparts: publicSubparts(section.subparts) } }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id: documentId, sectionId } = await context.params;
    const access = await requireMobileUser(request);
    if (access.response || !access.user) return withCors(access.response!, request);
    const userId = access.user.id;

    const document = await getDocumentById(documentId, userId);
    if (!document) {
      return withCors(NextResponse.json({ error: 'Document introuvable.' }, { status: 404 }), request);
    }

    const success = await deleteDocumentSection(documentId, sectionId);
    if (!success) {
      return withCors(NextResponse.json({ error: 'Section introuvable ou non supprimable.' }, { status: 404 }), request);
    }

    return withCors(NextResponse.json({ success: true }), request);
  } catch (error) {
    return withCors(mobileErrorResponse(error, request), request);
  }
}
