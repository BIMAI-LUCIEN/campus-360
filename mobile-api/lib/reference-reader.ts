import { readDailyLimit, reserveDailyAiCall } from './ai-quota-rules';
import { databasePool } from './database';
import { callLlm, isLlmConfigured } from './llm';
import { listReferences, readSourceReferences, type AskReference, type Owner } from './references';

// The model behind the reading of the references (module 46.8).

export const askReference = (userId: string): AskReference => (messages) =>
  callLlm(messages, { temperature: 0, maxTokens: 500, title: 'Campus 360 References', userId, timeoutMs: 30_000 });

/** After a reference source is added: never in the way of the upload, never beyond the daily AI limit. */
export const readReferencesQuietly = async (owner: Owner): Promise<void> => {
  try {
    if (!isLlmConfigured()) return;
    // A document without a citation style keeps its former behaviour.
    if (!(await listReferences(databasePool, owner)).style) return;
    if (!(await reserveDailyAiCall(databasePool, owner.userId, readDailyLimit(process.env)))) return;
    await readSourceReferences(databasePool, owner, askReference(owner.userId));
  } catch (error) {
    console.warn('[references] reading failed:', error instanceof Error ? error.message : error);
  }
};
