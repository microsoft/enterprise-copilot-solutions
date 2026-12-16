import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { AIMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { tool } from "@langchain/core/tools";
import { z } from "zod";
import { canonicalUrl, inScope, positiveInteger, retrieveInScope, selectScope } from "../src/config.js";
import { maxTurns, runAgent, startConversation, systemPrompt, type ToolModel } from "../src/agent.js";
import { RunLog } from "../src/log.js";
import { allowedFunctions, authSettings, checkToolCall, secureCache, selectTools, structuredAsText } from "../src/workiq.js";

const site = "https://example.sharepoint.com/sites/Project";
const library = `${site}/Shared%20Documents`;
const scope = selectScope({ profiles: { docs: { urls: [library] } } }, "docs");
const signal = () => AbortSignal.timeout(20_000);
const authEnv = {
  WORKIQ_TENANT_ID: "10000000-0000-4000-8000-000000000001",
  WORKIQ_CLIENT_ID: "20000000-0000-4000-8000-000000000002",
};

test("named profiles are immutable, canonical unions of sites or libraries", () => {
  const input = { profiles: { union: { urls: [library, "https://example.sharepoint.com/teams/Research"] } } };
  const selected = selectScope(input, "union");
  input.profiles.union.urls.push(site);
  assert.equal(selected.urls.length, 2);
  assert(Object.isFrozen(selected) && Object.isFrozen(selected.urls));
  assert(inScope(`${library}/a.docx`, selected));
  assert(!inScope(`${site}/Other/a.docx`, selected));
  assert.equal(canonicalUrl(`${site}/Shared%20Documents/`), library);
});

test("invalid profiles and locations fail before sign-in", () => {
  for (const value of [{}, { profiles: {} }, { profiles: { docs: { urls: [] } } }, { profiles: { docs: { urls: [null] } } }]) {
    assert.throws(() => selectScope(value, "docs"));
  }
  for (const url of ["http://example.sharepoint.com/sites/Project", `${site}?view=all`, `${library}/a.docx`,
    "https://example.sharepoint.com/:f:/s/Project/link", `${site}/_layouts/view.aspx`, "https://other.example/sites/Project"]) {
    assert.throws(() => selectScope({ profiles: { docs: { urls: [url] } } }, "docs"), url);
  }
  for (const url of [`${library}2/a.docx`, `${library}/../Other/a.docx`, `${library}/%2e%2e/a.docx`]) assert(!inScope(url, scope), url);
  assert.equal(positiveInteger(undefined), 5);
  for (const n of ["0", "1.5", "21"]) assert.throws(() => positiveInteger(n));
});

test("invalid config exits before authentication or model setup", () => {
  const result = spawnSync(process.execPath, ["dist/cli.js", "--config", "scopes.example.json",
    "--scope", "missing", "--query", "test"], { encoding: "utf8", env: { PATH: process.env.PATH } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Unknown scope profile/u);
  assert(!result.stderr.includes("devicelogin"));
});

test("--unscoped cannot be combined with a scope profile", () => {
  const result = spawnSync(process.execPath, ["dist/cli.js", "--unscoped", "--config", "scopes.example.json",
    "--scope", "project-docs", "--query", "test"], { encoding: "utf8", env: { PATH: process.env.PATH } });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /not both/u);
});

test("authentication needs an explicit tenant and existing app", () => {
  assert.throws(() => authSettings({}));
  assert.throws(() => authSettings({ WORKIQ_TENANT_ID: "common", WORKIQ_CLIENT_ID: "x" }));
});

test("the secure cache defaults to a per-tenant, per-app file and accepts an override", () => {
  const { tenant, clientId, cachePath } = authSettings(authEnv);
  assert.equal(cachePath, join(homedir(), ".workiq-scoped-retrieval", tenant, `${clientId}.json`));
  assert.equal(authSettings({ ...authEnv, WORKIQ_TOKEN_CACHE: "cache.local.json" }).cachePath, "cache.local.json");
});

test("a secure cache initialization failure warns and leaves MSAL in memory", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "workiq-secure-cache-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const warn = t.mock.method(console, "warn", () => {});
  const cache = await secureCache(authSettings({ ...authEnv, WORKIQ_TOKEN_CACHE: dir }));
  assert.equal(cache, undefined);
  assert.match(String(warn.mock.calls[0]?.arguments[0]), /using an in-memory cache for this run/u);
});

test("only allow-listed Work IQ tools reach the model", () => {
  const named = (name: string) => ({ name });
  const tools = ["ask", "retrieve", "fetch", "call_function", "do_action", "delete_entity"].map(named);
  assert.deepEqual(selectTools(tools).map((t) => t.name), ["retrieve", "call_function"]);
  assert.throws(() => selectTools([named("retrieve")]), /call_function/u);
});

test("call_function only reaches allow-listed functions and is never rewritten", () => {
  for (const functionUrl of allowedFunctions) {
    assert.equal(checkToolCall({ name: "call_function", args: { functionUrl, jsonBody: "{}" } }), undefined);
  }
  for (const functionUrl of ["/me/messages", "/sharepoint/find_items", "/sharepoint/semantic_search?x=1", undefined]) {
    assert.throws(() => checkToolCall({ name: "call_function", args: { functionUrl } }), /only allows/u);
  }
  assert.throws(() => checkToolCall({ name: "do_action", args: {} }), /not available/u);
  assert.equal(checkToolCall({ name: "retrieve", args: { query: "x" } }), undefined);
});

