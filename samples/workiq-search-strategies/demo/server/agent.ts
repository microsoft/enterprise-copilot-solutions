// One agent for the three paths: same model, Responses API, reasoning effort, turn limit, deadline and document budget.
// Only the capabilities differ (tools, scope rule and the instructions about those tools).
// Loop, limits, scope guard and system prompt adapted from microsoft/enterprise-copilot-solutions,
// samples/workiq-scoped-retrieval (src/agent.ts, src/workiq.ts, src/config.ts, cli.ts), MIT License.
import { pageTexts, passages, retrievedFiles, siteKey, tableOfContents, type RetrievedFile } from "./extract.ts";
import { l, type L } from "./i18n.ts";
import { ModelError, type ChatMessage, type ModelCall, type ToolCall, type ToolSpec } from "./model.ts";
import { inputChars } from "./model.ts";
import { answerSources } from "./sources.ts";
import { inScope, resultLocation, siteUrlOf, type Scope } from "./scope.ts";
import { errorMessage, checkToolCall } from "./workiq.ts";
import { budgets, isPaginated, newStep, readWholeFile, workiq, type Ctx, type DocPages, type GroundingItem, type PathKey, type PathRun, type Step } from "./pipeline.ts";

/** Same values as the sample, for every path: 12 model turns, a 10-minute deadline, 5 documents and 8 passages. */
export const agentBudgets = { maxTurns: 12, deadlineMs: 600_000, documents: 5, passages: 8 };
/** Searches per path (retrieve, and semantic_search for B): same cap for A, B and C, chosen in the UI. */
export const searchLimits = { min: 1, max: 5, default: 2 };
export const isSearch = (name: string, operation: string) => name === "retrieve" || operation === "/sharepoint/semantic_search";
export const searchLimitMessage = (max: number) => `Search limit reached (${max} search(es) for this run): no more retrieve or semantic_search. Answer with what you have.`;
/** Characters of each semantic_search passage sent to the model (the full text stays visible in the trace). */
export const passageChars = 600;

const fullDocumentTool: ToolSpec = { type: "function", function: { name: "read_full_document",
  description: "Read every page of one document returned by retrieve in the profile. Returns the text page by page, with page numbers, within a character budget (truncated is true when the budget cut it).",
  parameters: { type: "object", properties: { driveId: { type: "string", description: "driveId from the retrieve result" },
    itemId: { type: "string", description: "itemId from the retrieve result" } }, required: ["driveId", "itemId"], additionalProperties: false } } };

const answerFormat = `## Answer format

- Answer in the language of the question, only from what the tools returned. Say so when the documents do not contain the answer.
- Cite every fact with [n] and end with a list titled "Sources", one line per source: "[n] Document title, p. X - URL". Give a page (or a range X-Y) only when a tool returned page numbers for that text; otherwise omit ", p. X".`;

/** Common part of the system prompt; only the capability section differs between paths. */
export function agentSystemPrompt(kind: PathKey, skill: string, scope: Scope, limits = agentBudgets, fullChars = budgets.fullContextChars,
  maxSearches = searchLimits.default): string {
  const urls = scope.urls.map((url) => `  - ${url}`).join("\n");
  const capability = kind === "b" ? skill.trim()
    : kind === "a" ? `# Generic Work IQ grounding

You have one tool: retrieve (strategy "grounding", OneDriveAndSharePoint). It returns indexed excerpts of the files the user can read.
No location filter is available: items_by_url is removed from your calls. You may call retrieve again with other phrasings when the excerpts are not enough.`
      : `# Full-document reading

You have two tools: retrieve, restricted to the profile below (items_by_url is set to the profile), and read_full_document(driveId, itemId), which returns every page of one retrieved document with its page numbers.
Find the candidate documents with retrieve, then read the relevant ones in full with read_full_document and answer from their pages. The full-document budget is ${fullChars} characters for the whole run.`;
  const scopeLines = kind === "a" ? "- No scope profile: the search covers everything the user can read."
    : `- Scope profile: ${scope.name}
- Search only these SharePoint locations. Pass exactly these in retrieve's OneDriveAndSharePoint items_by_url (or a subset):
${urls}`;
  return `${capability}

## This run

${scopeLines}
- Read at most ${limits.documents} distinct documents in total, including failed attempts.${kind === "b" ? `
- Use at most the ${limits.passages} most relevant passages from each semantic_search.` : ""}
- You may run at most ${maxSearches} search(es) in total (${kind === "b" ? "retrieve and semantic_search calls" : "retrieve calls"}); further searches are refused. Plan your searches from the start: one precise query per need, several independent calls in the same turn when useful.
- You have ${limits.maxTurns} turns. Answer before you run out.

${answerFormat}`;
}

