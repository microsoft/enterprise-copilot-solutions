import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, type AppConfig } from "./app.ts";
import { createChat } from "./model.ts";
import { parseProfiles, type Scope } from "./scope.ts";
import { DeviceCodeAuth, openWorkIQSession, uuid, WORKIQ_MCP_URL } from "./workiq.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;

const workiqMissing = [
  ...(uuid.test(env.WORKIQ_TENANT_ID ?? "") ? [] : ["WORKIQ_TENANT_ID"]),
  ...(uuid.test(env.WORKIQ_CLIENT_ID ?? "") ? [] : ["WORKIQ_CLIENT_ID"]),
];

const modelMissing: string[] = [];
let modelHost: string | undefined;
try {
  const url = new URL(env.MODEL_BASE_URL ?? "");
  if (url.protocol !== "https:" || url.username || url.password) throw new Error();
  modelHost = url.host;
} catch {
  modelMissing.push("MODEL_BASE_URL (HTTPS)");
}
if (!env.MODEL_NAME?.trim()) modelMissing.push("MODEL_NAME");
if (!env.MODEL_API_KEY?.trim()) modelMissing.push("MODEL_API_KEY");

const scopesFile = resolve(root, env.SCOPES_FILE ?? "scopes.local.json");
let profiles: Scope[] = [];
let scopesError: string | undefined;
try {
  if (!existsSync(scopesFile)) throw new Error(`Fichier de profils absent : ${scopesFile}`);
  profiles = parseProfiles(JSON.parse(readFileSync(scopesFile, "utf8")));
} catch (error) {
  scopesError = error instanceof Error ? error.message : String(error);
}

const config: AppConfig = {
  mode: "live",
  workiq: { missing: workiqMissing },
  model: { missing: modelMissing, name: env.MODEL_NAME?.trim() || undefined, host: modelHost },
  scopes: { file: scopesFile, profiles, error: scopesError },
};

const port = Number(env.PORT ?? 4319);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("PORT doit être un entier entre 1024 et 65535");

const app = createApp({
  config,
  publicDir: join(root, "public"),
  auth: workiqMissing.length ? undefined : new DeviceCodeAuth(env.WORKIQ_TENANT_ID!, env.WORKIQ_CLIENT_ID!),
  openSession: (token, signal) => openWorkIQSession(new URL(WORKIQ_MCP_URL), token, signal),
  chat: modelMissing.length ? undefined : createChat({ baseUrl: env.MODEL_BASE_URL!, name: env.MODEL_NAME!.trim(),
    apiKey: env.MODEL_API_KEY!.trim() }),
});

const listening = await app.listen(port);
console.log(`Démonstrateur Work IQ : http://127.0.0.1:${listening}/ (loopback uniquement)`);
for (const [label, missing] of [["Entra/Work IQ", workiqMissing], ["Modèle", modelMissing]] as const) {
  console.log(`  ${label} : ${missing.length ? `manquant ${missing.join(", ")}` : "configuré"}`);
}
console.log(`  Profils SharePoint : ${scopesError ? scopesError : profiles.map((p) => p.name).join(", ")}`);

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => { void app.close().then(() => process.exit(0)); });
}
