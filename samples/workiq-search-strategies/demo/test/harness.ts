// Builds the real app (real MCP client, real model client, real HTTP guards) wired to test doubles.
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, type AppConfig } from "../server/app.ts";
import { createChat } from "../server/model.ts";
import { parseProfiles } from "../server/scope.ts";
import { openWorkIQSession, type AuthProvider, type AuthState } from "../server/workiq.ts";
import { financeLibrary, startFakeModel, startFakeWorkIQ, tenantHost, type Scenario } from "./doubles.ts";

export const testToken = "test-token-ne-doit-jamais-sortir-123";
export const testModelKey = "model-key-ne-doit-jamais-sortir-456";
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));

export class FakeAuth implements AuthProvider {
  current: AuthState;
  constructor(signedIn = true) {
    this.current = signedIn ? { state: "signed-in", username: "testeur@example.com" } : { state: "signed-out" };
  }
  status() { return this.current; }
  async start() { this.current = { state: "pending", userCode: "TEST-CODE", verificationUri: "https://microsoft.com/devicelogin",
    expiresAt: new Date(Date.now() + 600_000).toISOString() }; return this.current; }
  async token() { if (this.current.state !== "signed-in") throw new Error("non connecté"); return testToken; }
  async signOut() { this.current = { state: "signed-out" }; }
}

export async function harness(options: { scenario?: Scenario; signedIn?: boolean; missingConfig?: boolean } = {}) {
  const workiq = await startFakeWorkIQ(options.scenario);
  const model = await startFakeModel(options.scenario);
  const logs: string[] = [];
  const config: AppConfig = {
    mode: "test-doubles",
    workiq: { missing: options.missingConfig ? ["WORKIQ_TENANT_ID", "WORKIQ_CLIENT_ID"] : [] },
    model: options.missingConfig ? { missing: ["MODEL_BASE_URL (HTTPS)", "MODEL_NAME", "MODEL_API_KEY"] } :
      { missing: [], name: "modele-double", host: new URL(model.baseUrl).host },
    scopes: { file: "profils de test", profiles: parseProfiles({ profiles: {
      "finance-docs": { urls: [financeLibrary] },
      "finance-site": { urls: [`${tenantHost}/sites/Finance`] },
    } }) },
  };
  const app = createApp({
    config,
    publicDir: join(root, "public"),
    auth: options.missingConfig ? undefined : new FakeAuth(options.signedIn ?? true),
    openSession: (token, signal) => openWorkIQSession(workiq.url, token, signal),
    chat: options.missingConfig ? undefined : createChat({ baseUrl: model.baseUrl, name: "modele-double", apiKey: testModelKey }),
    log: (line) => logs.push(line),
  });
  const port = await app.listen(0);
  const origin = `http://127.0.0.1:${port}`;
  let csrf = "";
  const request = async (path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const response = await fetch(`${origin}${path}`, {
      method: init.method ?? "GET",
      headers: { origin, "x-demo-csrf": csrf, ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, json: /^[{[]/u.test(text) ? JSON.parse(text) : undefined };
  };
  csrf = (await request("/api/status")).json.csrf;
  async function compare(prompt: string, profile = "finance-docs", lang: "fr" | "en" = "fr", maxSearches?: number) {
    const consent = await request("/api/consent", { method: "POST", body: { prompt, profile, unscopedSearch: true, modelProcessing: true } });
    if (consent.status !== 200) return { consent, started: undefined, run: undefined };
    const started = await request("/api/compare", { method: "POST", body: { prompt, profile, lang, consentId: consent.json.consentId, ...(maxSearches === undefined ? {} : { maxSearches }) } });
    let run = (await request("/api/runs/current")).json;
    for (let i = 0; run?.status === "running" && i < 200; i++) {
      await new Promise((r) => setTimeout(r, 25));
      run = (await request("/api/runs/current")).json;
    }
    return { consent, started, run };
  }
  return { app, port, origin, workiq, model, logs, request, compare,
    close: async () => { await app.close(); await workiq.close(); await model.close(); } };
}
