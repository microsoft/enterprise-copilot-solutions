import { homedir } from "node:os";
import { join } from "node:path";
import { PublicClientApplication, type DeviceCodeRequest, type ICachePlugin } from "@azure/msal-node";
import { MCPAdapter } from "@langchain/mcp-adapters";

const resource = "api://workiq.svc.cloud.microsoft";
const permissions = [`${resource}/WorkIQAgent.Ask`, `${resource}/WorkIQ.Read`];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

// Only the tools this workflow needs. Work IQ also exposes write tools (create_entity, update_entity,
// delete_entity, do_action) and others; the model never sees them.
export const allowedTools = ["retrieve", "call_function"] as const;

// call_function is a gateway to many Work IQ operations, so allow-list the functions behind it too.
export const allowedFunctions = ["/sharepoint/get_site_key", "/sharepoint/semantic_search",
  "/sharepoint/get_table_of_contents", "/sharepoint/get_document_pages"] as const;

/** beforeToolCall hook: refuses (never rewrites) calls outside the allow lists. */
export function checkToolCall(request: { name: string; args: unknown }): void {
  if (!(allowedTools as readonly string[]).includes(request.name)) {
    throw new Error(`Tool ${request.name} is not available. Use: ${allowedTools.join(", ")}`);
  }
  if (request.name !== "call_function") return;
  const functionUrl = (request.args as { functionUrl?: unknown } | undefined)?.functionUrl;
  if (!(allowedFunctions as readonly unknown[]).includes(functionUrl)) {
    throw new Error(`call_function only allows these functionUrl values: ${allowedFunctions.join(", ")}`);
  }
}

export function selectTools<T extends { name: string }>(tools: T[]): T[] {
  const selected = tools.filter((tool) => (allowedTools as readonly string[]).includes(tool.name));
  const missing = allowedTools.filter((name) => !selected.some((tool) => tool.name === name));
  if (missing.length) throw new Error(`Work IQ did not expose required tool(s): ${missing.join(", ")}`);
  return selected;
}

/**
 * afterToolCall hook: Work IQ returns its results as MCP structuredContent, which the adapter keeps as an artifact
 * the model never sees. When the text content is empty, show the model that structured result as JSON, unchanged.
 */
export function structuredAsText(request: { result: [unknown, unknown[]] }): { result: [string, unknown[]] } | undefined {
  const [content, artifacts] = request.result;
  const empty = content === "" || (Array.isArray(content) && content.every((block) => !(block as { text?: string }).text));
  const structured = artifacts.find((a) => (a as { type?: string }).type === "mcp_structured_content") as { data?: unknown } | undefined;
  if (!empty || structured?.data === undefined) return;
  return { result: [JSON.stringify(structured.data), artifacts] };
}

export function authSettings(env: NodeJS.ProcessEnv) {
  const tenant = env.WORKIQ_TENANT_ID ?? "";
  const clientId = env.WORKIQ_CLIENT_ID ?? "";
  if (!uuid.test(tenant) || !uuid.test(clientId)) {
    throw new Error("Set WORKIQ_TENANT_ID and WORKIQ_CLIENT_ID to your tenant and an existing delegated public-client app. No app is created.");
  }
  const cachePath = env.WORKIQ_TOKEN_CACHE || join(homedir(), ".workiq-scoped-retrieval", tenant, `${clientId}.json`);
  return { tenant, clientId, cachePath };
}

export async function secureCache(settings: ReturnType<typeof authSettings>): Promise<ICachePlugin | undefined> {
  try {
    const packageName = "@azure/msal-node-extensions";
    const { DataProtectionScope, PersistenceCachePlugin, PersistenceCreator } = await import(packageName);
    const persistence = await PersistenceCreator.createPersistence({
      cachePath: settings.cachePath, dataProtectionScope: DataProtectionScope.CurrentUser,
      serviceName: "workiq-scoped-retrieval", accountName: `${settings.tenant}/${settings.clientId}`,
      usePlaintextFileOnLinux: false,
    });
    return new PersistenceCachePlugin(persistence);
  } catch (error) {
    const reason = error instanceof Error && "code" in error && typeof error.code === "string" ?
      error.code : error instanceof Error ? error.name : "unknown error";
    console.warn(
      `Secure token cache unavailable (${reason}); using an in-memory cache for this run. ` +
      "Check the MSAL extensions installation, OS credential store, and cache path.",
    );
    return undefined;
  }
}

async function signIn(settings: ReturnType<typeof authSettings>, signal: AbortSignal): Promise<string> {
  const app = new PublicClientApplication({
    auth: { clientId: settings.clientId, authority: `https://login.microsoftonline.com/${settings.tenant}` },
    cache: { cachePlugin: await secureCache(settings) },
    system: { loggerOptions: { piiLoggingEnabled: false, loggerCallback: () => undefined } },
  });
  const account = (await app.getTokenCache().getAllAccounts())
    .find((candidate) => candidate.tenantId.toLowerCase() === settings.tenant.toLowerCase());
  if (account) {
    try {
      return (await app.acquireTokenSilent({ account, scopes: permissions })).accessToken;
    } catch {
      // Expired or revoked cache entries fall through to device-code sign-in.
    }
  }
  const request: DeviceCodeRequest = {
    scopes: permissions, timeout: 180, cancel: false,
    deviceCodeCallback: (response) => process.stderr.write(`${response.message}\n`),
  };
  const abort = () => { request.cancel = true; };
  signal.addEventListener("abort", abort, { once: true });
  try {
    const token = await app.acquireTokenByDeviceCode(request);
    if (!token) throw new Error("Sign-in did not return a token");
    return token.accessToken;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

/** Signs in, connects to the Work IQ MCP server and returns only the allow-listed tools. */
export async function connectWorkIQ(settings: ReturnType<typeof authSettings>, signal: AbortSignal) {
  const token = await signIn(settings, signal);
  signal.throwIfAborted();
  const adapter = new MCPAdapter({
    servers: { workiq: { url: "https://workiq.svc.cloud.microsoft/mcp", headers: { Authorization: `Bearer ${token}` } } },
    defaultToolTimeout: 120_000,
    prefixToolNameWithServerName: false,
    beforeToolCall: (request) => checkToolCall(request),
    afterToolCall: (request) => structuredAsText(request as unknown as { result: [unknown, unknown[]] }) as never,
  });
  try {
    return { tools: selectTools(await adapter.listTools()), close: () => adapter.close() };
  } catch (error) {
    await adapter.close();
    throw error;
  }
}