test("Work IQ structured results reach the model as JSON text, unchanged", () => {
  const data = { "application/vnd.ms-workiq.retrieval": { results: [{ markdown: "Minutes" }] } };
  const artifacts = [{ type: "mcp_structured_content", data }];
  for (const empty of ["", []]) assert.deepEqual(structuredAsText({ result: [empty, artifacts] }), { result: [JSON.stringify(data), artifacts] });
  assert.equal(structuredAsText({ result: ["already text", artifacts] }), undefined);
  assert.equal(structuredAsText({ result: ["", []] }), undefined);
});

test("the system prompt carries the skill, scope and budgets as guidance", async () => {
  const skill = await readFile(new URL("../../skills/workiq-sharepoint-retrieval/SKILL.md", import.meta.url), "utf8");
  const prompt = systemPrompt(skill, scope, { documents: 3, passages: 6 });
  assert.match(prompt, /get_document_pages/u);
  assert(prompt.includes(library));
  assert.match(prompt, /at most 3 distinct documents/u);
  assert.match(prompt, /6 most relevant passages/u);
  const unscoped = systemPrompt(skill, undefined, { documents: 3, passages: 6 });
  assert.match(unscoped, /Unscoped/u);
  assert(!unscoped.includes(library));
});

test("retrieve calls are reported as in or out of the configured scope", () => {
  const scoped = (url: unknown) => ({ query: "x", capabilities: [{ name: "OneDriveAndSharePoint", items_by_url: [{ url }] }] });
  assert(retrieveInScope(scoped(library), scope));
  assert(!retrieveInScope(scoped(`${site}/Other`), scope));
  assert(!retrieveInScope({ query: "x" }, scope));
  assert(!retrieveInScope({ query: "x", capabilities: [{ name: "Email" }] }, scope));
});

test("the LangGraph loop runs tools, returns their output to the model and answers", async () => {
  const calls: string[] = [];
  const retrieve = tool(async ({ query }) => { calls.push(query); return JSON.stringify({ results: [{ title: "Plan" }] }); },
    { name: "retrieve", description: "search", schema: z.object({ query: z.string() }) });
  const failing = tool(async () => { throw new Error("call_function only allows these functionUrl values"); },
    { name: "call_function", description: "fn", schema: z.object({ functionUrl: z.string() }) });
  let turn = 0;
  const model: ToolModel = {
    async invoke(messages) {
      turn++;
      if (turn === 1) return toolCall("retrieve", { query: "launch risks" });
      if (turn === 2) {
        assert.match(lastTool(messages), /Plan/u);
        return toolCall("call_function", { functionUrl: "/me/messages" });
      }
      assert.match(lastTool(messages), /only allows/u);
      return new AIMessage("Launch risks are in the plan [S1].");
    },
  };
  const events: string[] = [];
  const result = await runAgent(model, [retrieve, failing], startConversation("system"), "Launch risks?", signal(),
    (event) => events.push(event.type === "thinking" ? "thinking" : `${event.type}:${event.name ?? ""}`));
  assert.deepEqual(events, ["thinking", "tool_call:retrieve", "tool_result:retrieve", "thinking", "tool_call:call_function",
    "tool_result:call_function", "thinking"]);
  assert.equal(result.answer, "Launch risks are in the plan [S1].");
  assert.equal(result.stopped, false);
  assert.deepEqual(calls, ["launch risks"]);
  assert.deepEqual(result.toolCalls.map((c) => c.name), ["retrieve", "call_function"]);
});

test("the loop always ends at the turn limit", async () => {
  const retrieve = tool(async () => "[]", { name: "retrieve", description: "search", schema: z.object({ query: z.string() }) });
  const model: ToolModel = { async invoke() { return toolCall("retrieve", { query: "again" }); } };
  const result = await runAgent(model, [retrieve], startConversation("system"), "q", signal());
  assert.equal(result.stopped, true);
  assert.equal(result.turns, maxTurns);
  assert.match(result.answer, /turn limit/u);
});

test("follow-up questions continue the same conversation", async () => {
  const retrieve = tool(async () => "[]", { name: "retrieve", description: "search", schema: z.object({ query: z.string() }) });
  const seen: number[] = [];
  const model: ToolModel = { async invoke(messages) { seen.push(messages.length); return new AIMessage(`answer ${seen.length}`); } };
  const first = await runAgent(model, [retrieve], startConversation("system"), "first", signal());
  const second = await runAgent(model, [retrieve], first.messages, "and then?", signal());
  assert.deepEqual(seen, [2, 4]);
  assert.equal(second.answer, "answer 2");
  assert.match(String(second.messages[1]!.content), /first/u);
  assert.deepEqual(second.toolCalls, []);
});

function toolCall(name: string, args: Record<string, unknown>) {
  return new AIMessage({ content: "", tool_calls: [{ id: `call-${Math.random()}`, name, args }] });
}
function lastTool(messages: BaseMessage[]): string {
  return String(messages.filter((m) => m instanceof ToolMessage).at(-1)!.content);
}

test("the run log records complete JSON lines in a new owner-only file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "workiq-log-"));
  try {
    const path = join(dir, "nested", "run.jsonl");
    const log = new RunLog(path);
    const output = "x".repeat(10_000);
    log.write({ type: "tool_result", id: "1", content: output });
    const [entry] = (await readFile(path, "utf8")).trim().split("\n").map((line) => JSON.parse(line));
    assert.equal(entry.content, output);
    assert.equal((await stat(path)).mode & 0o777, 0o600);
    assert.throws(() => new RunLog(path), /EEXIST/u);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
