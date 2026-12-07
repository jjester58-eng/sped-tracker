import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

export type AIAssistantId =
  | "schedule"
  | "sped_progress"
  | "student_course_planning"
  | "district_intelligence";

export type AIAccessDecision = {
  allowed: boolean;
  districtId: string;
  schoolId?: string | null;
  reason?: string;
};

export type AIAuditEvent = {
  userId: string;
  districtId: string;
  schoolId: string | null;
  assistant: AIAssistantId;
  model: string;
  outcome: "success" | "denied" | "error";
  inputCharacters: number;
  outputCharacters: number;
  durationMs: number;
};

export type AIRequestContext = {
  user: User;
  supabase: SupabaseClient;
  districtId: string;
  schoolId: string | null;
  assistant: AIAssistantId;
};

type AccessResolver = (input: {
  user: User;
  supabase: SupabaseClient;
  districtId: string;
  schoolId?: string | null;
  assistant: AIAssistantId;
}) => Promise<AIAccessDecision>;

type CompletionInput = {
  context: AIRequestContext;
  model: string;
  system: string;
  userMessage: string;
  maxOutputTokens?: number;
  timeoutMs?: number;
  resolveAccess: AccessResolver;
  audit: (event: AIAuditEvent) => Promise<void>;
  checkRateLimit: (input: {
    userId: string;
    districtId: string;
    assistant: AIAssistantId;
  }) => Promise<boolean>;
};

export class AIServiceError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400,
    public readonly code: string = "AI_REQUEST_FAILED",
  ) {
    super(message);
    this.name = "AIServiceError";
  }
}

const MAX_INPUT_CHARACTERS = 12_000;
const MAX_SYSTEM_CHARACTERS = 6_000;
const MAX_OUTPUT_TOKENS = 1_200;
const DEFAULT_TIMEOUT_MS = 20_000;
const MAX_TIMEOUT_MS = 30_000;

function assertServerRuntime(): void {
  if (typeof window !== "undefined") {
    throw new AIServiceError("The AI service is server-only.", 500, "SERVER_ONLY");
  }
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new AIServiceError("AI service is not configured.", 503, "AI_NOT_CONFIGURED");
  return value;
}

