import { findQuestion, grade, loadUseCases, normalizeFact, pageText as casePageText, trapHit } from "../server/usecase.ts";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { request } from "node:http";
import { test } from "node:test";
import { parseProfiles, resultLocation } from "../server/scope.ts";
import { checkToolCall, resultData } from "../server/workiq.ts";
import { pageTexts, passages, siteKey, tableOfContents } from "../server/extract.ts";
import { budgets, WORKIQ_CREDITS_PER_ACTION } from "../server/pipeline.ts";
import { agentBudgets } from "../server/agent.ts";
import { createChat, inputChars, messageChars, toInput } from "../server/model.ts";
import { answerSources, pageNumbers } from "../server/sources.ts";
import { financeLibrary, pageText, useCases } from "./doubles.ts";
import { harness, testModelKey, testToken } from "./harness.ts";

const prompt1 = "Quel est le plafond de remboursement des repas ?";
const prompt2 = "Comment demander une exception au plafond des repas ?";

type Req = { path: string; body: { input: any[]; tools?: { name: string; parameters: any }[]; previous_response_id?: string } };
const retrieves = (calls: { name: string; args: Record<string, unknown> }[]) => calls.filter((c) => c.name === "retrieve");
const toolSet: Record<string, string> = { a: "retrieve", b: "retrieve,call_function", c: "retrieve,read_full_document" };
/** Model requests of one path's agent, recognised by its tool set. */
const pathRequests = (requests: unknown[], key: string) => (requests as Req[]).filter((r) => r.body.tools?.map((t) => t.name).join(",") === toolSet[key]);
const agentRequests = (requests: unknown[]) => pathRequests(requests, "b");
const toolSteps = (path: { steps: { toolCall?: unknown }[] }) => path.steps.filter((s) => s.toolCall) as any[];

test("résultats Work IQ en lien Doc.aspx : classés par site, pas rejetés à tort", () => {
  const doc = (site: string) => `https://example.sharepoint.com/sites/${site}/_layouts/15/Doc.aspx?sourcedoc=%7BAB%7D&file=a.docx&action=default`;
  const [site, library] = parseProfiles({ profiles: { site: { urls: ["https://example.sharepoint.com/sites/Project"] },
    lib: { urls: ["https://example.sharepoint.com/sites/Project/Shared%20Documents"] } } });
  assert.equal(resultLocation(doc("Project"), site!), "in");
  assert.equal(resultLocation(doc("project"), site!), "in");
  assert.equal(resultLocation(doc("Project"), library!), "site");
  assert.equal(resultLocation("https://example.sharepoint.com/sites/Project/Shared%20Documents/a.pdf", library!), "in");
  for (const out of [doc("Other"), doc("Project2"), "https://example.sharepoint.com/sites/Project/%2e%2e/Other/a.pdf",
    "https://evil.sharepoint.com/sites/Project/_layouts/15/Doc.aspx?x=1", "http://example.sharepoint.com/sites/Project/a.pdf"]) {
    assert.equal(resultLocation(out, site!), "out", out);
  }
});

test("enveloppe call_function réelle et formes déjà gérées", () => {
  const envelope = (payload: unknown) => ({ content: [], _meta: { "workiq/contentSanitization": { version: 3 } },
    structuredContent: { "@workiq.untrustedContent": true, statusCode: 200, data: [{ type: "text", text: JSON.stringify(payload) }] } });
  assert.equal(siteKey(resultData(envelope({ webUrl: "https://x.sharepoint.com/sites/S", siteKey: "k1", success: true }))), "k1");
  assert.deepEqual(passages(resultData(envelope({ passages: [{ text: "p", score: 0.5, pageNumbers: [3] }], success: true })))
    .map((p) => p.pageNumbers), [[3]]);
  assert.deepEqual(tableOfContents(resultData(envelope({ entries: [{ title: "T", startPage: 4 }], success: true })))
    .map((e) => e.startPage), [4]);
  assert.deepEqual(pageTexts(resultData(envelope({ pages: [{ pageNumber: 2, text: "t" }], success: true }))), [{ pageNumber: 2, text: "t" }]);
  const liveSearch = envelope({ success: true, data: { filesSearched: 1, totalMatches: 1,
    results: [{ fileName: "f", identifier: "i", matchCount: 1, success: true, matches: [{ index: 0, score: 0.7, text: "frag" }] }] } });
  assert.deepEqual(passages(resultData(liveSearch)), [{ text: "frag", score: 0.7, pageNumbers: [], index: 0 }]);
  const liveToc = envelope({ success: true, fileName: "f", tableOfContents: [{ level: 1, title: "Intro" }] });
  assert.deepEqual(tableOfContents(resultData(liveToc)), [{ title: "Intro", startPage: undefined, endPage: undefined }]);
  assert.equal(siteKey(resultData({ content: [{ type: "text", text: JSON.stringify({ siteKey: "k2" }) }] })), "k2");
  assert.equal(siteKey(resultData({ structuredContent: { siteKey: "k3" } })), "k3");
  const retrieval = { "application/vnd.ms-workiq.retrieval": { results: [{ webUrl: "https://x.sharepoint.com/sites/S/a.pdf", markdown: "m" }] } };
  assert.deepEqual(resultData({ content: [], structuredContent: retrieval }), retrieval);
});

test("configuration absente ou compte non connecté : refus explicite, aucun appel", async (t) => {
  const missing = await harness({ missingConfig: true });
  t.after(missing.close);
  const status = (await missing.request("/api/status")).json;
  assert.equal(status.ready, false);
  assert.deepEqual(status.config.model.missing, ["MODEL_BASE_URL (HTTPS)", "MODEL_NAME", "MODEL_API_KEY"]);
  const refused = await missing.request("/api/consent", { method: "POST", body: { prompt: prompt1, profile: "finance-docs",
    unscopedSearch: true, modelProcessing: true } });
  assert.equal(refused.status, 503);
  assert.match(refused.json.message, /WORKIQ_TENANT_ID/u);

  const signedOut = await harness({ signedIn: false });
  t.after(signedOut.close);
  const denied = await signedOut.request("/api/consent", { method: "POST", body: { prompt: prompt1, profile: "finance-docs",
    unscopedSearch: true, modelProcessing: true } });
  assert.equal(denied.status, 401);
  assert.equal(missing.workiq.calls.length + signedOut.workiq.calls.length, 0);
  assert.equal(missing.model.requests.length + signedOut.model.requests.length, 0);
});

