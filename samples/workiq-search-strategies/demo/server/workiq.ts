// Allow lists and sign-in adapted from microsoft/enterprise-copilot-solutions,
// samples/workiq-scoped-retrieval/src/workiq.ts (MIT License).
import { PublicClientApplication, type AccountInfo, type DeviceCodeRequest } from "@azure/msal-node";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export const WORKIQ_MCP_URL = "https://workiq.svc.cloud.microsoft/mcp";
const resource = "api://workiq.svc.cloud.microsoft";
const permissions = [`${resource}/WorkIQAgent.Ask`, `${resource}/WorkIQ.Read`];
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

// Read-only document workflow only. Work IQ also exposes write tools; they are never called.
export const allowedTools = ["retrieve", "call_function"] as const;
export const allowedFunctions = ["/sharepoint/get_site_key", "/sharepoint/semantic_search",
  "/sharepoint/get_table_of_contents", "/sharepoint/get_document_pages"] as const;

/** Refuses (never rewrites) calls outside the allow lists. */
export function checkToolCall(name: string, args: Record<string, unknown>): void {
  if (!(allowedTools as readonly string[]).includes(name)) {
    throw new Error(`Tool ${name} is not available. Use: ${allowedTools.join(", ")}`);
  }
  if (name !== "call_function") return;
  if (!(allowedFunctions as readonly unknown[]).includes(args.functionUrl)) {
    throw new Error(`call_function only allows these functionUrl values: ${allowedFunctions.join(", ")}`);
  }
}

/** Exactly what went over the MCP transport and what came back. Kept in memory only. */
export interface TransportCall {
  tool: string;
  request: { name: string; arguments: Record<string, unknown> };
  startedAt: string;
  durationMs?: number;
  response?: unknown;
  isError?: boolean;
  error?: string;
}

export interface ToolInfo { name: string; description?: string; inputSchema: unknown }

export interface WorkIQSession {
  /** Allow-listed tools as Work IQ describes them (name, description, input schema), for the agent path. */
  tools: ToolInfo[];
  call(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<{ data: unknown; trace: TransportCall }>;
  close(): Promise<void>;
}

export class ToolCallError extends Error {
  readonly trace: TransportCall;
  constructor(message: string, trace: TransportCall) {
    super(message);
    this.trace = trace;
  }
}

const parseText = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/** `[{ type: "text", text }]` blocks, each parsed as JSON when possible; one block yields its value, several an array. */
function textBlocks(blocks: unknown): unknown {
  if (!Array.isArray(blocks) || blocks.length === 0) return undefined;
  const texts = blocks.map((block) => (block as { type?: string; text?: unknown }).type === "text" &&
    typeof (block as { text?: unknown }).text === "string" ? (block as { text: string }).text : undefined);
  if (texts.some((text) => text === undefined)) return undefined;
  const values = (texts as string[]).map(parseText);
  return values.length === 1 ? values[0] : values;
}

/**
 * Structured content when present, otherwise the JSON (or plain text) in the text blocks.
 * call_function wraps its payload as `structuredContent: { statusCode, data: [{ type: "text", text: "<JSON>" }], ... }`;
 * that payload is unwrapped. The raw response (including `@workiq.untrustedContent`) stays in the trace.
 */
export function resultData(result: { content?: unknown; structuredContent?: unknown }): unknown {
  const structured = result.structuredContent;
  if (structured !== undefined) {
    const inner = structured && typeof structured === "object" ? textBlocks((structured as { data?: unknown }).data) : undefined;
    return inner ?? structured;
  }
  const text = Array.isArray(result.content) ?
    result.content.map((block) => (block as { type?: string; text?: string }).type === "text" ?
      (block as { text?: string }).text ?? "" : "").join("") : "";
  return parseText(text);
}

export function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gu, "Bearer [masqué]").slice(0, 500);
}