function allowedModels(): Set<string> {
  return new Set(
    (process.env.AI_ALLOWED_MODELS ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
}

/**
 * Verifies the caller's Supabase access token. This client uses the public
 * publishable key and caller token so all subsequent database reads remain
 * subject to the caller's RLS policies. Never use a service-role key here.
 */
export async function createVerifiedAIContext(input: {
  authorizationHeader: string | null;
  districtId: string;
  schoolId?: string | null;
  assistant: AIAssistantId;
}): Promise<AIRequestContext> {
  assertServerRuntime();
  if (process.env.AI_GLOBAL_ENABLED !== "true") {
    throw new AIServiceError("AI features are currently disabled.", 503, "AI_DISABLED");
  }

  const match = input.authorizationHeader?.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) throw new AIServiceError("Authentication required.", 401, "UNAUTHENTICATED");

  const url = requiredEnv("NEXT_PUBLIC_SUPABASE_URL");
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!key) throw new AIServiceError("AI service is not configured.", 503, "AI_NOT_CONFIGURED");

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${match[1]}` } },
  });

  const { data, error } = await supabase.auth.getUser(match[1]);
  if (error || !data.user) {
    throw new AIServiceError("Authentication required.", 401, "UNAUTHENTICATED");
  }

  if (!input.districtId || input.districtId.length > 80) {
    throw new AIServiceError("A valid district scope is required.", 400, "INVALID_SCOPE");
  }

  return {
    user: data.user,
    supabase,
    districtId: input.districtId,
    schoolId: input.schoolId ?? null,
    assistant: input.assistant,
  };
}

/**
 * Shared, advisory-only completion. Authorization is deliberately supplied by
 * the route through a resolver and the district approval/rate-limit controls.
 * A missing/failed resolver must deny access.
 */
export async function runAICompletion(input: CompletionInput): Promise<string> {
  assertServerRuntime();
  const startedAt = Date.now();
  const { context } = input;
  const inputCharacters = input.system.length + input.userMessage.length;
  const baseAudit = {
    userId: context.user.id,
    districtId: context.districtId,
    schoolId: context.schoolId,
    assistant: context.assistant,
    model: input.model,
    inputCharacters,
  };

  if (process.env.AI_GLOBAL_ENABLED !== "true") {
    throw new AIServiceError("AI features are currently disabled.", 503, "AI_DISABLED");
  }
  if (!input.userMessage.trim() || input.userMessage.length > MAX_INPUT_CHARACTERS) {
    throw new AIServiceError("The request is empty or exceeds the allowed size.", 413, "INPUT_TOO_LARGE");
  }
  if (!input.system.trim() || input.system.length > MAX_SYSTEM_CHARACTERS) {
    throw new AIServiceError("The assistant instructions are invalid.", 400, "INVALID_PROMPT");
  }
  if (!allowedModels().has(input.model)) {
    throw new AIServiceError("This AI model is not approved for ElevatEd.", 400, "MODEL_NOT_ALLOWED");
  }

  let decision: AIAccessDecision;
  try {
    decision = await input.resolveAccess({
      user: context.user,
      supabase: context.supabase,
      districtId: context.districtId,
      schoolId: context.schoolId,
      assistant: context.assistant,
    });
  } catch {
    throw new AIServiceError("AI authorization could not be verified.", 503, "AUTHORIZATION_UNAVAILABLE");
  }

  if (
    !decision.allowed ||
    decision.districtId !== context.districtId ||
    (decision.schoolId ?? null) !== context.schoolId
  ) {
    await input.audit({
      ...baseAudit,
      outcome: "denied",
      outputCharacters: 0,
      durationMs: Date.now() - startedAt,
    });
    throw new AIServiceError("You are not authorized to use this assistant.", 403, "AI_ACCESS_DENIED");
  }

  let withinLimit = false;
  try {
    withinLimit = await input.checkRateLimit({
      userId: context.user.id,
      districtId: context.districtId,
      assistant: context.assistant,
    });
  } catch {
    throw new AIServiceError("AI usage limits could not be verified.", 503, "RATE_LIMIT_UNAVAILABLE");
  }
  if (!withinLimit) {
    throw new AIServiceError("AI usage limit reached. Try again later.", 429, "AI_RATE_LIMITED");
  }

  const timeoutMs = Math.min(Math.max(input.timeoutMs ?? DEFAULT_TIMEOUT_MS, 1_000), MAX_TIMEOUT_MS);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const apiKey = requiredEnv("AI_GATEWAY_API_KEY");
    const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
      body: JSON.stringify({
        model: input.model,
        messages: [
          { role: "system", content: input.system },
          { role: "user", content: input.userMessage },
        ],
        max_tokens: Math.min(Math.max(input.maxOutputTokens ?? 700, 1), MAX_OUTPUT_TOKENS),
        temperature: 0.2,
        providerOptions: { gateway: { zeroDataRetention: true, disallowPromptTraining: true } },
      }),
    });

    if (!response.ok) {
      // Do not relay provider response bodies; they can contain sensitive data.
      throw new AIServiceError("The AI provider could not complete the request.", 502, "AI_PROVIDER_ERROR");
    }

    const payload: unknown = await response.json();
    const content = (payload as {
      choices?: Array<{ message?: { content?: unknown } }>;
    })?.choices?.[0]?.message?.content;

    if (typeof content !== "string" || !content.trim() || content.length > 20_000) {
      throw new AIServiceError("The AI provider returned an invalid response.", 502, "AI_INVALID_RESPONSE");
    }

    await input.audit({
      ...baseAudit,
      outcome: "success",
      outputCharacters: content.length,
      durationMs: Date.now() - startedAt,
    });
    return content.trim();
  } catch (error) {
    if (error instanceof AIServiceError) {
      await input.audit?.({
        ...baseAudit,
        outcome: "error",
        outputCharacters: 0,
        durationMs: Date.now() - startedAt,
      });
      throw error;
    }
    await input.audit?.({
      ...baseAudit,
      outcome: "error",
      outputCharacters: 0,
      durationMs: Date.now() - startedAt,
    });
    throw new AIServiceError("The AI request failed or timed out.", 502, "AI_REQUEST_FAILED");
  } finally {
    clearTimeout(timeout);
  }
}
