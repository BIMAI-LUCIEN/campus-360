import { readJsonFile, writeJsonFile } from '../features/documents/localJsonStore';

// Last content seen on a screen, kept on the phone: the app opens on it, then refreshes behind.
type Entry<T> = { v: 1; at: number; data: T };

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export async function readScreenCache<T>(name: string, maxAgeMs = WEEK_MS): Promise<T | null> {
  const entry = await readJsonFile<Entry<T>>(name);
  if (!entry || entry.v !== 1 || Date.now() - entry.at > maxAgeMs) return null;
  return entry.data;
}

export const writeScreenCache = <T>(name: string, data: T): Promise<void> =>
  writeJsonFile(name, { v: 1, at: Date.now(), data } satisfies Entry<T>);

export const clearScreenCache = (name: string): Promise<void> => writeJsonFile(name, null);
