// Saves of the editor's sections. Each section keeps its own unsaved text; its
// saves leave one at a time, so an older text never arrives after a newer one.
// Pure logic (no React, no network), tested in mobile-api/tests/section-saves.test.mjs.

export type SaveState = 'saved' | 'saving' | 'error';
/** Why the text changed: anything but typing keeps the previous text on the server. */
export type SaveReason = 'ai_replace' | 'ai_edit' | 'restore';

type Entry = { html: string; reason?: SaveReason; timer?: ReturnType<typeof setTimeout>; running?: Promise<void>; failed: boolean };

export const createSectionSaver = (options: {
  send: (sectionId: string, html: string, reason?: SaveReason) => Promise<void>;
  onState: (state: SaveState) => void;
  delay?: number;
}) => {
  const entries = new Map<string, Entry>();

  const report = () => {
    const all = Array.from(entries.values());
    options.onState(all.some((e) => e.failed) ? 'error' : all.length > 0 ? 'saving' : 'saved');
  };

  const run = (sectionId: string): Promise<void> => {
    const entry = entries.get(sectionId);
    if (!entry) return Promise.resolve();
    clearTimeout(entry.timer);
    if (entry.running) return entry.running;
    entry.failed = false;
    entry.running = (async () => {
      try {
        // The text may change while a save is on its way: send again until it is the last one.
        for (;;) {
          const { html, reason } = entry;
          entry.reason = undefined;
          try {
            await options.send(sectionId, html, reason);
          } catch (error) {
            entry.reason = entry.reason ?? reason;
            throw error;
          }
          if (entry.html === html) break;
        }
        entries.delete(sectionId);
      } catch {
        entry.failed = true;
      } finally {
        entry.running = undefined;
        report();
      }
    })();
    report();
    return entry.running;
  };

  return {
    /** New text of a section; saved after a pause, or at once. */
    edit(sectionId: string, html: string, input: { now?: boolean; reason?: SaveReason } = {}) {
      const entry: Entry = entries.get(sectionId) ?? { html, failed: false };
      entry.html = html;
      entry.reason = input.reason ?? entry.reason;
      entries.set(sectionId, entry);
      clearTimeout(entry.timer);
      if (input.now) void run(sectionId);
      else {
        entry.timer = setTimeout(() => void run(sectionId), options.delay ?? 1200);
        report();
      }
    },
    /** Sends everything that waits. True when nothing is left unsaved. */
    async flush(): Promise<boolean> {
      await Promise.all(Array.from(entries.keys(), run));
      return entries.size === 0;
    },
    /** A deleted section has nothing left to save. */
    forget(sectionId: string) {
      clearTimeout(entries.get(sectionId)?.timer);
      entries.delete(sectionId);
      report();
    },
    /** Unsaved text of a section, if any. */
    pending: (sectionId: string): string | undefined => entries.get(sectionId)?.html,
  };
};