/** Connects to a Work IQ MCP endpoint with a delegated token and checks that the allow-listed tools exist. */
export async function openWorkIQSession(url: URL, token: string, signal: AbortSignal,
  fetchImpl?: typeof fetch): Promise<WorkIQSession> {
  const client = new Client({ name: "workiq-live-demo", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  });
  await client.connect(transport, { signal, timeout: 60_000 });
  let selected: ToolInfo[];
  try {
    const { tools } = await client.listTools(undefined, { signal, timeout: 60_000 });
    const missing = allowedTools.filter((name) => !tools.some((tool) => tool.name === name));
    if (missing.length) throw new Error(`Work IQ did not expose required tool(s): ${missing.join(", ")}`);
    // Only the allow-listed tools; the model never sees the others (write tools included).
    selected = tools.filter((tool) => (allowedTools as readonly string[]).includes(tool.name))
      .map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema }));
  } catch (error) {
    await client.close();
    throw error;
  }
  return {
    tools: selected,
    async call(name, args, callSignal) {
      checkToolCall(name, args);
      const trace: TransportCall = { tool: name, request: { name, arguments: structuredClone(args) },
        startedAt: new Date().toISOString() };
      const started = performance.now();
      try {
        const result = await client.callTool({ name, arguments: args }, undefined, { signal: callSignal, timeout: 120_000 });
        trace.durationMs = Math.round(performance.now() - started);
        trace.response = result;
        const statusCode = (result.structuredContent as { statusCode?: unknown } | undefined)?.statusCode;
        trace.isError = result.isError === true || (typeof statusCode === "number" && statusCode >= 400);
        const data = resultData(result as { content?: unknown; structuredContent?: unknown });
        if (trace.isError) throw new ToolCallError(`Work IQ ${name} a renvoyé une erreur : ${
          typeof data === "string" ? data.slice(0, 300) : JSON.stringify(data).slice(0, 300)}`, trace);
        return { data, trace };
      } catch (error) {
        trace.durationMs ??= Math.round(performance.now() - started);
        trace.error ??= errorMessage(error);
        if (error instanceof ToolCallError) throw error;
        throw new ToolCallError(trace.error, trace);
      }
    },
    close: () => client.close(),
  };
}

export type AuthState =
  | { state: "signed-out"; error?: string }
  | { state: "pending"; userCode: string; verificationUri: string; expiresAt: string }
  | { state: "signed-in"; username: string };

export interface AuthProvider {
  status(): AuthState;
  start(): Promise<AuthState>;
  token(): Promise<string>;
  signOut(): Promise<void>;
}

/** Device-code sign-in against an existing delegated public-client app. Tokens stay in this process's memory. */
export class DeviceCodeAuth implements AuthProvider {
  private readonly app: PublicClientApplication;
  private readonly tenant: string;
  private account: AccountInfo | undefined;
  private current: AuthState = { state: "signed-out" };
  private request: DeviceCodeRequest | undefined;

  constructor(tenant: string, clientId: string) {
    this.tenant = tenant;
    this.app = new PublicClientApplication({
      auth: { clientId, authority: `https://login.microsoftonline.com/${tenant}` },
      system: { loggerOptions: { piiLoggingEnabled: false, loggerCallback: () => undefined } },
    });
  }

  status(): AuthState {
    return this.current;
  }

  async start(): Promise<AuthState> {
    if (this.current.state !== "signed-out") return this.current;
    let announce!: (state: AuthState) => void;
    const announced = new Promise<AuthState>((resolve) => { announce = resolve; });
    const request: DeviceCodeRequest = {
      scopes: permissions, timeout: 900, cancel: false,
      deviceCodeCallback: (response) => {
        this.current = { state: "pending", userCode: response.userCode, verificationUri: response.verificationUri,
          expiresAt: new Date(Date.now() + response.expiresIn * 1000).toISOString() };
        announce(this.current);
      },
    };
    this.request = request;
    this.app.acquireTokenByDeviceCode(request).then((result) => {
      if (!result?.account || result.account.tenantId.toLowerCase() !== this.tenant.toLowerCase()) {
        throw new Error("La connexion n'a pas renvoyé de compte du tenant configuré");
      }
      this.account = result.account;
      this.current = { state: "signed-in", username: result.account.username };
    }).catch((error: unknown) => {
      this.current = { state: "signed-out", error: request.cancel ? undefined : errorMessage(error) };
      announce(this.current);
    }).finally(() => { if (this.request === request) this.request = undefined; });
    return announced;
  }

  async token(): Promise<string> {
    if (!this.account) throw new Error("Connexion Microsoft 365 requise");
    return (await this.app.acquireTokenSilent({ account: this.account, scopes: permissions })).accessToken;
  }

  async signOut(): Promise<void> {
    if (this.request) this.request.cancel = true;
    for (const account of await this.app.getTokenCache().getAllAccounts()) {
      await this.app.getTokenCache().removeAccount(account);
    }
    this.account = undefined;
    this.current = { state: "signed-out" };
  }
}
