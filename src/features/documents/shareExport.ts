import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

import { mobileApiFetch } from '../auth/betterAuth';
import { documentDownloadName } from './documentFileName';

// PDF and Word exports: rendered by the server, then downloaded (web) or handed to the
// share sheet of the phone.

// PDF rendering (Puppeteer) of a long report can take well over the 20 s read timeout.
const EXPORT_TIMEOUT_MS = 120_000;

const KINDS = {
  pdf: { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: 'Exporter le PDF' },
  docx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    UTI: 'org.openxmlformats.wordprocessingml.document',
    dialogTitle: 'Exporter le document Word',
  },
} as const;
export type ExportFormat = keyof typeof KINDS;

const downloadOnWeb = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
};

const base64Of = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('Fichier illisible. Réessaie.'));
    reader.readAsDataURL(blob);
  });

const exportFile = async (path: string, title: string, format: ExportFormat): Promise<void> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EXPORT_TIMEOUT_MS);
  let blob: Blob;
  try {
    blob = await (await mobileApiFetch(path, { signal: controller.signal })).blob();
  } catch (error) {
    if (controller.signal.aborted) throw new Error('L’export prend trop de temps. Réessaie dans un instant.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
  const name = documentDownloadName(title, format);
  if (Platform.OS === 'web') {
    downloadOnWeb(blob, name);
    return;
  }
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, await base64Of(blob), { encoding: FileSystem.EncodingType.Base64 });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, KINDS[format]);
};

export const shareDocument = (documentId: string, title: string, format: ExportFormat) =>
  exportFile(`/api/mobile/documents/${documentId}/export/${format}`, title, format);

/** Only the plan, for the supervisor. */
export const sharePlanPdf = (documentId: string, title: string) =>
  exportFile(`/api/mobile/documents/${documentId}/export/pdf?content=plan`, `Plan ${title}`, 'pdf');