/** Reporting only, as in the sample: whether a retrieve call stayed within the profile. */
export function retrieveInScope(args: Record<string, unknown>, scope: Scope): boolean {
  const capabilities = Array.isArray(args.capabilities) ? args.capabilities as Record<string, unknown>[] : [];
  const urls = capabilities.flatMap((c) => c.name === "OneDriveAndSharePoint" && Array.isArray(c.items_by_url) ?
    (c.items_by_url as { url?: unknown }[]).map((i) => typeof i.url === "string" ? i.url : undefined) : [undefined]);
  return urls.length > 0 && urls.every((url) => url !== undefined && inScope(url, scope));
}

/** A: no location filter. Returns the arguments actually sent and whether items_by_url had to be removed. */
function withoutFilter(args: Record<string, unknown>): { args: Record<string, unknown>; changed: boolean } {
  let changed = false;
  const capabilities = (Array.isArray(args.capabilities) ? args.capabilities as Record<string, unknown>[] : [{ name: "OneDriveAndSharePoint" }])
    .map((c) => {
      if (!("items_by_url" in c)) return c;
      changed = true;
      const { items_by_url: _, ...rest } = c;
      return rest;
    });
  return { args: { ...args, capabilities }, changed };
}

/** C: always the profile. Returns the arguments actually sent and whether the profile had to be imposed. */
function withProfile(args: Record<string, unknown>, scope: Scope): { args: Record<string, unknown>; changed: boolean } {
  if (retrieveInScope(args, scope)) return { args, changed: false };
  return { args: { ...args, capabilities: [{ name: "OneDriveAndSharePoint", items_by_url: scope.urls.map((url) => ({ url })) }] }, changed: true };
}

interface AgentDoc { title: string; url?: string; paginated: boolean; pages: Map<number, string>; sent: Set<number>; sentChars: number }

const jsonBodyOf = (args: Record<string, unknown>): Record<string, unknown> => {
  const body = args.jsonBody;
  if (typeof body === "string") {
    try { return JSON.parse(body) as Record<string, unknown>; } catch { return {}; }
  }
  return body && typeof body === "object" ? body as Record<string, unknown> : {};
};

const sentToModel = l("Renvoyé au modèle (résultat d'outil)", "Returned to the model (tool result)");
const toolNames: Record<PathKey, string[]> = { a: ["retrieve"], b: ["retrieve", "call_function"], c: ["retrieve", "read_full_document"] };

