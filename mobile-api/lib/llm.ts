// Minimal OpenRouter client for the drafting routes: tries the preferred model
// then the fallbacks, returns the first non-empty answer or null.

// Every AI feature runs on Claude Haiku 5.5 first; the others are fallbacks.
export const PRIMARY_MODEL = 'anthropic/claude-haiku-5.5';
// What the student paid for (report, thesis, application CV, jury) starts with
// Gemini Helium, within the limits of lib/premium.ts.
export const PREMIUM_MODEL = 'google/gemini-helium';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

export const DRAFTING_MODELS = [
  PRIMARY_MODEL,
  'openai/gpt-4o-mini',
  'google/gemini-2.5-flash-lite',
  'minimax/minimax-01',
];

// Models that read images (flyers, screenshots); the drafting list does not all do.
export const VISION_MODELS = [PRIMARY_MODEL, 'openai/gpt-4o-mini', 'google/gemini-2.5-flash'];

// CV, letter and offer reading. Every model here reads images too, so the list
// also serves the offer photos.
export const CV_MODELS = [PRIMARY_MODEL, 'openai/gpt-4o-mini', 'google/gemini-2.5-flash'];

// The preferred model (OPENROUTER_MODEL, else Haiku) followed by the fallbacks.
export const modelsToTry = (fallbacks: string[] = DRAFTING_MODELS): string[] =>
  Array.from(new Set([process.env.OPENROUTER_MODEL || PRIMARY_MODEL, ...fallbacks]));

/** Models for a text of the student's document: Helium first when it is a paid one. */
export const writingModels = (premium: boolean): string[] =>
  premium ? [PREMIUM_MODEL, ...modelsToTry()] : modelsToTry();

/** Same for a CV. */
export const cvModels = (premium: boolean): string[] => (premium ? [PREMIUM_MODEL, ...CV_MODELS] : CV_MODELS);

export type ReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
const EFFORTS: ReasoningEffort[] = ['low', 'medium', 'high', 'xhigh', 'max'];

// Claude reasoning effort, `high` unless OPENROUTER_REASONING_EFFORT says otherwise.
// Measured on a 250-word report section (2026-11-12): high 8.6 s, xhigh 18 s, max 60 s.
// Measured on CV Jury prompt (2026-11-27): high 26 s+, low 11.5 s.
export const reasoningEffort = (override?: ReasoningEffort): ReasoningEffort => {
  if (override && EFFORTS.includes(override)) return override;
  const value = process.env.OPENROUTER_REASONING_EFFORT?.trim().toLowerCase() as ReasoningEffort | undefined;
  return value && EFFORTS.includes(value) ? value : 'high';
};

// Thinking tokens come out of max_tokens on OpenRouter: without headroom a Claude
// model can spend the whole budget thinking and return an empty answer.
const THINKING_HEADROOM: Record<ReasoningEffort, number> = {
  low: 2_000,
  medium: 3_000,
  high: 6_000,
  xhigh: 16_000,
  max: 32_000,
};

// Effort of a model that thinks before it answers, null for the others. Helium always
// thinks and bills it at the output price: medium at most.
const effortFor = (model: string, effort?: ReasoningEffort): ReasoningEffort | null => {
  if (model.startsWith('anthropic/')) return reasoningEffort(effort);
  if (model === PREMIUM_MODEL) return effort === 'low' ? 'low' : 'medium';
  return null;
};

export const modelRequestOptions = (model: string, effort?: ReasoningEffort): Record<string, unknown> => {
  const chosen = effortFor(model, effort);
  return chosen ? { reasoning: { effort: chosen } } : {};
};

/** max_tokens for a request whose visible answer needs `answerTokens`. */
export const outputTokensFor = (model: string, answerTokens: number, effort?: ReasoningEffort): number => {
  const chosen = effortFor(model, effort);
  return chosen ? answerTokens + THINKING_HEADROOM[chosen] : answerTokens;
};

type Completion = {
  model?: string;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    cost?: number;
    prompt_tokens_details?: { cached_tokens?: number };
  };
};

type CostDatabase = { query: (sql: string, params: unknown[]) => Promise<unknown> };
let costDatabase: CostDatabase | null = null;
/** Where a script outside the API records its AI costs (scripts/index-catalog-pdfs.mjs). */
export const setCostDatabase = (db: CostDatabase): void => {
  costDatabase = db;
};