test("garde-fous HTTP : loopback, origine, CSRF, consentement unique, aucun secret exposé", async (t) => {
  const h = await harness();
  t.after(h.close);
  const rebinding = await new Promise<number>((resolve, reject) => {
    request({ host: "127.0.0.1", port: h.port, path: "/api/status", headers: { host: `evil.example:${h.port}` } },
      (res) => { res.resume(); resolve(res.statusCode!); }).on("error", reject).end();
  });
  assert.equal(rebinding, 421);
  const crossSite = (path: string, mode: string, dest: string) => new Promise<{ status: number }>((resolve, reject) => {
    request({ host: "127.0.0.1", port: h.port, path, headers: { host: `127.0.0.1:${h.port}`, "sec-fetch-site": "cross-site", "sec-fetch-mode": mode, "sec-fetch-dest": dest } },
      (res) => { res.resume(); resolve({ status: res.statusCode! }); }).on("error", reject).end();
  });
  assert.equal((await crossSite("/", "navigate", "document")).status, 200);
  assert.equal((await crossSite("/api/status", "cors", "empty")).status, 403);
  assert.equal((await crossSite("/app.js", "no-cors", "script")).status, 403);
  const body = { prompt: prompt1, profile: "finance-docs", unscopedSearch: true, modelProcessing: true };
  assert.equal((await h.request("/api/consent", { method: "POST", body, headers: { origin: "http://evil.example" } })).status, 403);
  assert.equal((await h.request("/api/consent", { method: "POST", body, headers: { "x-demo-csrf": "faux" } })).status, 403);
  assert.equal((await h.request("/api/consent", { method: "POST", body: { ...body, unscopedSearch: false } })).status, 400);
  assert.equal((await h.request("/api/consent", { method: "POST", body: { ...body, profile: "../etc" } })).status, 400);
  assert.equal((await h.request("/api/consent", { method: "POST", body: { ...body, prompt: "x\u0000y" } })).status, 400);
  const consent = (await h.request("/api/consent", { method: "POST", body })).json;
  assert.equal((await h.request("/api/compare", { method: "POST", body: { prompt: prompt1, profile: "finance-docs", consentId: consent.consentId } })).status, 202);
  for (let i = 0; (await h.request("/api/runs/current")).json.status === "running" && i < 200; i++) await new Promise((r) => setTimeout(r, 25));
  assert.equal((await h.request("/api/compare", { method: "POST", body: { prompt: prompt1, profile: "finance-docs", consentId: consent.consentId } })).status, 403);

  const page = await h.request("/");
  assert.match(page.headers.get("content-security-policy")!, /script-src 'self' 'sha256-[^']+'; style-src 'self' 'sha256-/u);
  assert.equal(page.headers.get("x-content-type-options"), "nosniff");
  const everything = [(await h.request("/api/status")).text, (await h.request("/api/runs/current")).text, h.logs.join("\n")].join("\n");
  for (const secret of [testToken, testModelKey]) assert(!everything.includes(secret), "secret exposé");
  assert(!h.logs.join("\n").includes(prompt1), "le prompt ne doit pas être journalisé");
  assert(h.model.requests.every((r) => r.authorization === `Bearer ${testModelKey}`));
  assert.equal((await h.request("/api/runs/current", { method: "DELETE" })).status, 200);
  assert.deepEqual((await h.request("/api/runs/current")).json, { none: true });

  assert.throws(() => checkToolCall("do_action", {}), /not available/u);
  assert.throws(() => checkToolCall("call_function", { functionUrl: "/me/messages" }), /only allows/u);
  for (const url of ["https://evil.example/sites/A", `${financeLibrary}/a.docx`, "https://example.sharepoint.com/:f:/s/A/x"]) {
    assert.throws(() => parseProfiles({ profiles: { p: { urls: [url] } } }), url);
  }
});