export async function runAgent(parent: Ctx, path: PathRun, prompt: string, scope: Scope, skill: string, kind: PathKey = "b"):
  Promise<{ files: RetrievedFile[]; outOfScope: number }> {
  const P = kind.toUpperCase();
  const maxSearches = parent.maxSearches ?? searchLimits.default;
  // The sample's deadline: one question is bounded in time, on top of the comparison's own cancellation.
  const ctx: Ctx = { ...parent, signal: AbortSignal.any([parent.signal, AbortSignal.timeout(agentBudgets.deadlineMs)]) };
  const workiqTools: ToolSpec[] = parent.session.tools.filter((tool) => toolNames[kind].includes(tool.name)).map((tool) => ({ type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.inputSchema ?? { type: "object" } } }));
  const tools = kind === "c" ? [...workiqTools, fullDocumentTool] : workiqTools;
  const messages: ChatMessage[] = [
    { role: "system", content: agentSystemPrompt(kind, skill, scope, agentBudgets, budgets.fullContextChars, maxSearches) },
    { role: "user", content: prompt },
  ];
  const files = new Map<string, RetrievedFile>();
  const docs = new Map<string, AgentDoc>();
  const siteKeys = new Map<string, Promise<string>>();
  const fullRead = new Set<string>();
  let fullChars = 0;
  let outOfScope = 0;
  path.turns = 0;
  path.toolCalls = 0;
  path.scopeWarnings = 0;
  path.searches = 0;
  path.searchesRefused = 0;
  path.workiqActions = 0;
  path.workiqCredits = 0;
  path.truncated = kind === "c" ? false : undefined;
  const count = (trace?: ModelCall) => {
    if (!trace?.request) return;
    path.llmCalls += 1;
    path.llmChars += trace.sent?.total ?? inputChars(trace.request.input);
    if (trace.usage) {
      const u = path.usage ??= { input: 0, cached: 0, output: 0, reasoning: 0 };
      u.input += trace.usage.input; u.cached += trace.usage.cached; u.output += trace.usage.output; u.reasoning += trace.usage.reasoning;
    }
  };
  // Server-side state (previous_response_id) unless disabled or refused by the endpoint; replay is then shown as such.
  let chaining = process.env.WQ_STATE !== "replay";
  let previousResponseId: string | undefined;
  let seen = 0;
  path.state = chaining ? "chained" : "replay";
  if (!chaining) path.stateNote = l("WQ_STATE=replay : tout l'historique est renvoyé à chaque tour.", "WQ_STATE=replay: the whole history is resent every turn.");
  const docOf = (itemId: string, file?: RetrievedFile): AgentDoc => {
    const doc = docs.get(itemId) ?? { title: file?.title ?? itemId, url: file?.webUrl, paginated: file ? isPaginated(file) : true,
      pages: new Map<number, string>(), sent: new Set<number>(), sentChars: 0 };
    docs.set(itemId, doc);
    return doc;
  };

  /** C's local tool: site key once per site, then every page in batches of 25, returned whole within the run's budget. */
  const readFull = async (step: Step, args: Record<string, unknown>): Promise<string> => {
    const itemId = String(args.itemId ?? "");
    const file = files.get(itemId);
    if (!file || file.driveId !== args.driveId || !file.webUrl || resultLocation(file.webUrl, scope) === "out") {
      throw new Error("read_full_document only reads documents returned by retrieve within the profile (use their driveId and itemId)");
    }
    if (!fullRead.has(itemId) && fullRead.size >= agentBudgets.documents) throw new Error(`Document budget reached (${agentBudgets.documents} documents)`);
    fullRead.add(itemId);
    const site = siteUrlOf(file.webUrl)!;
    if (!siteKeys.has(site)) {
      siteKeys.set(site, (async () => {
        const keyStep = newStep(path, { id: `${step.id}.0`, turn: step.turn, label: l("Clé du site (côté serveur, pour read_full_document)", "Site key (server side, for read_full_document)"),
          operation: "/sharepoint/get_site_key", scope: l(site, site), filtered: true });
        const key = siteKey(await workiq(ctx, path, keyStep, "call_function", { functionUrl: "/sharepoint/get_site_key", jsonBody: { siteUrl: site } }));
        if (!key) { keyStep.status = "error"; keyStep.error = "Site key not found in the Work IQ response"; throw new Error(keyStep.error); }
        keyStep.status = "done";
        keyStep.grounding.push({ kind: "site-key", text: key, fed: false, use: l("Identifiant technique : non transmis au modèle", "Technical identifier: not sent to the model") });
        return key;
      })());
    }
    const key = await siteKeys.get(site)!;
    const result = await readWholeFile(ctx, path, step.id, file, key, step.turn);
    const doc = docOf(itemId, file);
    const pages: { pageNumber: number; text: string }[] = [];
    let truncated = false;
    for (const page of [...result.pages.keys()].sort((x, y) => x - y)) {
      const text = result.pages.get(page)!;
      doc.pages.set(page, text);
      const item = result.items.get(page)!;
      const room = budgets.fullContextChars - fullChars;
      if (room <= 0) {
        truncated = true;
        item.use = l("Lue, non renvoyée au modèle : budget du document complet atteint", "Read, not returned to the model: full-document budget reached");
        continue;
      }
      const kept = text.length > room ? text.slice(0, room) : text;
      if (kept.length < text.length) truncated = true;
      fullChars += kept.length;
      pages.push({ pageNumber: page, text: kept });
      doc.sent.add(page);
      doc.sentChars += kept.length;
      item.fed = true;
      item.truncated = kept.length < text.length;
      item.use = item.truncated ? l("Renvoyée au modèle, coupée par le budget", "Returned to the model, cut by the budget") : l("Renvoyée entière au modèle", "Returned whole to the model");
      if (!result.paginated) item.block = { of: result.blocks, sections: [] };
    }
    if (truncated) path.truncated = true;
    step.note = l(`${result.pages.size} ${result.paginated ? "page(s)" : "bloc(s) Work IQ"} lue(s), ${pages.length} renvoyée(s) au modèle${truncated ? " (tronqué par le budget)" : ""}`,
      `${result.pages.size} ${result.paginated ? "page(s)" : "Work IQ block(s)"} read, ${pages.length} returned to the model${truncated ? " (truncated by the budget)" : ""}`);
    return JSON.stringify({ title: file.title, webUrl: file.webUrl, pagination: result.paginated ? "pages" : "Work IQ blocks (not printed pages)",
      pageCount: result.pages.size, truncated, pages });
  };

  const runTool = async (turn: number, index: number, call: ToolCall): Promise<string> => {
    let args: Record<string, unknown> = {};
    let parseError: string | undefined;
    try {
      args = JSON.parse(call.function.arguments || "{}") as Record<string, unknown>;
    } catch {
      parseError = "Error: tool arguments are not valid JSON";
    }
    const name = call.function.name;
    const body = jsonBodyOf(args);
    const operation = name === "call_function" ? String(args.functionUrl ?? "call_function") : name;
    let sent = args;
    let rewrite: L | undefined;
    if (name === "retrieve" && kind === "a") {
      const r = withoutFilter(args);
      sent = r.args;
      if (r.changed) rewrite = l("items_by_url retiré : A n'a pas de filtre de lieu", "items_by_url removed: A has no location filter");
    } else if (name === "retrieve" && kind === "c") {
      const r = withProfile(args, scope);
      sent = r.args;
      if (r.changed) rewrite = l("items_by_url imposé au profil : C ne cherche que dans le profil", "items_by_url set to the profile: C only searches the profile");
    }
    const filtered = name === "retrieve" ? kind !== "a" && retrieveInScope(sent, scope) : name !== "retrieve";
    const step = newStep(path, { id: `${P}${turn}.${index}`, turn,
      label: l(`Appel d'outil émis par le modèle : ${operation}`, `Tool call emitted by the model: ${operation}`),
      operation, filtered, toolCall: { id: call.id, name, arguments: call.function.arguments },
      query: name === "retrieve" ? String(args.query ?? "") : typeof body.searchTerm === "string" ? body.searchTerm : undefined,
      scope: name === "retrieve"
        ? kind === "a" ? l("Aucun filtre de lieu (items_by_url absent ou retiré)", "No location filter (items_by_url absent or removed)")
          : kind === "c" ? l("items_by_url = profil (imposé par le parcours C)", "items_by_url = profile (enforced by path C)")
            : filtered ? l("items_by_url dans le profil", "items_by_url within the profile")
              : l("Hors profil ou sans items_by_url : signalé (garde de périmètre du sample, non bloquant)", "Outside the profile or no items_by_url: flagged (sample scope guard, not blocking)")
        : name === "read_full_document" ? l("Outil local : get_document_pages par lots de 25, toutes les pages", "Local tool: get_document_pages in batches of 25, every page")
          : l(`Paramètres choisis par le modèle (jsonBody)`, `Parameters chosen by the model (jsonBody)`) });
    path.toolCalls! += 1;
    const finish = (content: string) => { step.toolResult = content; return content; };
    const refuse = (message: string) => {
      step.status = "error";
      step.error = message;
      step.note = l("Refusé par la liste d'outils autorisés de ce parcours", "Refused by this path's tool allow list");
      return finish(`Error: ${message}`);
    };
    if (parseError) {
      step.status = "error";
      step.error = parseError;
      return finish(parseError);
    }
    // Refused, never rewritten: the model sees the refusal and can continue.
    if (!tools.some((tool) => tool.function.name === name)) {
      return refuse(`Tool ${name} is not available. Use: ${tools.map((tool) => tool.function.name).join(", ")}`);
    }
    if (name === "read_full_document") {
      step.startMs = Math.round(performance.now() - ctx.t0);
      try {
        const content = await readFull(step, args);
        step.status = "done";
        return finish(content);
      } catch (error) {
        step.status = "error";
        step.error = errorMessage(error);
        return finish(`Error: ${step.error}`);
      } finally {
        step.durationMs = Math.round(performance.now() - ctx.t0) - step.startMs;
      }
    }
    try {
      checkToolCall(name, args);
    } catch (error) {
      return refuse(errorMessage(error));
    }
    // Search cap, counted synchronously so that parallel calls of one turn are allotted in the model's order.
    if (isSearch(name, operation)) {
      if (path.searches! >= maxSearches) {
        path.searchesRefused! += 1;
        step.status = "error";
        step.error = searchLimitMessage(maxSearches);
        step.note = l(`Refusé : limite de ${maxSearches} recherche(s) par parcours atteinte, Work IQ non appelé`, `Refused: the ${maxSearches}-search limit per path was reached, Work IQ not called`);
        return finish(`Error: ${step.error}`);
      }
      path.searches! += 1;
    }
    if (kind === "b" && name === "retrieve" && !filtered) path.scopeWarnings! += 1;
    let data: unknown;
    try {
      data = await workiq(ctx, path, step, name, sent);
    } catch (error) {
      return finish(`Error: ${errorMessage(error)}`);
    }
    // Unwrapped Work IQ payload (structuredContent, or call_function's data[].text JSON), readable and unchanged,
    // except semantic_search: the sample's passage budget, each passage reduced to a pointer (pages, score, bounded excerpt).
    const all = operation === "/sharepoint/semantic_search" ? passages(data) : [];
    const kept = [...all].sort((x, y) => (y.score ?? 0) - (x.score ?? 0)).slice(0, agentBudgets.passages);
    const pointer = (p: (typeof all)[number]) => ({ ...(p.pageNumbers?.length ? { pageNumbers: p.pageNumbers } : {}),
      ...(p.score !== undefined ? { score: p.score } : {}), excerpt: p.text.length > passageChars ? `${p.text.slice(0, passageChars)}…` : p.text });
    const raw = typeof data === "string" ? data : JSON.stringify(data);
    const content = operation === "/sharepoint/semantic_search" && typeof data !== "string"
      ? JSON.stringify({ itemId: body.itemId, totalPassages: all.length, passagesSent: kept.length, passageChars,
        note: "Passages are pointers: read the designated pages with get_document_pages before answering.", passages: kept.map(pointer) })
      : raw;
    if (content !== raw) step.trimmed = { rawChars: raw.length, sentChars: content.length, passages: all.length, kept: kept.length, passageChars };
    const items: GroundingItem[] = [];
    if (name === "retrieve") {
      for (const file of retrievedFiles(data)) {
        if (file.itemId) files.set(file.itemId, file);
        const out = kind !== "a" && (!file.webUrl || resultLocation(file.webUrl, scope) === "out");
        if (out) outOfScope++;
        items.push({ kind: "excerpt", title: file.title, url: file.webUrl, text: file.excerpt, fed: true, use: sentToModel, outOfScope: out });
      }
    } else if (operation === "/sharepoint/get_site_key") {
      const key = siteKey(data);
      if (key) items.push({ kind: "site-key", text: key, fed: true, use: sentToModel });
    } else if (operation === "/sharepoint/semantic_search") {
      for (const passage of all) {
        const fed = kept.includes(passage);
        items.push({ kind: "passage", title: files.get(String(body.itemId))?.title, text: passage.text, pages: passage.pageNumbers,
          score: passage.score, fed, use: fed ? sentToModel : l(`Non transmis : au-delà du budget de ${agentBudgets.passages} passages`, `Not sent: beyond the ${agentBudgets.passages}-passage budget`) });
      }
    } else if (operation === "/sharepoint/get_table_of_contents") {
      const toc = tableOfContents(data);
      if (toc.length) items.push({ kind: "toc", title: files.get(String(body.itemId))?.title,
        text: toc.map((entry) => `${entry.title}${entry.startPage ? ` (p. ${entry.startPage}${entry.endPage ? `–${entry.endPage}` : ""})` : ""}`).join("\n"),
        fed: true, use: sentToModel });
    } else if (operation === "/sharepoint/get_document_pages") {
      const itemId = String(body.itemId ?? "");
      const doc = docOf(itemId, files.get(itemId));
      for (const page of pageTexts(data)) {
        doc.pages.set(page.pageNumber, page.text);
        doc.sent.add(page.pageNumber);
        doc.sentChars += page.text.length;
        items.push({ kind: "page", title: doc.title, url: doc.url, text: page.text, pages: [page.pageNumber], fed: true, use: sentToModel,
          ...(doc.paginated ? {} : { block: { sections: [] } }) });
      }
    }
    step.grounding.push(...items);
    step.status = "done";
    const t = step.trimmed;
    const trim = t ? l(` ; réduit de ${t.rawChars} : ${t.kept}/${t.passages} passage(s) (budget ${agentBudgets.passages}), extrait de ${t.passageChars} caractères max. par passage`,
      `; reduced from ${t.rawChars}: ${t.kept}/${t.passages} passage(s) (budget ${agentBudgets.passages}), excerpt of at most ${t.passageChars} characters per passage`) : l("", "");
    step.note = l(`${rewrite ? `${rewrite.fr}. ` : ""}${items.length} élément(s) lisible(s), ${content.length} caractères renvoyés au modèle${trim.fr}`,
      `${rewrite ? `${rewrite.en}. ` : ""}${items.length} readable item(s), ${content.length} characters returned to the model${trim.en}`);
    return finish(content);
  };

  for (let turn = 1; ; turn++) {
    const step = newStep(path, { id: `${P}${turn}`, turn, label: l(`Tour ${turn} du modèle`, `Model turn ${turn}`), operation: "responses",
      scope: l(`${messages.length} message(s) ; outils : ${tools.map((t) => t.function.name).join(", ")}`,
        `${messages.length} message(s); tools: ${tools.map((t) => t.function.name).join(", ")}`), filtered: false });
    step.startMs = Math.round(performance.now() - ctx.t0);
    let reply: Awaited<ReturnType<Ctx["chat"]>>;
    try {
      try {
        reply = await ctx.chat(messages, ctx.signal, tools, chaining && previousResponseId ? { previousResponseId, seen } : { seen });
      } catch (error) {
        const refused = chaining && previousResponseId && error instanceof ModelError && error.trace.status === 400
          && /previous_response|store/iu.test(error.message);
        if (!refused) throw error;
        // Visible fallback: the endpoint refuses chaining, so the history is resent from now on.
        count(error.trace);
        chaining = false;
        path.state = "replay";
        path.stateNote = l(`previous_response_id refusé par l'endpoint (${error.message.slice(0, 160)}) : l'historique complet est renvoyé à chaque tour.`,
          `previous_response_id refused by the endpoint (${error.message.slice(0, 160)}): the whole history is resent every turn.`);
        reply = await ctx.chat(messages, ctx.signal, tools, { seen });
      }
      step.model = reply.trace;
      count(reply.trace);
      previousResponseId = reply.trace.responseId;
    } catch (error) {
      step.model = (error as { trace?: ModelCall }).trace;
      count(step.model);
      step.status = "error";
      step.error = errorMessage(error);
      if (ctx.signal.aborted && !parent.signal.aborted) path.stopped = "deadline";
      throw error;
    } finally {
      step.durationMs = Math.round(performance.now() - ctx.t0) - step.startMs;
    }
    path.turns = turn;
    step.status = "done";
    messages.push({ role: "assistant", content: reply.text || null, output: reply.output, ...(reply.toolCalls.length ? { tool_calls: reply.toolCalls } : {}) });
    seen = messages.length;
    if (!reply.toolCalls.length) {
      path.answer = reply.text;
      step.note = l("Réponse finale du modèle", "Model's final answer");
      break;
    }
    step.note = l(`${reply.toolCalls.length} appel(s) d'outil demandé(s)`, `${reply.toolCalls.length} tool call(s) requested`);
    if (turn >= agentBudgets.maxTurns) {
      // As in the sample: the graph stops at the turn limit without running the last tool calls.
      path.stopped = "turns";
      path.status = "error";
      path.error = `Arrêt : limite de ${agentBudgets.maxTurns} tours atteinte avant une réponse finale / Stopped: the ${agentBudgets.maxTurns}-turn limit was reached before a final answer`;
      break;
    }
    const results = await Promise.all(reply.toolCalls.map((call, index) => runTool(turn, index + 1, call)));
    reply.toolCalls.forEach((call, index) => messages.push({ role: "tool", tool_call_id: call.id, content: results[index]! }));
  }

  path.contextChars = messages.reduce((n, m) => n + (m.role === "tool" ? m.content.length : 0), 0);
  path.pages = [...docs.values()].map((doc): DocPages => {
    const read = [...doc.pages.keys()].sort((x, y) => x - y);
    return { title: doc.title, url: doc.url, paginated: doc.paginated, read, readChars: [...doc.pages.values()].reduce((n, text) => n + text.length, 0),
      sent: [...doc.sent].sort((x, y) => x - y), sentChars: doc.sentChars };
  });
  const sourceDocs = [...docs.values()].map((doc) => ({ ...doc, pages: new Map([...doc.pages].filter(([page]) => doc.sent.has(page))) }));
  path.sources = path.answer ? answerSources(path.answer, sourceDocs, [...files.values()]) : [];
  return { files: [...files.values()], outOfScope };
}
