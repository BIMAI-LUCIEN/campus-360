// Previous texts of a section, on a pg client inside the caller's transaction.
// No imports, for tests on a throwaway Postgres.

type Client = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

export const VERSION_REASONS = ['ai_replace', 'ai_edit', 'restore'] as const;
export type VersionReason = (typeof VERSION_REASONS)[number];
export type SectionVersion = { id: string; content_html: string; reason: VersionReason; created_at: string };

export const MAX_SECTION_VERSIONS = 10;

export const isBlankHtml = (html: string | null | undefined): boolean =>
  !/<(img|table|figure)\b/i.test(html ?? '') && !(html ?? '').replace(/<[^>]*>|&nbsp;/g, '').trim();

/** Keeps the text the section has now, before it is replaced. Locks the section. */
export const keepVersionOn = async (
  client: Client,
  input: { documentId: string; sectionId: string; nextHtml: string; reason: VersionReason },
): Promise<void> => {
  const current = await client.query(
    'select content_html from public.app_document_sections where id = $1 and document_id = $2 for update',
    [input.sectionId, input.documentId],
  );
  const html = current.rows[0]?.content_html;
  if (isBlankHtml(html) || html === input.nextHtml) return;
  await client.query(
    'insert into public.app_document_section_versions (section_id, content_html, reason) values ($1, $2, $3)',
    [input.sectionId, html, input.reason],
  );
  await client.query(
    `delete from public.app_document_section_versions
      where section_id = $1 and id not in (
        select id from public.app_document_section_versions where section_id = $1 order by id desc limit $2)`,
    [input.sectionId, MAX_SECTION_VERSIONS],
  );
};

/** Newest first. The document is checked again here, on top of its owner in the route. */
export const listVersionsOn = async (client: Client, documentId: string, sectionId: string): Promise<SectionVersion[]> => {
  const versions = await client.query(
    `select v.id::text as id, v.content_html, v.reason, v.created_at
       from public.app_document_section_versions v
       join public.app_document_sections s on s.id = v.section_id
      where v.section_id = $1 and s.document_id = $2
      order by v.id desc`,
    [sectionId, documentId],
  );
  return versions.rows;
};