test("3 agents, même modèle et mêmes réglages : seules les capacités changent (A sans filtre, B skill SharePoint, C document complet)", async (t) => {
  const h = await harness();
  t.after(h.close);
  const { started, run } = await h.compare(prompt1);
  assert.equal(started!.status, 202);
  assert.equal(run.status, "done");
  for (const key of ["a", "b", "c"]) assert.equal(run[key].status, "done", key);
  const requests = h.model.requests as Req[];
  assert.equal(requests.length, run.a.llmCalls + run.b.llmCalls + run.c.llmCalls);
  assert(requests.every((r) => r.body.tools?.length), "chaque appel au modèle est un tour d'agent");
  // Same model and settings for every path; common prompt, only the capability section differs.
  for (const key of ["a", "b", "c"]) {
    const own = pathRequests(requests, key);
    assert.equal(own.length, run[key].llmCalls, key);
    for (const r of own) {
      assert.equal((r.body as any).model, "modele-double");
      assert(!("reasoning" in r.body) && !("temperature" in r.body));
    }
    // First turn: instructions and prompt; later turns chain on the stored response and send only the tool outputs.
    assert.equal(own[0]!.body.input[1].content, prompt1);
    for (const line of ["- Read at most 5 distinct documents", "- You have 12 turns", "## Answer format"]) assert(own[0]!.body.input[0].content.includes(line), `${key}: ${line}`);
    for (const r of own.slice(1)) {
      assert.match(String(r.body.previous_response_id), /^resp_\d+$/u);
      assert(r.body.input.every((x: any) => x.type === "function_call_output"), key);
    }
  }
  assert.match(pathRequests(requests, "b")[0]!.body.input[0].content, /^---\nname: workiq-sharepoint-retrieval/u);
  assert(pathRequests(requests, "b")[0]!.body.input[0].content.includes(`  - ${financeLibrary}`));
  assert(!pathRequests(requests, "a")[0]!.body.input[0].content.includes(financeLibrary), "A n'a pas de profil");
  assert.deepEqual(pathRequests(requests, "b")[0]!.body.tools![0]!.parameters.required, ["query"]);
  // A: unfiltered retrieve only.
  const [a1] = toolSteps(run.a);
  assert.deepEqual(a1.transport.request.arguments.capabilities, [{ name: "OneDriveAndSharePoint" }]);
  assert.equal(a1.filtered, false);
  // B: every Work IQ call is exactly the one the model emitted; the model receives the unwrapped payload.
  const calls = toolSteps(run.b);
  assert.deepEqual(calls.map((s) => s.operation), ["retrieve", "/sharepoint/get_site_key", "/sharepoint/semantic_search", "/sharepoint/get_document_pages"]);
  for (const step of calls) {
    assert.deepEqual(step.transport.request.arguments, JSON.parse(step.toolCall.arguments));
    const sent = agentRequests(requests).flatMap((r) => r.body.input).find((m: any) => m.type === "function_call_output" && m.call_id === step.toolCall.id)!;
    assert.equal(sent.output, step.toolResult);
    const raw = step.transport.response.structuredContent;
    const unwrapped = JSON.stringify(raw.data ? JSON.parse(raw.data[0].text) : raw);
    // semantic_search reaches the model as bounded pointers; every other payload is unwrapped and unchanged.
    if (step.operation === "/sharepoint/semantic_search") {
      assert.equal(step.trimmed.rawChars, unwrapped.length);
      assert.equal(JSON.parse(step.toolResult).passages.length, 5);
    } else assert.equal(step.toolResult, unwrapped);
    assert(!step.toolResult.includes("@workiq.untrustedContent"));
  }
  assert.equal(run.b.contextChars, calls.reduce((n: number, s: any) => n + s.toolResult.length, 0));
  assert.deepEqual(calls[3].transport.request.arguments.jsonBody.pageNumbers, [2, 3, 4]);
  assert.deepEqual(run.b.pages.map((d: any) => [d.title, d.read]), [["Politique de frais", [2, 3, 4]]]);
  assert.deepEqual(run.b.sources.map((s: any) => [s.ref, s.title, s.pages]), [[1, "Politique de frais", [2]]]);
  // C: filtered retrieve, then only the document the agent asked for, every page in batches of at most 25, returned whole.
  const [c1, c2] = toolSteps(run.c);
  assert.deepEqual(c1.transport.request.arguments.capabilities, [{ name: "OneDriveAndSharePoint", items_by_url: [{ url: financeLibrary }] }]);
  assert.equal(c2.operation, "read_full_document");
  assert.deepEqual(JSON.parse(c2.toolCall.arguments), { driveId: "drive-Finance", itemId: "item-policy" });
  const reads = h.workiq.calls.filter((x) => x.args.functionUrl === "/sharepoint/get_document_pages" && (x.args.jsonBody as any).pageNumbers[0] === 1);
  assert.deepEqual(reads.map((x) => (x.args.jsonBody as any).itemId), ["item-policy"], "C ne lit que le document demandé par l'agent");
  assert.deepEqual(run.c.pages.map((d: any) => [d.title, d.read.length, d.sent.length]), [["Politique de frais", 12, 12]]);
  const returned = JSON.parse(c2.toolResult);
  assert.deepEqual(returned.pages.map((p: any) => p.pageNumber), Array.from({ length: 12 }, (_, i) => i + 1));
  assert.equal(returned.pages[11].text, pageText("item-policy", 12));
  assert.equal(returned.truncated, false);
  assert.equal(run.c.truncated, false);
  assert(h.workiq.calls.every((x) => (x.name === "retrieve" || x.name === "call_function") && x.authorization === `Bearer ${testToken}`));
});
test("garde-fous par parcours : outils hors liste refusés, A ne peut pas filtrer, C reste dans le profil et ne lit que les documents retrouvés", async (t) => {
  const h = await harness({ scenario: { agentBadTool: true } });
  t.after(h.close);
  const { run } = await h.compare(prompt1);
  const [action, mail] = toolSteps(run.b);
  assert.deepEqual([action.operation, action.status], ["do_action", "error"]);
  assert.deepEqual([mail.operation, mail.status], ["/me/messages", "error"]);
  assert.match(action.toolResult, /^Error: Tool do_action is not available/u);
  assert.match(mail.toolResult, /^Error: call_function only allows these functionUrl values/u);
  assert(!h.workiq.calls.some((c) => c.name === "do_action" || c.args.functionUrl === "/me/messages"));
  assert.equal(run.b.status, "done");
  assert(run.b.answer);

  // A asks for items_by_url: removed before the call, visible on the step.
  const f = await harness({ scenario: { agentAFilter: true } });
  t.after(f.close);
  const filtered = (await f.compare(prompt1)).run;
  const [a1] = toolSteps(filtered.a);
  assert.ok(JSON.parse(a1.toolCall.arguments).capabilities[0].items_by_url);
  assert.deepEqual(a1.transport.request.arguments.capabilities, [{ name: "OneDriveAndSharePoint" }]);
  assert.match(a1.note.fr, /items_by_url retiré/u);
  assert.equal(a1.filtered, false);

  // B outside the profile: flagged, not blocked (sample guard). C outside the profile: the profile is imposed.
  const u = await harness({ scenario: { agentUnscoped: true } });
  t.after(u.close);
  const unscoped = (await u.compare(prompt1)).run;
  const [b1] = toolSteps(unscoped.b);
  assert.equal(b1.filtered, false);
  assert.equal(b1.status, "done");
  assert.equal(unscoped.b.scopeWarnings, 1);
  assert(unscoped.summary.statements.some((s: { fr: string }) => /Garde de périmètre : 1 appel/u.test(s.fr)));
  const [c1] = toolSteps(unscoped.c);
  assert.deepEqual(c1.transport.request.arguments.capabilities, [{ name: "OneDriveAndSharePoint", items_by_url: [{ url: financeLibrary }] }]);
  assert.match(c1.note.fr, /imposé au profil/u);

  // C cannot read a document retrieve did not return.
  const x = await harness({ scenario: { agentCForeign: true } });
  t.after(x.close);
  const foreign = (await x.compare(prompt1)).run;
  const read = toolSteps(foreign.c).find((s) => s.operation === "read_full_document");
  assert.equal(read.status, "error");
  assert.match(read.toolResult, /^Error: read_full_document only reads documents returned by retrieve/u);
  assert(!x.workiq.calls.some((c) => (c.args.jsonBody as any)?.itemId === "item-unknown"));
});
test("agent : limite de 12 tours du sample, arrêt explicite sans exécuter les derniers appels", async (t) => {
  const h = await harness({ scenario: { agentLoop: true } });
  t.after(h.close);
  const { run } = await h.compare(prompt1);
  assert.equal(agentRequests(h.model.requests).length, agentBudgets.maxTurns);
  assert.equal(run.b.turns, 12);
  assert.equal(run.b.stopped, "turns");
  assert.equal(run.b.status, "error");
  assert.match(run.b.error, /limite de 12 tours/u);
  assert.equal(run.b.answer, undefined);
  assert.equal(toolSteps(run.b).length, 11);
  // The default cap (2 searches) applies: Work IQ is called twice, the other retrieve calls are refused without a call.
  assert.equal(toolSteps(run.b).filter((s) => s.operation === "retrieve" && s.transport).length, 2);
  assert.deepEqual([run.b.searches, run.b.searchesRefused], [2, 9]);
});
test("plafond de recherches : même plafond pour A, B et C, refus visible sans appel Work IQ, appels parallèles, export", async (t) => {
  const h = await harness({ scenario: { deepCase: true, pdfFragments: true } });
  t.after(h.close);
  const fr = useCases.find((u) => u.lang === "fr" && u.questions.length)!;
  const q6 = fr.questions.find((q) => q.id === "q6")!;
  assert.equal((await h.compare(q6.question, "finance-docs", "fr", 9)).started!.status, 400);
  const { run } = await h.compare(q6.question, "finance-docs", "fr", 2);
  assert.equal(run.maxSearches, 2);
  // The cap is announced in every path's instructions.
  for (const r of h.model.requests as Req[]) if (!r.body.previous_response_id) assert.match(JSON.stringify(r.body.input[0]), /at most 2 search\(es\)/u);
  // B asked retrieve, then 3 semantic_search in one turn: the first one in the model's order runs, the 2 others are refused.
  const searches = toolSteps(run.b).filter((s) => s.operation === "/sharepoint/semantic_search");
  assert.equal(searches.length, 3);
  assert.deepEqual(searches.map((s) => [s.status, !!s.transport]), [["done", true], ["error", false], ["error", false]]);
  assert(searches.slice(1).every((s) => /Search limit reached \(2 search\(es\)[^]*Answer with what you have/u.test(s.toolResult) && /Refusé : limite de 2 recherche/u.test(s.note.fr)));
  assert.deepEqual([run.b.searches, run.b.searchesRefused], [2, 2]);
  // Not counted: site key and page reads still run.
  assert(toolSteps(run.b).some((s) => s.operation === "/sharepoint/get_document_pages" && s.status === "done"));
  for (const key of ["a", "c"]) assert(run[key].searches <= 2 && run[key].searchesRefused === 0, key);
  const [m] = (await h.request("/api/metrics")).json.runs;
  assert.equal(m.maxSearches, 2);
  assert.deepEqual([m.paths.b.searches, m.paths.b.searchesRefused], [2, 2]);
  assert.equal(typeof m.paths.b.grade.citedPages, "number");
  // Credits: refused searches make no Work IQ call and cost 0; every call sent costs one action.
  assert(searches.slice(1).every((s) => s.workiqCredits === undefined));
  const sentB = run.b.steps.filter((s: any) => s.transport).length;
  assert.equal(run.b.workiqActions, sentB);
  assert.deepEqual([m.paths.b.workiqActions, m.paths.b.workiqCredits], [sentB, Math.round(sentB * WORKIQ_CREDITS_PER_ACTION * 100) / 100]);
});

test("crédits Work IQ : 0,1 par appel envoyé, C compte chaque lot de pages, total = appels reçus par Work IQ", async (t) => {
  const saved = budgets.fullBatch;
  budgets.fullBatch = 5;
  t.after(() => { budgets.fullBatch = saved; });
  const h = await harness();
  t.after(h.close);
  const { run } = await h.compare(prompt1);
  // C: retrieve, site key, then 12 pages in batches of 5 (1-5, 6-10, 11-15): 5 Work IQ actions; read_full_document itself costs 0.
  const batches = run.c.steps.filter((s: any) => s.operation === "/sharepoint/get_document_pages");
  assert.equal(batches.length, 3);
  assert(batches.every((s: any) => s.workiqCredits === WORKIQ_CREDITS_PER_ACTION));
  assert.equal(toolSteps(run.c).find((s) => s.operation === "read_full_document").workiqCredits, undefined);
  assert.deepEqual([run.c.workiqActions, run.c.workiqCredits], [5, 0.5]);
  assert.deepEqual([run.b.workiqActions, run.b.workiqCredits], [4, 0.4]);
  assert.equal(run.a.workiqActions + run.b.workiqActions + run.c.workiqActions, h.workiq.calls.length);
  for (const key of ["a", "b", "c"]) assert.equal(run[key].steps.filter((s: any) => s.operation === "responses").every((s: any) => !s.workiqCredits), true);
  const [m] = (await h.request("/api/metrics")).json.runs;
  assert.deepEqual([m.paths.c.workiqActions, m.paths.c.workiqCredits], [5, 0.5]);
});
test("mesures par parcours : caractères = entrées reçues par le modèle cumulées sur tous les tours, appels LLM et d'outils, durée serveur", async (t) => {
  const h = await harness();
  t.after(h.close);
  const before = Date.now();
  const { run } = await h.compare(prompt1);
  const elapsed = Date.now() - before;
  // Characters transmitted per request = input items + tool schemas (instructions only on the first, chained turn).
  const sum = (list: Req[]) => list.reduce((n, r) => n + inputChars(r.body.input) + JSON.stringify(r.body.tools).length, 0);
  for (const key of ["a", "b", "c"]) {
    const own = pathRequests(h.model.requests, key);
    assert.equal(run[key].llmChars, sum(own), key);
    const turns = run[key].steps.filter((s: any) => s.model);
    assert(turns.every((s: any) => s.model.sent.total === s.model.sent.base + s.model.sent.history + s.model.sent.fresh && s.model.sent.history === 0), key);
    assert(turns.slice(1).every((s: any) => s.model.sent.chained && s.model.sent.base === JSON.stringify(s.model.request.tools).length), key);
    assert.equal(run[key].state, "chained");
    // API usage is summed as reported (input includes cached tokens).
    const usage = turns.reduce((u: any, s: any) => ({ input: u.input + s.model.usage.input, cached: u.cached + s.model.usage.cached, output: u.output + s.model.usage.output }), { input: 0, cached: 0, output: 0 });
    assert.deepEqual({ input: run[key].usage.input, cached: run[key].usage.cached, output: run[key].usage.output }, usage, key);
    assert.equal(run[key].llmCalls, own.length, key);
    assert.equal(run[key].turns, own.length, key);
    assert.equal(run[key].toolCalls, toolSteps(run[key]).length, key);
  }
  assert.deepEqual([run.a.llmCalls, run.b.llmCalls, run.c.llmCalls], [2, 5, 3]);
  assert.deepEqual([run.a.toolCalls, run.b.toolCalls, run.c.toolCalls], [1, 4, 2]);
  for (const key of ["a", "b", "c"]) {
    const path = run[key];
    assert(Number.isInteger(path.durationMs) && path.durationMs >= 0 && path.durationMs <= elapsed, key);
    for (const step of path.steps.filter((s: { status: string }) => s.status !== "skipped")) {
      assert(step.startMs + step.durationMs <= path.durationMs + 1, step.id);
    }
  }
  assert.equal(messageChars([{ role: "assistant", content: null, tool_calls: [{ id: "x", type: "function", function: { name: "ab", arguments: "{}" } }] }]), 4);
  assert.equal(inputChars([{ type: "reasoning", id: "rs_1", summary: [] }, { type: "function_call_output", call_id: "x", output: "abc" }]), 3);
});
test("C : budget atteint signalé « tronqué », pages lues non renvoyées marquées ; pages vides signalées par l'agent", async (t) => {
  const saved = budgets.fullContextChars;
  budgets.fullContextChars = 300;
  t.after(() => { budgets.fullContextChars = saved; });
  const h = await harness();
  t.after(h.close);
  const { run } = await h.compare(prompt1);
  assert.equal(run.c.truncated, true);
  const read = toolSteps(run.c).find((s) => s.operation === "read_full_document");
  const returned = JSON.parse(read.toolResult);
  assert.equal(returned.truncated, true);
  assert(returned.pages.reduce((n: number, p: any) => n + p.text.length, 0) <= 300);
  assert(run.c.pages[0].read.length > run.c.pages[0].sent.length);
  const unsent = run.c.steps.flatMap((s: any) => s.grounding).filter((g: any) => g.kind === "page" && !g.fed);
  assert(unsent.length > 0 && unsent.every((g: any) => /budget du document complet atteint/u.test(g.use.fr)));
  assert(run.summary.statements.some((s: { fr: string }) => /tronqué par le budget/u.test(s.fr)));
  budgets.fullContextChars = saved;

  const e = await harness({ scenario: { emptyPages: true } });
  t.after(e.close);
  const empty = (await e.compare(prompt1)).run;
  assert.match(empty.c.answer, /Aucune page lisible/u);
  assert.match(empty.b.answer, /Aucune page lisible/u);
  assert.equal(empty.c.pages[0]?.read.length ?? 0, 0);
});
test("une erreur Work IQ ou modèle est explicite et ne produit aucune réponse de repli", async (t) => {
  const h = await harness({ scenario: { failUnscopedRetrieve: true } });
  t.after(h.close);
  const { run } = await h.compare(prompt1);
  // The tool error is returned to A's agent (as in the sample) and stays visible on the step.
  const [a1] = toolSteps(run.a);
  assert.equal(a1.status, "error");
  assert.match(a1.error, /Work IQ retrieve a renvoyé une erreur : Service Work IQ indisponible/u);
  assert.match(a1.toolResult, /^Error: /u);
  assert.equal(run.a.sources.length, 0);
  assert.equal(run.c.status, "done");

  const m = await harness({ scenario: { modelStatus: 500 } });
  t.after(m.close);
  const failed = (await m.compare(prompt1)).run;
  for (const path of [failed.a, failed.b, failed.c]) {
    assert.equal(path.status, "error");
    assert.match(path.error, /HTTP 500 \(double_failure\)/u);
    assert.equal(path.answer, undefined);
  }
});
test("changer le prompt change les payloads réellement émis et invalide l'autorisation précédente", async (t) => {
  const h = await harness();
  t.after(h.close);
  const consent = await h.request("/api/consent", { method: "POST", body: { prompt: prompt1, profile: "finance-docs",
    unscopedSearch: true, modelProcessing: true } });
  const mismatch = await h.request("/api/compare", { method: "POST", body: { prompt: prompt2, profile: "finance-docs",
    consentId: consent.json.consentId } });
  assert.equal(mismatch.status, 403);
  assert.equal(h.workiq.calls.length, 0);
  await h.compare(prompt1);
  const [calls, requests] = [h.workiq.calls.length, h.model.requests.length];
  const { run } = await h.compare(prompt2);
  assert.equal(run.prompt, prompt2);
  assert.deepEqual(retrieves(h.workiq.calls.slice(calls)).map((c) => c.args.query), [prompt2, prompt2, prompt2]);
  const later = h.model.requests.slice(requests) as Req[];
  assert(later.every((r) => !JSON.stringify(r.body.input).includes(prompt1)));
  const firsts = later.filter((r) => !r.body.previous_response_id);
  assert.equal(firsts.length, 3);
  assert(firsts.every((r) => r.body.input[1].content === prompt2));
});

test("citations de l'agent : liste « Sources » du skill, plages de pages, document reconnu par son titre", () => {
  assert.deepEqual(pageNumbers("16-17, 19"), [16, 17, 19]);
  assert.deepEqual(pageNumbers("29–31"), [29, 30, 31]);
  const docs = [{ title: "Northwind - Manuel", url: "u", paginated: true, pages: new Map([[14, "texte 14"], [15, "texte 15"]]) }];
  const answer = "Le plafond est de 160 € [1]. Voir aussi [2].\n\nSources\n[1] Northwind - Manuel, p. 14 - Project\n[2] Autre document, p. 3 - X";
  const sources = answerSources(answer, docs, []);
  assert.deepEqual(sources.map((s) => [s.ref, s.title, s.pages, s.text]), [[1, "Northwind - Manuel", [14], "texte 14"], [2, "autre document", [3], ""]]);
  assert.deepEqual(answerSources("Pas de liste de sources [1].", docs, []), []);
  // Live shapes: the model shortens or paraphrases titles; a path that only received excerpts is judged on its excerpt.
  const read = [{ title: "1-Northwind - Manuel Voyages et Frais 2027 (synthetique)", paginated: true, pages: new Map([[31, "page 31"]]) },
    { title: "0-Northwind - Avenant 2027-1 au Manuel Voyages et Frais (synthetique)", paginated: true, pages: new Map([[3, "page 3"]]) }];
  const files = [{ title: "1-Northwind - Grille des zones et des approbateurs 2027 (synthetique)", excerpt: "extrait grille" }];
  const live = answerSources("Réponse [1][2][3].\n\nSources\n[1] Avenant n° 1 au Manuel Voyages, p. 3\n[2] Manuel voyages et notes de frais, p. 31\n[3] Grille des zones et approbateurs, p. 3", read, files);
  assert.deepEqual(live.map((s) => [s.title.slice(0, 13), s.text]), [["0-Northwind -", "page 3"], ["1-Northwind -", "page 31"], ["1-Northwind -", "extrait grille"]]);
});

test("grille : preuve cherchée dans tous les documents attendus, citation trop large pénalisée", () => {
  const fr = useCases.find((u) => u.lang === "fr" && u.questions.length)!;
  const q7 = fr.questions.find((q) => q.id === "q7")!;
  const grid = useCases.find((u) => u.id === "northwind-grille-2027")!;
  const gridFact = q7.facts.find((f) => f.doc === grid.id)!;
  const answer = `${q7.facts.map((f) => f.any[0]).join(" ; ")} [1][2]`;
  // Only the grid source holds its fact (the manual source has no text): the proof is still found.
  const sources = [{ ref: 1, kind: "page" as const, title: grid.title, pages: [gridFact.page!], text: gridFact.any[0] },
    { ref: 2, kind: "page" as const, title: fr.title, pages: q7.pages, text: "" }];
  const precise = grade(fr, q7, answer, sources, useCases);
  assert.equal(precise.evidence, true);
  assert.deepEqual([precise.citation, precise.precision], ["right-page", { pages: 1, wide: false }]);
  // The manual cited over 28 pages: contains the right page, but too wide.
  const wide = grade(fr, q7, answer, [sources[0]!, { ...sources[1]!, pages: Array.from({ length: 28 }, (_, i) => i + 4) }], useCases);
  assert.deepEqual([wide.citation, wide.precision.wide], ["wide-range", true]);
  assert.equal(wide.documents!.find((d) => d.id === fr.id)!.rightPage, false);
  assert.equal(wide.documents!.find((d) => d.id === fr.id)!.wide, true);
  assert.match(wide.verdict.fr, /plage trop large \(28 pages\)/u);
});

test("cas profond synthétique : la grille note A, B et C sur les faits et la page citée", async (t) => {
  const h = await harness({ scenario: { deepCase: true, pdfFragments: true } });
  t.after(h.close);
  const fr = useCases.find((u) => u.lang === "fr" && u.questions.length)!;
  const q2 = fr.questions.find((q) => q.id === "q2")!;
  const { run } = await h.compare(q2.question);
  assert.equal(run.evaluation.questionId, "q2");
  assert.deepEqual(run.evaluation.expectedPages, [16, 17]);
  // B read the pages its best passages designate (ranges, as in live) and cites them.
  assert.equal(run.evaluation.b.citation, "right-page");
  assert.equal(run.evaluation.b.found, run.evaluation.b.total);
  assert(run.evaluation.b.evidence);
  // C's agent read the whole document (35 pages) and the double cites every page: too wide to count as the right page.
  assert.deepEqual(run.c.pages[0].sent.length, 35);
  assert.equal(run.evaluation.c.citation, "wide-range");
  assert.deepEqual(run.evaluation.c.precision, { pages: 35, wide: true });
  assert.equal(run.evaluation.b.precision.wide, false);
  assert.equal(run.evaluation.a.citation, "doc-no-page");
  assert.equal((await h.compare("Question hors grille ?")).run.evaluation, undefined);
});
test("multi-documents (Q6) : grille par document et par page, piège de l'ancien plafond, documents lus et cités", async (t) => {
  const h = await harness({ scenario: { deepCase: true, pdfFragments: true } });
  t.after(h.close);
  const fr = useCases.find((u) => u.lang === "fr" && u.questions.length)!;
  const q6 = fr.questions.find((q) => q.id === "q6")!;
  assert.equal(q6.documents!.length, 3);
  const { run } = await h.compare(q6.question);
  const e = run.evaluation;
  assert.equal(e.questionId, "q6");
  // B searched and read the 3 documents in parallel, and cites each at the pages that state its facts.
  assert.equal(run.b.pages.length, 3);
  assert.deepEqual(e.b.documents.map((d: any) => [d.read, d.cited, d.rightPage]), [["pages", true, true], ["pages", true, true], ["pages", true, true]]);
  assert.equal(e.b.distinctCited, 3);
  assert.equal(e.b.found, e.b.total);
  assert.equal(e.b.trapAvoided, true);
  assert(e.b.facts.every((f: any) => f.doc && f.page));
  // C read only the manual its agent chose (the others reached it as retrieve excerpts): the stale cap is presented as valid.
  assert.deepEqual(run.c.pages.map((d: any) => d.title), [fr.fileName.replace(/\.docx$/u, "")]);
  assert.deepEqual(e.c.documents.map((d: any) => [d.read, d.cited]), [["excerpt", false], ["excerpt", false], ["pages", true]]);
  assert.equal(e.c.distinctCited, 1);
  assert.equal(e.c.trapAvoided, false);
  assert.match(e.c.verdict.fr, /piège : Ancien plafond 150 €/u);
  // A received excerpts of every document (read) but cites one, without page.
  assert(e.a.documents.every((d: any) => d.read === "excerpt"));
  assert.equal(e.a.distinctCited, 1);
  // Export: one content-free record per finished run, with the grid and the measures of each path.
  const exported = await h.request("/api/metrics");
  assert.equal(exported.status, 200);
  assert.match(String(exported.headers.get("content-disposition")), /attachment; filename="workiq-mesures-\d{4}-\d{2}-\d{2}\.json"/u);
  const [m] = exported.json.runs;
  assert.equal(exported.json.runs.length, 1);
  assert.equal(m.questionId, "q6");
  assert.equal(m.question, q6.question);
  assert.match(exported.json.timing.fr, /connexion Work IQ partagée incluse.*choisir la stratégie de recherche/u);
  assert.deepEqual([m.paths.b.grade.documentsCited, m.paths.b.grade.trapAvoided, m.paths.c.grade.trapAvoided], [3, true, false]);
  for (const key of ["a", "b", "c"]) {
    const p = m.paths[key];
    assert.deepEqual([p.llmChars, p.llmCalls, p.toolCalls, p.durationMs], [run[key].llmChars, run[key].llmCalls, run[key].toolCalls, run[key].durationMs]);
    assert(p.usage.input > 0 && p.usage.output > 0);
  }
  assert.deepEqual(m.paths.c.tools, ["retrieve", "read_full_document"]);
  // No document content: no page text, excerpt, passage or answer.
  const text = JSON.stringify(exported.json);
  for (const doc of useCases) for (const page of doc.pages) for (const block of page.blocks) {
    const value = String(Object.values(block)[0]);
    if (value.length > 60 && !doc.questions.some((q) => q.question === value)) assert(!text.includes(value.slice(0, 60)), value.slice(0, 30));
  }
  assert(!text.includes(run.b.answer.slice(0, 40)));
});
test("palier « long » : même question notée sur le recueil consolidé de 200 pages, pages et piège du recueil", () => {
  const all = loadUseCases(fileURLToPath(new URL("../usecase", import.meta.url)));
  const q6 = useCases.find((u) => u.lang === "fr" && u.questions.length)!.questions.find((q) => q.id === "q6")!;
  assert.equal(findQuestion(all, q6.question)!.useCase.id, "northwind-voyages-2027");
  const { useCase, question } = findQuestion(all, q6.question, "long")!;
  assert.equal(useCase.id, "northwind-recueil-2027");
  assert.equal(useCase.pages.length, 200);
  assert.deepEqual(question.facts.map((f) => f.page), [17, 39, 40, 19, 19]);
  // The expected values are on the pages the grid says (the generator applied the amendment to article 9.3); the zone is a table cell.
  for (const f of question.facts.filter((f) => f.label !== "Lyon en zone B")) assert(normalizeFact(casePageText(useCase, f.page!)!).includes(normalizeFact(f.any[0]!)), f.label);
  assert.match(casePageText(useCase, 39)!, /Lyon \| B \| Lyon Part-Dieu/u);
  const title = "Northwind - Recueil consolide des politiques 2027 (synthetique)";
  const answer = `${question.facts.map((f) => f.any[0]).join(" ; ")} [1]\n\nSources\n[1] ${title}, p. 17, 19, 39, 40`;
  const g = grade(useCase, question, answer, [{ ref: 1, kind: "page", title, pages: [17, 19, 39, 40], text: [17, 19, 39, 40].map((p) => casePageText(useCase, p)).join("\n") }], all);
  assert.deepEqual([g.found, g.total, g.citation, g.evidence, g.trapAvoided, g.distinctCited], [5, 5, "right-page", true, true, 1]);
  assert.equal(grade(useCase, question, "Le plafond est de 150 € [1]", [], all).trapAvoided, false);
});
test("piège : valeur périmée seule = piège, valeur présentée comme remplacée = évité, nombre plus long ignoré", () => {
  const trap = { label: "x", value: "150", correct: "165" };
  assert.equal(trapHit("Le plafond est de 150 € par nuit.", trap), true);
  assert.equal(trapHit("Le plafond est de 165 € par nuit (l'ancien plafond de 150 € est remplacé).", trap), false);
  assert.equal(trapHit("Plafond de 165 €, au-delà de 1 500 km.", trap), false);
  assert.equal(trapHit("Rate €0.53 per km.", { label: "y", value: "0,53", correct: "0,40" }), true);
});
test("forme live DOCX : blocs Work IQ pour B et C, jamais « p. N », signalés comme blocs à l'agent de C", async (t) => {
  const h = await harness({ scenario: { deepCase: true, flatDocx: true } });
  t.after(h.close);
  const q1 = useCases.find((u) => u.lang === "fr" && u.questions.length)!.questions[0]!;
  const { run } = await h.compare(q1.question);
  assert.deepEqual(run.c.pages[0].read, [1, 2]);
  assert.equal(run.c.pages[0].paginated, false);
  const read = toolSteps(run.c).find((s) => s.operation === "read_full_document");
  assert.match(JSON.parse(read.toolResult).pagination, /Work IQ blocks \(not printed pages\)/u);
  assert(run.c.sources.length && run.c.sources.every((s: any) => s.block));
  assert.equal(run.b.pages[0].paginated, false);
  assert(run.b.sources.every((s: any) => s.block));
  assert.equal(run.evaluation.b.citation, "location-na");
  assert.ok(run.evaluation.note);
});
test("version anglaise : cas d'usage EN, prompt transmis tel quel aux 3 agents, grille EN", async (t) => {
  const h = await harness({ scenario: { deepCase: true, pdfFragments: true } });
  t.after(h.close);
  const en = useCases.find((u) => u.lang === "en" && u.questions.length)!;
  const q3 = en.questions.find((q) => q.id === "q3")!;
  const { run } = await h.compare(q3.question, "finance-docs", "en");
  assert.equal(run.lang, "en");
  assert((h.model.requests as Req[]).filter((r) => !r.body.previous_response_id).every((r) => r.body.input[1].content === q3.question));
  assert.equal(run.evaluation.lang, "en");
  assert.deepEqual(run.evaluation.expectedPages, [31]);
  assert.equal(run.evaluation.b.citation, "right-page");
  assert.equal(run.evaluation.c.citation, "wide-range");
  assert(run.summary.statements.every((s: { en: string }) => s.en && !/[àéèù]/u.test(s.en)));
});
test("API Responses pour les 3 parcours : même endpoint, aucun reasoning_effort imposé, état chaîné par previous_response_id", async (t) => {
  const h = await harness();
  t.after(h.close);
  const { run } = await h.compare(prompt1);
  const requests = h.model.requests as Req[];
  assert(requests.length > 0 && requests.every((r) => r.path.endsWith("/responses")), JSON.stringify(requests.map((r) => r.path)));
  assert(requests.every((r) => !("reasoning" in r.body) && !("reasoning_effort" in r.body)));
  for (const key of ["a", "b", "c"]) {
    const models = run[key].steps.filter((s: any) => s.model);
    assert(models.length && models.every((s: any) => s.operation === "responses" && s.model.endpoint.endsWith("/responses") && s.model.effort === "medium"), key);
  }
  // Each turn chains on the previous response id and sends only the outputs of the calls that response emitted.
  for (const key of ["a", "b", "c"]) {
    const turns = run[key].steps.filter((s: any) => s.model);
    for (let i = 1; i < turns.length; i++) {
      const previous = turns[i - 1].model;
      const current = turns[i].model.request;
      assert.equal(current.previous_response_id, previous.responseId);
      const calls = previous.response.output.filter((x: any) => x.type === "function_call").map((x: any) => x.call_id);
      assert.deepEqual(current.input.map((x: any) => x.call_id), calls);
    }
  }
  assert.equal(run.b.status, "done");
});
test("previous_response_id refusé : repli visible sur le rejeu de l'historique, appel refusé compté", async (t) => {
  const h = await harness({ scenario: { noChaining: true } });
  t.after(h.close);
  const { run } = await h.compare(prompt1);
  for (const key of ["a", "b", "c"]) {
    const path = run[key];
    assert.equal(path.status, "done", key);
    assert.equal(path.state, "replay");
    assert.match(path.stateNote.fr, /previous_response_id refusé par l'endpoint .*historique complet est renvoyé/u);
    assert.equal(path.llmCalls, path.turns + 1, key);
    const turns = path.steps.filter((s: any) => s.model);
    assert(turns.slice(1).every((s: any) => !s.model.request.previous_response_id && s.model.sent.history > 0), key);
  }
});
test("semantic_search : budget de 8 passages du sample, extraits bornés à 600 caractères, troncature visible", async (t) => {
  const h = await harness({ scenario: { deepCase: true, pdfFragments: true, manyPassages: true } });
  t.after(h.close);
  const q1 = useCases.find((u) => u.lang === "fr" && u.questions.length)!.questions[0]!;
  const { run } = await h.compare(q1.question);
  const search = toolSteps(run.b).find((s) => s.operation === "/sharepoint/semantic_search");
  const sent = JSON.parse(search.toolResult);
  assert.equal(sent.totalPassages, 12);
  assert.equal(sent.passages.length, 8);
  assert(sent.passages.every((p: any) => p.excerpt.length <= 601 && p.pageNumbers.length && typeof p.score === "number"));
  assert.deepEqual(sent.passages.map((p: any) => p.score), [...sent.passages.map((p: any) => p.score)].sort((x: number, y: number) => y - x));
  assert(search.trimmed.rawChars > search.trimmed.sentChars);
  assert.match(search.note.fr, /réduit de \d+ : 8\/12 passage\(s\) \(budget 8\)/u);
  const dropped = search.grounding.filter((g: any) => g.kind === "passage" && !g.fed);
  assert.equal(dropped.length, 4);
  assert(dropped.every((g: any) => /budget de 8 passages/u.test(g.use.fr)));
  assert.equal(run.evaluation.b.citation, "right-page");
});

test("400 live reproduit : chat/completions refuse les outils avec raisonnement ; Responses absent : erreur explicite sans repli", async (t) => {
  const h = await harness();
  t.after(h.close);
  // Wire-level reproduction of the live refusal (run Q1) on the double's chat/completions route.
  const legacy = await fetch(`${h.model.baseUrl}/chat/completions`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: "m", messages: [{ role: "user", content: "x" }], tools: [{ type: "function", function: { name: "retrieve", parameters: {} } }] }) });
  assert.equal(legacy.status, 400);
  assert.match((await legacy.json()).error.message, /Function tools with reasoning_effort are not supported/u);
  // The app never takes that route: B runs its tool loop on Responses.
  const { run } = await h.compare(prompt1);
  assert.equal(run.b.status, "done");
  assert.equal((h.model.requests as Req[]).filter((r) => r.path.endsWith("/chat/completions")).length, 1, "seul l'appel de reproduction");

  const u = await harness({ scenario: { responsesUnsupported: true } });
  t.after(u.close);
  const failed = (await u.compare(prompt1)).run;
  for (const key of ["a", "b", "c"]) {
    assert.equal(failed[key].status, "error", key);
    assert.match(failed[key].error, /HTTP 404[\s\S]*ne semble pas prendre en charge l'API Responses/u);
    assert.equal(failed[key].answer, undefined);
  }
  assert(!(u.model.requests as Req[]).some((r) => "reasoning" in r.body || r.path.endsWith("/chat/completions")), "aucun repli silencieux");
});

