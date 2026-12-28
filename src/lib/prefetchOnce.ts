/**
 * A request started before its screen opens (finger or mouse on the button). The screen takes the
 * running answer instead of asking again. Used once, and only while recent: a refresh always asks.
 */
export function prefetchOnce<T>(load: () => Promise<T>, maxAgeMs = 10_000) {
  let started: { at: number; answer: Promise<T> } | null = null;
  const recent = () => (started && Date.now() - started.at < maxAgeMs ? started : null);
  return {
    start(): void {
      if (recent()) return;
      const answer = load();
      answer.catch(() => undefined); // The screen reports the error, if it opens.
      started = { at: Date.now(), answer };
    },
    /** The answer already on its way, or a new request. */
    take(): Promise<T> {
      const ready = recent();
      started = null;
      return ready ? ready.answer : load();
    },
    drop(): void {
      started = null;
    },
  };
}
