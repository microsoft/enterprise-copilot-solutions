import { errorMessage } from "./workiq.ts";

export interface ModelConfig {
  baseUrl: string;
  name: string;
  apiKey: string;
}

export interface ToolCall { id: string; type: "function"; function: { name: string; arguments: string } }

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  /** `output`: the Responses output items as received (function calls, reasoning), replayed as-is on the next turn. */
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[]; output?: unknown[] }
  | { role: "tool"; tool_call_id: string; content: string };

/** OpenAI function tool, built from the MCP tool's own name, description and input schema. */
export interface ToolSpec { type: "function"; function: { name: string; description?: string; parameters: unknown } }

/** Responses API input items for a conversation: messages, the model's own output items, and function_call_output. */
export function toInput(messages: ChatMessage[]): unknown[] {
  return messages.flatMap((m): unknown[] => {
    if (m.role === "tool") return [{ type: "function_call_output", call_id: m.tool_call_id, output: m.content }];
    if (m.role === "assistant") {
      if (m.output) return m.output;
      return [...(m.content ? [{ role: "assistant", content: m.content }] : []),
        ...(m.tool_calls ?? []).map((c) => ({ type: "function_call", call_id: c.id, name: c.function.name, arguments: c.function.arguments }))];
    }
    return [{ role: m.role, content: m.content }];
  });
}

/**
 * Characters of the input actually sent: message texts, function calls (name + arguments) and function outputs.
 * Tool schemas and opaque reasoning items are not counted.
 */
export function inputChars(input: unknown[]): number {
  let n = 0;
  for (const item of input as Record<string, unknown>[]) {
    if (typeof item.content === "string") n += item.content.length;
    else if (Array.isArray(item.content)) for (const part of item.content as { text?: unknown }[]) n += typeof part.text === "string" ? part.text.length : 0;
    if (item.type === "function_call") n += String(item.name ?? "").length + String(item.arguments ?? "").length;
    if (item.type === "function_call_output") n += String(item.output ?? "").length;
  }
  return n;
}

export const messageChars = (messages: ChatMessage[]) => inputChars(toInput(messages));

/** Breakdown of the characters one request transmits (see SentChars). */
export function sentChars(messages: ChatMessage[], tools: ResponseTool[] | undefined, options: ChatOptions = {}): SentChars {
  const schemas = tools?.length ? JSON.stringify(tools).length : 0;
  const seen = Math.min(options.seen ?? 0, messages.length);
  const chained = !!options.previousResponseId && seen > 0;
  const chars = (list: ChatMessage[]) => inputChars(toInput(list));
  const system = messages[0]?.role === "system" ? messages[0] : undefined;
  const start = system ? 1 : 0;
  const base = schemas + (system && (!chained || seen === 0) ? system.content.length : 0);
  const history = chained ? 0 : chars(messages.slice(start, Math.max(start, seen)));
  const fresh = chars(messages.slice(Math.max(start, seen)));
  return { base, history, fresh, total: base + history + fresh, chained };
}

/** Responses function tool. */
export interface ResponseTool { type: "function"; name: string; description?: string; parameters: unknown }

/** Token usage reported by the API for one call (input includes cached tokens). */
export interface Usage { input: number; cached: number; output: number; reasoning: number }

/**
 * Characters of one request: fixed base (system instructions when sent, plus tool schemas), history resent from
 * earlier turns (replay only), and new content (prompt or tool results since the previous call).
 */
export interface SentChars { base: number; history: number; fresh: number; total: number; chained: boolean }

/** `previousResponseId`: chain on the stored response and send only the messages from index `seen` on. */
export interface ChatOptions { previousResponseId?: string; seen?: number }

/** Request body as sent (headers, including the key, are never recorded) and the provider response. */
export interface ModelCall {
  endpoint: string;
  request: { model: string; input: unknown[]; tools?: ResponseTool[]; previous_response_id?: string };
  sent?: SentChars;
  usage?: Usage;
  responseId?: string;
  /** Reasoning effort applied by the deployment, as reported in the response (none is set by this app). */
  effort?: string;
  startedAt: string;
  durationMs?: number;
  status?: number;
  response?: unknown;
  error?: string;
}

export class ModelError extends Error {
  readonly trace: ModelCall;
  constructor(message: string, trace: ModelCall) {
    super(message);
    this.trace = trace;
  }
}

export type ChatFn = (messages: ChatMessage[], signal: AbortSignal, tools?: ToolSpec[], options?: ChatOptions) =>
  Promise<{ text: string; toolCalls: ToolCall[]; output: unknown[]; trace: ModelCall }>;

