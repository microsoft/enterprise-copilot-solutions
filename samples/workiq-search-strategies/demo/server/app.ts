import { createHash, randomBytes, randomUUID } from "node:crypto";
import { searchLimits } from "./agent.ts";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import type { ChatFn } from "./model.ts";
import { runComparison, type Comparison, type PathRun } from "./pipeline.ts";
import { metricsExport, runMetrics, type RunMetrics } from "./metrics.ts";
import type { Lang } from "./i18n.ts";
import type { Scope } from "./scope.ts";
import { loadUseCases, type UseCase } from "./usecase.ts";
import { errorMessage, type AuthProvider, type WorkIQSession } from "./workiq.ts";

export interface AppConfig {
  mode: "live" | "test-doubles";
  workiq: { missing: string[] };
  model: { missing: string[]; name?: string; host?: string };
  scopes: { file: string; profiles: Scope[]; error?: string };
}

export interface AppDeps {
  config: AppConfig;
  auth?: AuthProvider;
  openSession?: (token: string, signal: AbortSignal) => Promise<WorkIQSession>;
  chat?: ChatFn;
  publicDir: string;
  useCases?: UseCase[];
  log?: (line: string) => void;
}

const statics: Record<string, [string, string]> = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/app.css": ["app.css", "text/css; charset=utf-8"],
  "/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/fluent.js": ["fluent.js", "text/javascript; charset=utf-8"],
  "/LICENSES.txt": ["LICENSES.txt", "text/plain; charset=utf-8"],
};

class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const maxBody = 16 * 1024;
const consentTtlMs = 5 * 60_000;

export function validatePrompt(value: unknown): string {
  if (typeof value !== "string") throw new HttpError(400, "invalid_prompt", "Le prompt doit être un texte");
  const prompt = value.replace(/\r\n?/gu, "\n").trim();
  if (prompt.length < 3 || prompt.length > 1000) {
    throw new HttpError(400, "invalid_prompt", "Le prompt doit contenir entre 3 et 1000 caractères");
  }
  if (/[\u0000-\u0008\u000b-\u001f\u007f]/u.test(prompt)) {
    throw new HttpError(400, "invalid_prompt", "Le prompt contient des caractères de contrôle");
  }
  return prompt;
}

const digest = (prompt: string, profile: string) => createHash("sha256").update(`${profile}\n${prompt}`).digest("hex");

function inlineHash(html: string, tag: "script" | "style"): string {
  const match = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "u").exec(html);
  if (!match) throw new Error(`index.html must contain the inline theme ${tag}`);
  // The HTML parser normalizes CRLF to LF before CSP hashing.
  return `'sha256-${createHash("sha256").update(match[1]!.replace(/\r\n?/gu, "\n")).digest("base64")}'`;
}

