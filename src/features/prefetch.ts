import { authStorage } from './auth/betterAuth';
import { forgetDocuments, prefetchDocuments } from './documents/documentsList';
import { listPublishedPdfCatalog } from './pdf/pdfApi';
import { fetchStageJobs, forgetStudentApplications, prefetchStudentApplications } from './stages/stagesApi';

/**
 * Asks for the content of a screen when the mouse or the finger reaches its button. Never twice:
 * each list keeps its answer. Lists only, nothing that costs AI or coins.
 */
export function prefetchSection(section: string): void {
  if (section === 'stages') void fetchStageJobs().catch(() => undefined);
  else if (section === 'resources') void listPublishedPdfCatalog().catch(() => undefined);
  else if (!authStorage.getItem('campus-bordes_user')) return;
  else if (section === 'applications') prefetchStudentApplications();
  else if (section === 'documents') prefetchDocuments();
}

/** Sign-out or change of account on this phone. */
export function forgetPersonalData(): void {
  forgetStudentApplications();
  forgetDocuments();
}