/**
 * OpenAI Responses API (Azure OpenAI v1: https://<resource>/openai/v1/responses), for the three paths.
 * Chat completions rejects function tools with reasoning on some deployments; Responses accepts both, so every path
 * keeps the deployment's reasoning effort (none is set here) and the same endpoint.
 */
export function createChat(config: ModelConfig, fetchImpl: typeof fetch = fetch): ChatFn {
  const endpoint = `${config.baseUrl.replace(/\/$/u, "")}/responses`;
  const azure = /\.(openai\.azure\.com|services\.ai\.azure\.com|cognitiveservices\.azure\.com)$/u.test(new URL(endpoint).hostname);
  return async (messages, signal, tools, options = {}) => {
    const responseTools = tools?.length ? tools.map((t): ResponseTool => ({ type: "function", name: t.function.name,
      ...(t.function.description ? { description: t.function.description } : {}), parameters: t.function.parameters })) : undefined;
    const sent = sentChars(messages, responseTools, options);
    const chained = sent.chained;
    const body = { model: config.name, ...(chained ? { previous_response_id: options.previousResponseId } : {}),
      input: toInput(chained ? messages.slice(options.seen) : messages), ...(responseTools ? { tools: responseTools } : {}) };
    const trace: ModelCall = { endpoint, request: structuredClone(body), sent, startedAt: new Date().toISOString() };
    const started = performance.now();
    try {
      const response = await fetchImpl(endpoint, {
        method: "POST", signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]), redirect: "error",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.apiKey}`,
          ...(azure ? { "api-key": config.apiKey } : {}) },
        body: JSON.stringify(body),
      });
      trace.status = response.status;
      const text = await response.text();
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // Keep the text as received.
      }
      trace.response = parsed;
      trace.durationMs = Math.round(performance.now() - started);
      if (!response.ok) {
        const detail = (parsed as { error?: { code?: string; message?: string } })?.error;
        const unsupported = response.status === 404 || response.status === 405
          ? " — ce déploiement ne semble pas prendre en charge l'API Responses (/v1/responses) / this deployment does not seem to support the Responses API" : "";
        throw new ModelError(`Le modèle a répondu HTTP ${response.status}${detail?.code ? ` (${detail.code})` : ""}${
          detail?.message ? ` : ${String(detail.message).slice(0, 300)}` : ""}${unsupported}`, trace);
      }
      const result = parsed as { id?: string; usage?: { input_tokens?: number; output_tokens?: number;
        input_tokens_details?: { cached_tokens?: number }; output_tokens_details?: { reasoning_tokens?: number } }; status?: string; incomplete_details?: { reason?: string }; reasoning?: { effort?: string };
        output?: { type?: string; call_id?: string; name?: string; arguments?: string; content?: { type?: string; text?: string }[] }[] };
      if (typeof result?.reasoning?.effort === "string") trace.effort = result.reasoning.effort;
      if (typeof result?.id === "string") trace.responseId = result.id;
      if (result?.usage) trace.usage = { input: result.usage.input_tokens ?? 0, cached: result.usage.input_tokens_details?.cached_tokens ?? 0,
        output: result.usage.output_tokens ?? 0, reasoning: result.usage.output_tokens_details?.reasoning_tokens ?? 0 };
      if (result?.status && result.status !== "completed") {
        throw new ModelError(`Réponse du modèle incomplète (${result.status}${result.incomplete_details?.reason ? ` : ${result.incomplete_details.reason}` : ""})`, trace);
      }
      const output = Array.isArray(result?.output) ? result.output : [];
      const answer = output.filter((o) => o.type === "message").flatMap((o) => o.content ?? [])
        .filter((p) => p.type === "output_text" && typeof p.text === "string").map((p) => p.text).join("");
      const toolCalls: ToolCall[] = tools?.length ? output.filter((o) => o.type === "function_call" && o.call_id && o.name)
        .map((o) => ({ id: o.call_id!, type: "function", function: { name: o.name!, arguments: o.arguments ?? "{}" } })) : [];
      if (toolCalls.length) return { text: answer, toolCalls, output, trace };
      if (!answer.trim()) throw new ModelError("Le modèle n'a pas renvoyé de texte", trace);
      return { text: answer, toolCalls: [], output, trace };
    } catch (error) {
      trace.durationMs ??= Math.round(performance.now() - started);
      trace.error = errorMessage(error).replaceAll(config.apiKey, "[masqué]");
      if (error instanceof ModelError) throw error;
      throw new ModelError(trace.error, trace);
    }
  };
}