export function createApp(deps: AppDeps) {
  const { config } = deps;
  const log = deps.log ?? ((line: string) => console.log(line));
  const csrf = randomBytes(24).toString("base64url");
  const consents = new Map<string, { hash: string; expires: number }>();
  let current: Comparison | undefined;
  /** Content-free measures of every finished run of this server session (memory only, latest 500). */
  const metrics: RunMetrics[] = [];
  let controller: AbortController | undefined;
  const indexHtml = readFileSync(join(deps.publicDir, "index.html"), "utf8");
  const csp = [`default-src 'none'`, `script-src 'self' ${inlineHash(indexHtml, "script")}`,
    `style-src 'self' ${inlineHash(indexHtml, "style")}`,
    `img-src 'self' data:`, `connect-src 'self'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors 'none'`].join("; ");

  const ready = () => config.workiq.missing.length === 0 && config.model.missing.length === 0 &&
    !config.scopes.error && config.scopes.profiles.length > 0 && !!deps.auth && !!deps.openSession && !!deps.chat;

  function status() {
    return {
      mode: config.mode, csrf,
      config: {
        workiq: { ok: config.workiq.missing.length === 0, missing: config.workiq.missing, endpoint: "Work IQ MCP" },
        model: { ok: config.model.missing.length === 0, missing: config.model.missing, name: config.model.name, host: config.model.host },
        scopes: { ok: !config.scopes.error && config.scopes.profiles.length > 0, file: config.scopes.file,
          error: config.scopes.error, profiles: config.scopes.profiles },
      },
      auth: deps.auth?.status() ?? { state: "signed-out", error: "Configuration Entra manquante" },
      ready: ready(),
      run: current ? { id: current.id, status: current.status } : null,
    };
  }

  function headers(res: ServerResponse, type: string) {
    res.setHeader("Content-Type", type);
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Cache-Control", "no-store");
  }

  function send(res: ServerResponse, code: number, body: unknown) {
    headers(res, "application/json; charset=utf-8");
    res.writeHead(code);
    res.end(JSON.stringify(body));
  }

  async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
    if (!/^application\/json\b/iu.test(req.headers["content-type"] ?? "")) {
      throw new HttpError(415, "content_type", "JSON attendu");
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      size += (chunk as Buffer).length;
      if (size > maxBody) throw new HttpError(413, "too_large", "Requête trop volumineuse");
      chunks.push(chunk as Buffer);
    }
    try {
      const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
      return parsed as Record<string, unknown>;
    } catch {
      throw new HttpError(400, "invalid_json", "JSON invalide");
    }
  }

  function guard(req: IncomingMessage, port: number) {
    const allowedHosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!allowedHosts.includes(req.headers.host ?? "")) throw new HttpError(421, "host", "Hôte refusé");
    const site = req.headers["sec-fetch-site"];
    // A top-level GET navigation (address bar, host app webview) may be cross-site; APIs and assets stay same-origin.
    const topLevelPage = (req.method === "GET" || req.method === "HEAD") && req.headers["sec-fetch-mode"] === "navigate"
      && req.headers["sec-fetch-dest"] === "document" && (req.url === "/" || req.url?.startsWith("/?"));
    if (site && !topLevelPage && !["same-origin", "none"].includes(String(site))) throw new HttpError(403, "cross_site", "Requête intersite refusée");
    if (req.method !== "GET" && req.method !== "HEAD") {
      const origin = req.headers.origin;
      if (!origin || !allowedHosts.map((host) => `http://${host}`).includes(origin)) {
        throw new HttpError(403, "origin", "Origine refusée");
      }
      if (req.headers["x-demo-csrf"] !== csrf) throw new HttpError(403, "csrf", "Jeton anti-CSRF invalide");
    }
  }

  function profileOf(value: unknown): Scope {
    const profile = config.scopes.profiles.find((scope) => scope.name === value);
    if (!profile) throw new HttpError(400, "invalid_profile", "Profil SharePoint inconnu");
    return profile;
  }

  function requireReady() {
    if (!ready()) {
      const missing = [...config.workiq.missing, ...config.model.missing, ...(config.scopes.error ? [config.scopes.error] : [])];
      throw new HttpError(503, "not_configured", `Configuration incomplète : ${missing.join(", ") || "profils SharePoint"}`);
    }
    if (deps.auth!.status().state !== "signed-in") {
      throw new HttpError(401, "signed_out", "Connectez-vous à Microsoft 365 avant de lancer une comparaison");
    }
  }

  const useCases = deps.useCases ?? loadUseCases(join(deps.publicDir, "..", "usecase"));
  // Path B's system prompt is the skill of the sibling sample samples/workiq-scoped-retrieval, read in place (not copied).
  const skill = readFileSync(join(deps.publicDir, "..", "..", "..", "workiq-scoped-retrieval", "skills",
    "workiq-sharepoint-retrieval", "SKILL.md"), "utf8").replace(/\r\n/gu, "\n");

  const emptyPath = (): PathRun => ({ status: "running", steps: [], sources: [], contextChars: 0, llmChars: 0, llmCalls: 0 });

  async function route(req: IncomingMessage, res: ServerResponse, port: number) {
    guard(req, port);
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    if (req.method === "GET" && statics[url.pathname]) {
      const [file, type] = statics[url.pathname]!;
      headers(res, type);
      res.setHeader("Cache-Control", "no-cache");
      res.writeHead(200);
      res.end(file === "index.html" ? indexHtml : readFileSync(join(deps.publicDir, file)));
      return;
    }
    if (req.method === "GET" && url.pathname === "/api/status") return send(res, 200, status());
    if (req.method === "GET" && url.pathname === "/api/usecases") {
      return send(res, 200, useCases.filter((u) => u.questions.length && !u.series?.length).map((u) => ({ id: u.id, lang: u.lang, title: u.title, fileName: u.fileName, synthetic: u.synthetic,
        pageCount: u.pages.length,
        questions: u.questions.map((q) => ({ id: q.id, question: q.question, expectedAnswer: q.expectedAnswer, pages: q.pages,
          facts: q.facts.map((f) => f.label) })) })));
    }
    if (req.method === "POST" && url.pathname === "/api/auth/start") {
      if (!deps.auth) throw new HttpError(503, "not_configured", `Configuration Entra manquante : ${config.workiq.missing.join(", ")}`);
      return send(res, 200, await deps.auth.start());
    }
    if (req.method === "POST" && url.pathname === "/api/auth/signout") {
      await deps.auth?.signOut();
      return send(res, 200, { state: "signed-out" });
    }
    if (req.method === "POST" && url.pathname === "/api/consent") {
      const body = await readJson(req);
      requireReady();
      const prompt = validatePrompt(body.prompt);
      const profile = profileOf(body.profile);
      if (body.unscopedSearch !== true || body.modelProcessing !== true) {
        throw new HttpError(400, "consent", "Les deux autorisations doivent être cochées");
      }
      const now = Date.now();
      for (const [id, consent] of consents) if (consent.expires < now) consents.delete(id);
      const id = randomUUID();
      consents.set(id, { hash: digest(prompt, profile.name), expires: now + consentTtlMs });
      return send(res, 200, { consentId: id, expiresAt: new Date(now + consentTtlMs).toISOString() });
    }
    if (req.method === "POST" && url.pathname === "/api/compare") {
      const body = await readJson(req);
      requireReady();
      const prompt = validatePrompt(body.prompt);
      const profile = profileOf(body.profile);
      const consent = typeof body.consentId === "string" ? consents.get(body.consentId) : undefined;
      if (typeof body.consentId === "string") consents.delete(body.consentId);
      if (!consent || consent.expires < Date.now() || consent.hash !== digest(prompt, profile.name)) {
        throw new HttpError(403, "consent", "Autorisation absente, expirée ou donnée pour un autre prompt ou profil");
      }
      if (current?.status === "running") throw new HttpError(409, "busy", "Une comparaison est déjà en cours");
      controller?.abort();
      controller = new AbortController();
      const lang: Lang = body.lang === "en" ? "en" : "fr";
      const maxSearches = body.maxSearches === undefined ? searchLimits.default : Number(body.maxSearches);
      if (!Number.isInteger(maxSearches) || maxSearches < searchLimits.min || maxSearches > searchLimits.max) {
        throw new HttpError(400, "max-searches", `Recherches max par parcours : entier de ${searchLimits.min} à ${searchLimits.max}`);
      }
      const series = profile.name.match(/^palier-(.+)$/iu)?.[1];
      const run: Comparison = { id: randomUUID(), mode: config.mode, lang, prompt, profile, maxSearches, ...(series ? { series } : {}),
        model: { name: config.model.name!, host: config.model.host! }, startedAt: new Date().toISOString(),
        status: "running", a: emptyPath(), b: emptyPath(), c: emptyPath() };
      current = run;
      const signal = controller.signal;
      log(`[comparaison ${run.id}] lancée (profil ${profile.name}, ${maxSearches} recherche(s) max par parcours, prompt de ${prompt.length} caractères)`);
      void runComparison(run, {
        openSession: async (s) => deps.openSession!(await deps.auth!.token(), s),
        chat: deps.chat!,
        useCases,
        skill,
      }, signal, log).catch((error: unknown) => {
        run.status = "done";
        run.error = errorMessage(error);
      }).finally(() => {
        metrics.push(runMetrics(run));
        if (metrics.length > 500) metrics.shift();
      });
      return send(res, 202, { id: run.id });
    }
    if (req.method === "GET" && url.pathname === "/api/metrics") {
      res.setHeader("content-disposition", `attachment; filename="workiq-mesures-${new Date().toISOString().slice(0, 10)}.json"`);
      return send(res, 200, metricsExport(metrics));
    }
    if (req.method === "GET" && url.pathname === "/api/runs/current") return send(res, 200, current ?? { none: true });
    if (req.method === "DELETE" && url.pathname === "/api/runs/current") {
      controller?.abort();
      controller = undefined;
      current = undefined;
      return send(res, 200, { cleared: true });
    }
    throw new HttpError(404, "not_found", "Introuvable");
  }

  const server: Server = createServer((req, res) => {
    const port = (server.address() as AddressInfo).port;
    route(req, res, port).catch((error: unknown) => {
      if (res.headersSent) return res.destroy();
      if (error instanceof HttpError) return send(res, error.status, { error: error.code, message: error.message });
      log(`[http] erreur interne sur ${req.method} ${(req.url ?? "").split("?")[0]}`);
      send(res, 500, { error: "internal", message: errorMessage(error) });
    });
  });
  server.requestTimeout = 30_000;

  return {
    server,
    listen(port: number): Promise<number> {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => resolve((server.address() as AddressInfo).port));
      });
    },
    close: () => new Promise<void>((resolve) => { controller?.abort(); server.closeAllConnections(); server.close(() => resolve()); }),
  };
}