test("client Responses : entrée construite, sortie analysée, réponse incomplète signalée", async () => {
  assert.deepEqual(toInput([{ role: "system", content: "s" }, { role: "user", content: "u" },
    { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "retrieve", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "c1", content: "r" }]),
  [{ role: "system", content: "s" }, { role: "user", content: "u" }, { type: "function_call", call_id: "c1", name: "retrieve", arguments: "{}" },
    { type: "function_call_output", call_id: "c1", output: "r" }]);
  const reply = (payload: unknown) => (async () => new Response(JSON.stringify(payload), { status: 200 })) as unknown as typeof fetch;
  const chat = (payload: unknown) => createChat({ baseUrl: "https://x.openai.azure.com/openai/v1", name: "m", apiKey: "k" }, reply(payload));
  const tools = [{ type: "function" as const, function: { name: "retrieve", parameters: {} } }];
  const calls = await chat({ status: "completed", reasoning: { effort: "medium" }, output: [{ type: "reasoning", id: "rs_1", summary: [] },
    { type: "function_call", call_id: "c9", name: "retrieve", arguments: "{\"query\":\"q\"}" }] })([{ role: "user", content: "u" }], new AbortController().signal, tools);
  assert.deepEqual(calls.toolCalls, [{ id: "c9", type: "function", function: { name: "retrieve", arguments: "{\"query\":\"q\"}" } }]);
  assert.equal(calls.output.length, 2);
  assert.equal(calls.trace.endpoint, "https://x.openai.azure.com/openai/v1/responses");
  assert.deepEqual(calls.trace.request.tools, [{ type: "function", name: "retrieve", parameters: {} }]);
  assert.equal(calls.trace.effort, "medium");
  await assert.rejects(chat({ status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [] })([{ role: "user", content: "u" }], new AbortController().signal),
    /incomplète \(incomplete : max_output_tokens\)/u);
});