const recordCost = async (userId: string | undefined, feature: string, data: Completion): Promise<void> => {
  if (!data.usage) return;
  const db = costDatabase ?? (await import('./database')).databasePool;
  await db.query(
    `insert into public.app_ai_costs (user_id, feature, model, prompt_tokens, cached_tokens, completion_tokens, cost_usd)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [
      userId ?? null,
      feature,
      data.model ?? 'inconnu',
      data.usage.prompt_tokens ?? 0,
      data.usage.prompt_tokens_details?.cached_tokens ?? 0,
      data.usage.completion_tokens ?? 0,
      data.usage.cost ?? null,
    ],
  );
};

// Backup when the OpenRouter balance is empty (402): FreeModel, same request format,
// Claude Haiku 5.5 only. Off without FREEMODEL_API_KEY.
const FREEMODEL_URL = 'https://freemodel.in/v1/chat/completions';
export const BACKUP_MODEL = 'claude-haiku-5.5';

/** The same request for the backup: its model, and room for the thinking Claude does by itself. */
export const backupBody = (body: string): string => {
  const request = JSON.parse(body) as { max_tokens?: number; reasoning?: unknown };
  return JSON.stringify({
    ...request,
    model: BACKUP_MODEL,
    ...(request.reasoning
      ? {}
      : { reasoning: { effort: 'low' }, max_tokens: (request.max_tokens ?? 1_500) + THINKING_HEADROOM.low }),
  });
};

/** The backup's answer, or null: the caller then sees OpenRouter's refusal as before. */
const backupFetch = async (init: RequestInit & { headers: Record<string, string> }): Promise<Response | null> => {
  const apiKey = process.env.FREEMODEL_API_KEY?.trim();
  if (!apiKey || typeof init.body !== 'string') return null;
  try {
    const response = await fetch(FREEMODEL_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: backupBody(init.body),
      signal: init.signal,
    });
    if (response.ok) return response;
    console.error(`[llm] FreeModel backup refused, ${response.status}: ${(await response.text().catch(() => '')).slice(0, 200)}`);
  } catch (error) {
    console.error('[llm] FreeModel backup failed:', error instanceof Error ? error.message : String(error));
  }
  return null;
};

/**
 * The only door to OpenRouter: `fetch`, plus one row in app_ai_costs with the real price
 * of the answer. The feature is the title header. Recording never delays or fails the answer.
 */
export const openRouterFetch = async (
  userId: string | undefined,
  init: RequestInit & { headers: Record<string, string> },
): Promise<Response> => {
  let response = await fetch(OPENROUTER_URL, init);
  let backup = false;
  // A refusal must show in the logs: callers silently try the next model, so an empty
  // OpenRouter balance (402) would serve paid documents with a cheaper model unnoticed.
  if (!response.ok && typeof response.clone === 'function') {
    const detail = (await response.clone().text().catch(() => '')).slice(0, 200);
    console.error(`[llm] ${init.headers['X-Title'] ?? 'Campus 360'} refused, ${response.status}${response.status === 402 ? ' (OpenRouter credit too low)' : ''}: ${detail}`);
  }
  if (response.status === 402) {
    const answer = await backupFetch(init);
    if (answer) {
      response = answer;
      backup = true;
    }
  }
  if (response.ok && typeof response.clone === 'function') {
    const feature = init.headers['X-Title'] ?? init.headers['X-OpenRouter-Title'] ?? 'Campus 360';
    void response
      .clone()
      .json()
      .then((data: Completion) => recordCost(userId, feature, backup ? { ...data, model: `freemodel/${BACKUP_MODEL}` } : data))
      .catch((error) => console.warn('[llm] cost not recorded:', error instanceof Error ? error.message : String(error)));
  }
  return response;
};

export type LlmContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export type LlmMessage = { role: 'system' | 'user' | 'assistant'; content: string | LlmContentPart[] };

export type LlmOptions = {
  temperature?: number;
  maxTokens?: number;
  title?: string;
  timeoutMs?: number;
  effort?: ReasoningEffort;
  /** Whose request it is, for the cost log. */
  userId?: string;
  /** Replaces the drafting models, e.g. VISION_MODELS for a message with images. */
  models?: string[];
};

export const isLlmConfigured = (): boolean => Boolean(process.env.OPENROUTER_API_KEY);

export const callLlm = async (messages: LlmMessage[], options: LlmOptions = {}): Promise<string | null> => {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) return null;
  const models = options.models ?? modelsToTry();
  for (const model of models) {
    try {
      const response = await openRouterFetch(options.userId, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': process.env.BETTER_AUTH_URL ?? 'https://api.campus360b.site',
          'X-Title': options.title ?? 'Campus 360 Writing',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: options.temperature ?? 0.5,
          max_tokens: outputTokensFor(model, options.maxTokens ?? 1500, options.effort),
          ...modelRequestOptions(model, options.effort),
        }),
        signal: AbortSignal.timeout(options.timeoutMs ?? 60_000),
      });
      if (!response.ok) continue;
      const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const content = data.choices?.[0]?.message?.content?.trim();
      if (content) return content;
    } catch (error) {
      // try the next model
      console.warn(`[llm] ${model} failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return null;
};

// The rewrite function expected by `polishAiTics`.
export const llmRewriteFor = (userId: string, premium = false) => (prompt: string) =>
  callLlm([{ role: 'user', content: prompt }], {
    temperature: 0.2,
    maxTokens: 2500,
    title: 'Campus 360 Proofreading',
    userId,
    models: writingModels(premium),
  });
