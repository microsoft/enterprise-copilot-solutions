// Test doubles only: a Work IQ-like MCP server over the real Streamable HTTP transport and an OpenAI-like model.
import { createServer, type IncomingMessage, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { fileURLToPath } from "node:url";
import { loadUseCases, pageText as ucPageText, type UseCase } from "../server/usecase.ts";

export const tenantHost = "https://example.sharepoint.com";
export const financeLibrary = `${tenantHost}/sites/Finance/Shared%20Documents`;

export interface RecordedCall {
  name: string;
  args: Record<string, unknown>;
  authorization?: string;
}

export interface Scenario {
  failUnscopedRetrieve?: boolean;
  /** Agent (B): first turn asks for tools outside the allow lists (do_action, call_function /me/messages). */
  agentBadTool?: boolean;
  /** Agent (B): retrieve without items_by_url (outside the profile). */
  agentUnscoped?: boolean;
  /** Agent (B): never answers, keeps calling retrieve (turn limit). */
  agentLoop?: boolean;
  modelStatus?: number;
  /** Live shapes: semantic_search matches `{ index, score, text }` without pages, TOC `{ level, title }` only. */
  livePassageShape?: boolean;
  /** get_document_pages returns no page text. */
  emptyPages?: boolean;
  /** Synthetic deep use case: a grid question makes both searches return its Northwind document (FR or EN), with live shapes. */
  deepCase?: boolean;
  /** Live DOCX shape: Doc.aspx link to a .docx, Work IQ exposes the 35-page document as 2 blocks (`missingPageNumbers` beyond). */
  flatDocx?: boolean;
  /** Live PDF shape: each page comes back as several fragments; `pageCount` counts fragments, no `missingPageNumbers`. */
  pdfFragments?: boolean;
  /** Agent A asks for items_by_url anyway (the path must remove it). */
  agentAFilter?: boolean;
  /** Agent C reads a document id that retrieve did not return. */
  agentCForeign?: boolean;
  /** The model deployment has no /v1/responses (404). */
  responsesUnsupported?: boolean;
  /** semantic_search returns 10 extra long, low-score passages (passage budget and excerpt bound). */
  manyPassages?: boolean;
  /** The endpoint refuses previous_response_id (400): the agent must fall back to replay, visibly. */
  noChaining?: boolean;
}

// Real Work IQ often returns Doc.aspx links that only reveal the site; `docAspx` reproduces that shape.
// Live PDFs open in viewer.aspx with no extension anywhere (`viewer`).
const file = (title: string, site: string, item: string, markdown: string, docAspx: boolean | "viewer" = false) => ({
  title, webUrl: docAspx === "viewer"
    ? `${tenantHost}/sites/${site}/_layouts/15/viewer.aspx?sourcedoc=%7B${item}%7D&web=1`
    : docAspx
    ? `${tenantHost}/sites/${site}/_layouts/15/Doc.aspx?sourcedoc=%7B${item}%7D&file=${encodeURIComponent(title)}.docx&action=default`
    : `${tenantHost}/sites/${site}/Shared%20Documents/${encodeURIComponent(title)}.pdf`,
  driveId: `drive-${site}`, itemId: item, markdown, sensitivityLabel: "Général",
});

export function retrieveResponse(args: Record<string, unknown>, scenario: Scenario = {}) {
  const capability = (args.capabilities as { items_by_url?: unknown }[] | undefined)?.[0];
  const query = String(args.query);
  const useCase = scenario.deepCase ? caseOfQuestion(query) : undefined;
  if (useCase) {
    // Same documents in every path: A gets indexed excerpts (opening pages), B and C get the files to read.
    // A multi-document question returns its expected documents (manual, amendment, grid), the manual first.
    const question = useCase.questions.find((q) => q.question === query.trim())!;
    const docs = question.documents?.length
      ? [useCase, ...question.documents.filter((id) => id !== useCase.id).map((id) => useCases.find((u) => u.id === id)!)] : [useCase];
    const found = docs.map((doc) => file(doc.fileName.replace(/\.docx$/u, ""), "Finance", deepItem(doc), ucPageText(doc, 1)!,
      scenario.flatDocx ? true : scenario.pdfFragments ? "viewer" : false));
    return { "application/vnd.ms-workiq.retrieval": { results: capability?.items_by_url ? found
      : [...found, file("Actualité séminaire", "Communication", "item-news", "Dîner d'équipe du séminaire.")] } };
  }
  const results = capability?.items_by_url ? [
    file("Politique de frais", "Finance", "item-policy", `Extrait indexé (profil) pour « ${query} » : les repas sont remboursés selon un plafond.`),
    file("Procédure exceptions", "Finance", "item-exceptions", `Extrait indexé : les exceptions nécessitent un accord.`, true),
    file("Note RH", "RH", "item-hr", "Extrait hors profil renvoyé malgré le filtre.", true),
  ] : [
    file("Politique de frais", "Finance", "item-policy", `Extrait indexé (sans filtre) pour « ${query} » : un plafond s'applique.`),
    file("Actualité séminaire", "Communication", "item-news", "Dîner d'équipe du séminaire."),
  ];
  return { "application/vnd.ms-workiq.retrieval": { results } };
}

export const pageText = (item: string, page: number) => `Texte réel de la page ${page} du fichier ${item} : plafond de 30 unités, accord écrit préalable.`;

/** Document lengths in the doubles: reading beyond the end returns fewer pages, like a real short document. */
export const pageCount: Record<string, number> = { "item-policy": 12, "item-exceptions": 5 };

/** Default corpus only: the series compendium (200 pages) is graded by unit tests, not simulated by the doubles. */
export const useCases = loadUseCases(fileURLToPath(new URL("../usecase", import.meta.url))).filter((u) => !u.series?.length);
const deepItem = (useCase: UseCase) => useCase.role === "supplement" ? `item-${useCase.id}` : `item-northwind-${useCase.lang}`;
const questionOf = (text: unknown) => useCases.flatMap((u) => u.questions).find((q) => q.question === text);
/** Pages of this document that answer the question: its facts' pages for a multi-document question, else the question's pages. */
const answerPages = (useCase: UseCase, text: unknown) => {
  const question = questionOf(text);
  if (!question) return [1];
  if (!question.documents?.length) return question.pages;
  const pages = [...new Set(question.facts.filter((f) => f.doc === useCase.id).map((f) => f.page!))].sort((x, y) => x - y);
  return pages.length ? pages : [1];
};
const caseOfQuestion = (text: unknown) => useCases.find((u) => u.questions.some((q) => q.question === String(text).trim()));
const caseOfItem = (item: unknown) => useCases.find((u) => deepItem(u) === item);

const liveSearch = (body: Record<string, unknown>, matches: { index: number; score: number; text: string }[]) => ({
  data: { filesSearched: 1, filesWithMatches: matches.length ? 1 : 0, totalMatches: matches.length, results: [{ fileName: String(body.itemId),
    filePath: "", identifier: String(body.itemId), matchCount: matches.length, success: true, matches }] } });

function deepFunction(functionUrl: string, body: Record<string, unknown>, useCase: UseCase, flat = false, fragments = false, many = false) {
  if (functionUrl === "/sharepoint/semantic_search" && fragments && many) {
    const page = answerPages(useCase, body.searchTerm)[0]!;
    const filler = (p: number) => ucPageText(useCase, p)!.replace(/\s+/gu, " ").repeat(4).slice(0, 1500);
    return liveSearch(body, [
      { index: 0, score: 0.82, text: filler(page), pageNumbers: [page - 1, page, page + 1].filter((p) => p >= 1) },
      ...Array.from({ length: 11 }, (_, i) => ({ index: i + 1, score: 0.8 - i * 0.01, text: filler(1 + ((i * 3) % useCase.pages.length)),
        pageNumbers: [1 + ((i * 3) % useCase.pages.length)] })),
    ] as never);
  }
  if (functionUrl === "/sharepoint/semantic_search" && fragments) {
    // Live PDF shape: each match designates a range of pages; the best match covers the answer page, a weaker one the opening pages.
    const page = answerPages(useCase, body.searchTerm)[0]!;
    const range = (from: number) => [from, from + 1, from + 2, from + 3].filter((p) => p >= 1 && p <= useCase.pages.length);
    return liveSearch(body, [
      { index: 0, score: 0.7, text: ucPageText(useCase, 2)!.split("\n").slice(0, 3).join(" "), pageNumbers: range(1) },
      { index: 1, score: 0.8, text: ucPageText(useCase, page)!.split("\n").slice(0, 3).join(" "), pageNumbers: range(page - 2) },
    ] as never);
  }
  if (functionUrl === "/sharepoint/semantic_search") {
    // Live shape: text fragments without page numbers, copied from the pages that answer the question.
    const pages = answerPages(useCase, body.searchTerm);
    return liveSearch(body, pages.map((page, index) => ({ index, score: 0.8 - index * 0.1,
      text: ucPageText(useCase, page)!.split("\n").slice(0, 3).join(" ") })));
  }
  if (functionUrl === "/sharepoint/get_document_pages") {
    const asked = body.pageNumbers as number[];
    if (flat) {
      const split = Math.ceil(useCase.pages.length / 2);
      const block = (from: number, to: number) => useCase.pages.slice(from, to).map((_, i) => ucPageText(useCase, from + i + 1)).join("\n");
      const blocks = [block(0, split), block(split, useCase.pages.length)];
      return { driveId: body.driveId, itemId: body.itemId, pageCount: 2, missingPageNumbers: asked.filter((n) => n > 2),
        pages: asked.filter((n) => n <= 2).map((pageNumber) => ({ pageNumber, text: blocks[pageNumber - 1]! })) };
    }
    if (fragments) {
      const pages = asked.filter((n) => n <= useCase.pages.length).flatMap((pageNumber) => {
        const lines = ucPageText(useCase, pageNumber)!.split("\n");
        const half = Math.ceil(lines.length / 2);
        return [lines.slice(0, half), lines.slice(half)].filter((part) => part.length).map((part) => ({ pageNumber, text: part.join("\n") }));
      });
      return { driveId: body.driveId, itemId: body.itemId, pageCount: pages.length, pages, success: true };
    }
    return { pageCount: useCase.pages.length, missingPageNumbers: asked.filter((n) => n > useCase.pages.length),
      pages: asked.filter((n) => n <= useCase.pages.length).map((pageNumber) => ({ pageNumber, text: ucPageText(useCase, pageNumber)! })) };
  }
  return undefined;
}

function functionResponse(functionUrl: string, body: Record<string, unknown>, scenario: Scenario = {}) {
  const deepDoc = scenario.deepCase ? caseOfItem(body.itemId) : undefined;
  if (deepDoc) {
    const deep = deepFunction(functionUrl, body, deepDoc, scenario.flatDocx, scenario.pdfFragments, scenario.manyPassages);
    if (deep) return deep;
  }
  if (scenario.livePassageShape && functionUrl === "/sharepoint/semantic_search") {
    // Fragment copied from page 3 of the file, without its page number (live shape).
    return liveSearch(body, [{ index: 0, score: 0.78, text: pageText(String(body.itemId), 3) }]);
  }
  if (scenario.livePassageShape && functionUrl === "/sharepoint/get_table_of_contents") {
    return { driveId: String(body.driveId), itemId: String(body.itemId), fileName: "doc.docx",
      tableOfContents: [{ level: 1, title: "Remboursement des repas" }, { level: 2, title: "Annexes" }] };
  }
  if (scenario.emptyPages && functionUrl === "/sharepoint/get_document_pages") return { pages: [] };
  switch (functionUrl) {
    case "/sharepoint/get_site_key":
      return { webUrl: String(body.siteUrl), siteKey: `key-for-${String(body.siteUrl).split("/").at(-1)}`, sparkToolsVersion: "double" };
    case "/sharepoint/semantic_search":
      return body.itemId === "item-exceptions" ? { passages: [] } : { passages: [
        { text: `Passage sur ${String(body.searchTerm).slice(0, 40)}`, score: 0.9, pageNumbers: [2] },
        { text: "Passage secondaire", score: 0.7, pageNumbers: [3] },
        { text: "Passage faible", score: 0.1, pageNumbers: [9] },
        { text: "Passage très faible", score: 0.05, pageNumbers: [10] },
        { text: "Passage négligeable", score: 0.01, pageNumbers: [11] },
      ] };
    case "/sharepoint/get_table_of_contents":
      return { entries: [{ title: "Remboursement des repas", startPage: 4, endPage: 5 }, { title: "Annexes", startPage: 9 }] };
    case "/sharepoint/get_document_pages":
      return { pages: (body.pageNumbers as number[]).filter((n) => n <= (pageCount[String(body.itemId)] ?? 24))
        .map((pageNumber) => ({ pageNumber, text: pageText(String(body.itemId), pageNumber) })) };
    default:
      throw new Error(`unexpected function ${functionUrl}`);
  }
}

async function body(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : undefined;
}

async function listen(server: HttpServer): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

export async function startFakeWorkIQ(scenario: Scenario = {}) {
  const calls: RecordedCall[] = [];
  const http = createServer(async (req, res) => {
    if (req.method !== "POST") { res.writeHead(405).end(); return; }
    const authorization = req.headers.authorization;
    const server = new Server({ name: "fake-workiq", version: "0.0.0" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [
      { name: "retrieve", description: "Retrieve grounding data (double).", inputSchema: { type: "object" as const,
        properties: { query: { type: "string" }, strategy: { type: "string" }, capabilities: { type: "array", items: { type: "object" } } }, required: ["query"] } },
      { name: "call_function", description: "Call a Work IQ function (double).", inputSchema: { type: "object" as const,
        properties: { functionUrl: { type: "string" }, jsonBody: { type: "object" } }, required: ["functionUrl"] } },
      ...["do_action", "delete_entity"].map((name) => ({ name, inputSchema: { type: "object" as const } })),
    ] }));
    server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const args = (request.params.arguments ?? {}) as Record<string, unknown>;
      calls.push({ name: request.params.name, args, authorization });
      if (request.params.name === "retrieve") {
        const scoped = !!(args.capabilities as { items_by_url?: unknown }[] | undefined)?.[0]?.items_by_url;
        if (!scoped && scenario.failUnscopedRetrieve) {
          return { isError: true, content: [{ type: "text" as const, text: "Service Work IQ indisponible (double de test)" }] };
        }
        return { content: [], structuredContent: retrieveResponse(args, scenario) };
      }
      if (request.params.name === "call_function") {
        const jsonBody = (typeof args.jsonBody === "string" ? JSON.parse(args.jsonBody) : args.jsonBody) as Record<string, unknown>;
        const payload = { ...functionResponse(String(args.functionUrl), jsonBody, scenario), success: true };
        // Same envelope as the live service: empty content, payload serialized in structuredContent.data[].text.
        return { content: [], structuredContent: { "@workiq.untrustedContent": true, statusCode: 200,
          data: [{ type: "text" as const, text: JSON.stringify(payload) }] },
          _meta: { "workiq/contentSanitization": { version: 3, tool: "call_function", warningApplied: true } } };
      }
      return { isError: true, content: [{ type: "text" as const, text: "tool not allowed in double" }] };
    });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => { void transport.close(); void server.close(); });
    await server.connect(transport);
    await transport.handleRequest(req, res, await body(req));
  });
  const url = new URL(`${await listen(http)}/mcp`);
  return { url, calls, close: () => new Promise<void>((resolve) => { http.closeAllConnections(); http.close(() => resolve()); }) };
}

/** Live 400 (<model>, run Q1): chat/completions refuses function tools while reasoning is on. */
export const chatToolsRefusal = "Function tools with reasoning_effort are not supported for <model> in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.";

type InputItem = Record<string, any>;

/** Back from Responses input items to chat-like messages, to drive the scripted replies. */
function inputMessages(input: InputItem[]): AgentMessage[] {
  const out: AgentMessage[] = [];
  for (const item of input) {
    if (item.type === "function_call_output") out.push({ role: "tool", content: item.output, tool_call_id: item.call_id });
    else if (item.type === "function_call") {
      const last = out.at(-1);
      const call = { id: item.call_id, type: "function", function: { name: item.name, arguments: item.arguments } };
      if (last?.role === "assistant" && last.tool_calls) last.tool_calls.push(call);
      else out.push({ role: "assistant", content: null, tool_calls: [call] });
    } else if (item.type === "reasoning") continue;
    else if (item.role) out.push({ role: item.role, content: typeof item.content === "string" ? item.content : item.content?.map((p: any) => p.text).join("") ?? "" });
  }
  return out;
}

export async function startFakeModel(scenario: Scenario = {}) {
  const requests: { path: string; body: { model: string; input: InputItem[]; tools?: { type: string; name: string; parameters: any }[]; [k: string]: unknown };
    authorization?: string }[] = [];
  let seq = 0;
  // Like the real API with store: each response id keeps its full conversation (input then output) for previous_response_id.
  const stored = new Map<string, InputItem[]>();
  const http = createServer(async (req, res) => {
    const parsed = await body(req) as (typeof requests)[number]["body"];
    const path = new URL(req.url ?? "/", "http://x").pathname;
    requests.push({ path, body: parsed, authorization: req.headers.authorization });
    res.setHeader("content-type", "application/json");
    if (path.endsWith("/chat/completions")) {
      res.writeHead(parsed.tools ? 400 : 200).end(JSON.stringify(parsed.tools
        ? { error: { code: "invalid_request_error", message: chatToolsRefusal } }
        : { choices: [{ message: { role: "assistant", content: "chat/completions n'est plus utilisé" } }] }));
      return;
    }
    if (!path.endsWith("/responses") || scenario.responsesUnsupported) {
      res.writeHead(404).end(JSON.stringify({ error: { code: "404", message: "Resource not found" } }));
      return;
    }
    if (scenario.modelStatus && scenario.modelStatus >= 400) {
      res.writeHead(scenario.modelStatus).end(JSON.stringify({ error: { code: "double_failure", message: "Échec simulé par le double" } }));
      return;
    }
    let full = parsed.input;
    if (parsed.previous_response_id) {
      const previous = stored.get(String(parsed.previous_response_id));
      if (scenario.noChaining || !previous) {
        res.writeHead(400).end(JSON.stringify({ error: { code: "invalid_request_error", message: scenario.noChaining
          ? "previous_response_id is not supported for this deployment" : "Previous response not found" } }));
        return;
      }
      full = [...previous, ...parsed.input];
    }
    // Synthetic usage: about 4 characters per token; the stored part of a chained conversation counts as cached.
    const tokens = (items: unknown) => Math.ceil(JSON.stringify(items).length / 4);
    const respond = (output: unknown[]) => {
      const id = `resp_${++seq}`;
      stored.set(id, [...full, ...output] as typeof full);
      const input = tokens(full) + (parsed.tools ? tokens(parsed.tools) : 0);
      const cached = parsed.previous_response_id ? tokens(full.slice(0, full.length - parsed.input.length)) : 0;
      res.writeHead(200).end(JSON.stringify({ id, object: "response", status: "completed", model: parsed.model, reasoning: { effort: "medium" }, output,
        usage: { input_tokens: input, input_tokens_details: { cached_tokens: cached }, output_tokens: tokens(output), output_tokens_details: { reasoning_tokens: 7 }, total_tokens: input + tokens(output) } }));
    };
    const text = (content: string) => ({ type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: content, annotations: [] }] });
    const messages = inputMessages(full);
    if (parsed.tools) {
      // Every reasoning item the double emitted must come back unchanged, as the real API expects when replaying output.
      const reasoning = full.filter((x) => x.type === "reasoning");
      if (reasoning.some((x) => !/^rs_\d+$/u.test(x.id))) return void res.writeHead(400).end(JSON.stringify({ error: { message: "reasoning item altered" } }));
      const reply = agentReply(messages, scenario, parsed.tools.map((t) => t.name)) as { content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[] };
      if (reply.tool_calls?.length) {
        respond([{ type: "reasoning", id: `rs_${seq + 1}`, summary: [] },
          ...reply.tool_calls.map((call, k) => ({ type: "function_call", id: `fc_${seq + 1}_${k}`, call_id: call.id, name: call.function.name, arguments: call.function.arguments, status: "completed" }))]);
      } else respond([text(reply.content ?? "")]);
      return;
    }
    const system = messages[0]!.content!;
    const user = messages[1]!.content!;
    const kind = system.includes("pages de documents") || system.includes("document pages") ? "pages" : "extraits";
    let content = `Réponse du double fondée sur les ${kind} [1].`;
    if (scenario.deepCase && useCases.some((u) => u.questions.some((q) => user.includes(q.question)))) {
      // Echoes every source with its [n]: the grade then reflects what retrieval actually delivered.
      const blocks = [...user.matchAll(/<<<SOURCE (\d+) \|[^\n]*\n([\s\S]*?)\nSOURCE \1>>>/gu)];
      content = blocks.map(([, n, t]) => `${t!.replace(/\s+/gu, " ")} [${n}]`).join("\n") || "Aucune source.";
    }
    respond([text(content)]);
  });
  const baseUrl = await listen(http);
  return { baseUrl, requests, close: () => new Promise<void>((resolve) => { http.closeAllConnections(); http.close(() => resolve()); }) };
}

type AgentMessage = { role: string; content: string | null; tool_calls?: unknown[]; tool_call_id?: string };

/** Objects carrying `pageNumbers` (passages), best score first, whatever the nesting. */
function scoredPages(value: unknown, out: { score: number; pages: number[] }[] = []): { score: number; pages: number[] }[] {
  if (Array.isArray(value)) value.forEach((v) => scoredPages(v, out));
  else if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    if (Array.isArray(o.pageNumbers) && typeof o.score === "number") out.push({ score: o.score, pages: o.pageNumbers as number[] });
    Object.values(o).forEach((v) => scoredPages(v, out));
  }
  return out.sort((x, y) => y.score - x.score);
}

/**
 * Scripted tool-calling model for the agent path: retrieve in the profile, site key, semantic search, read the pages
 * the two best passages point to (plus the next page), then answer with the skill's "Sources" format.
 * Stateless: each turn is derived from the tool messages it receives, like a real model.
 */
function agentReply(messages: AgentMessage[], scenario: Scenario, toolNames: string[] = ["retrieve", "call_function"]) {
  if (!toolNames.includes("call_function")) return toolNames.includes("read_full_document") ? fullDocumentReply(messages, scenario) : groundingReply(messages, scenario);
  const user = messages.find((m) => m.role === "user")!.content!;
  const scopeUrl = messages[0]!.content!.match(/^ {2}- (https:\/\/\S+)$/mu)?.[1];
  const asked = messages.filter((m) => m.role === "assistant").length;
  const tools = messages.filter((m) => m.role === "tool").map((m) => { try { return JSON.parse(m.content!); } catch { return m.content; } });
  const call = (...calls: [string, Record<string, unknown>][]) => ({ role: "assistant", content: null,
    tool_calls: calls.map(([name, args], i) => ({ id: `call_${asked + 1}_${i + 1}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) });
  const final = (content: string) => ({ role: "assistant", content });
  const retrieve = () => call(["retrieve", { query: user, strategy: "grounding",
    capabilities: [{ name: "OneDriveAndSharePoint", ...(scenario.agentUnscoped ? {} : { items_by_url: [{ url: scopeUrl }] }) }] }]);
  if (scenario.agentLoop) return retrieve();
  if (scenario.agentBadTool && asked === 0) return call(["do_action", {}], ["call_function", { functionUrl: "/me/messages", jsonBody: {} }]);
  const skip = scenario.agentBadTool ? 2 : 0;
  const step = asked - (scenario.agentBadTool ? 1 : 0);
  const [found, key] = tools.slice(skip) as Record<string, any>[];
  const results = (found?.["application/vnd.ms-workiq.retrieval"]?.results ?? []) as Record<string, string>[];
  const withIds = results.filter((r) => r.driveId && r.itemId);
  // Several files only for a multi-document question of the deep case; otherwise the first file, as before.
  const files = scenario.deepCase && questionOf(user.trim())?.documents?.length ? withIds : withIds.slice(0, 1);
  const searches = tools.slice(skip + 2, skip + 2 + files.length) as Record<string, any>[];
  const reads = tools.slice(skip + 2 + files.length) as Record<string, any>[];
  if (step === 0) return retrieve();
  const file = files[0];
  if (!file) return final("Aucun document trouvé dans le profil.");
  const ids = (f: Record<string, string>) => ({ driveId: f.driveId, itemId: f.itemId });
  if (step === 1) return call(["call_function", { functionUrl: "/sharepoint/get_site_key", jsonBody: { siteUrl: file.webUrl!.match(/^https:\/\/[^/]+\/sites\/[^/]+/u)![0] } }]);
  if (step === 2) return call(...files.map((f) => ["call_function", { functionUrl: "/sharepoint/semantic_search", jsonBody: { siteKey: key!.siteKey, searchTerm: user, ...ids(f) } }] as [string, Record<string, unknown>]));
  if (step === 3) return call(...files.map((f, i) => {
    const best = scoredPages(searches[i]).slice(0, 2).flatMap((p) => p.pages);
    const pages = best.length ? [...new Set(best.flatMap((p) => [p, p + 1]))].sort((x, y) => x - y) : Array.from({ length: 25 }, (_, k) => k + 1);
    return ["call_function", { functionUrl: "/sharepoint/get_document_pages", jsonBody: { siteKey: key!.siteKey, ...ids(f), pageNumbers: pages } }] as [string, Record<string, unknown>];
  }));
  const parts = files.map((f, i) => ({ f, chunks: ((reads[i]?.pages ?? []) as { pageNumber: number | number[]; text: string }[]) })).filter((p) => p.chunks.length);
  if (!parts.length) return final("Aucune page lisible : les pages demandées sont revenues vides.");
  const body = parts.map((p, i) => `${p.chunks.map((c) => c.text.replace(/\s+/gu, " ")).join(" ")} [${i + 1}]`).join("\n");
  const list = parts.map((p, i) => {
    const read = [...new Set(p.chunks.map((c) => Array.isArray(c.pageNumber) ? c.pageNumber[0]! : c.pageNumber))].sort((x, y) => x - y);
    // Like the live agent, cite the pages of the best passage it read, not every page read.
    const best = (scoredPages(searches[files.indexOf(p.f)])[0]?.pages ?? []).filter((n) => read.includes(n));
    const numbers = best.length ? best : read;
    return `[${i + 1}] ${p.f.title}, p. ${numbers.join(", ")} - ${p.f.webUrl}`;
  }).join("\n");
  return final(`${body}\n\nSources\n${list}`);
}

const toolResults = (messages: AgentMessage[]) => messages.filter((m) => m.role === "tool").map((m) => { try { return JSON.parse(m.content!); } catch { return m.content; } });
const callOf = (messages: AgentMessage[], ...calls: [string, Record<string, unknown>][]) => {
  const asked = messages.filter((m) => m.role === "assistant").length;
  return { role: "assistant", content: null, tool_calls: calls.map(([name, args], i) => ({ id: `call_${asked + 1}_${i + 1}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) };
};

/** Scripted agent A: one unfiltered retrieve, then an answer from the excerpts (document cited, no page). */
function groundingReply(messages: AgentMessage[], scenario: Scenario) {
  const user = messages.find((m) => m.role === "user")!.content!;
  const [found] = toolResults(messages) as Record<string, any>[];
  if (!found) return callOf(messages, ["retrieve", { query: user, strategy: "grounding", capabilities: [{ name: "OneDriveAndSharePoint",
    ...(scenario.agentAFilter ? { items_by_url: [{ url: financeLibrary }] } : {}) }] }]);
  const results = (found["application/vnd.ms-workiq.retrieval"]?.results ?? []) as Record<string, string>[];
  if (!results.length) return { role: "assistant", content: "Aucun extrait trouvé." };
  return { role: "assistant", content: `Réponse du double fondée sur les extraits [1]. ${(results[0]!.markdown ?? "").replace(/\s+/gu, " ")}\n\nSources\n[1] ${results[0]!.title} - ${results[0]!.webUrl}` };
}

/** Scripted agent C: retrieve in the profile, read the first result in full, answer citing every page returned. */
function fullDocumentReply(messages: AgentMessage[], scenario: Scenario) {
  const user = messages.find((m) => m.role === "user")!.content!;
  const scopeUrl = messages[0]!.content!.match(/^ {2}- (https:\/\/\S+)$/mu)?.[1];
  const [found, read] = toolResults(messages) as Record<string, any>[];
  if (!found) return callOf(messages, ["retrieve", { query: user, strategy: "grounding",
    capabilities: [{ name: "OneDriveAndSharePoint", ...(scenario.agentUnscoped ? {} : { items_by_url: [{ url: scopeUrl }] }) }] }]);
  const file = ((found["application/vnd.ms-workiq.retrieval"]?.results ?? []) as Record<string, string>[]).find((r) => r.driveId && r.itemId);
  if (!file) return { role: "assistant", content: "Aucun document trouvé dans le profil." };
  if (!read) return callOf(messages, ["read_full_document", scenario.agentCForeign ? { driveId: file.driveId, itemId: "item-unknown" } : { driveId: file.driveId, itemId: file.itemId }]);
  if (typeof read === "string") return { role: "assistant", content: `Lecture refusée : ${read}` };
  const pages = (read.pages ?? []) as { pageNumber: number; text: string }[];
  if (!pages.length) return { role: "assistant", content: "Aucune page lisible : les pages demandées sont revenues vides." };
  return { role: "assistant", content: `${pages.map((p) => p.text.replace(/\s+/gu, " ")).join(" ")} [1]\n\nSources\n[1] ${file.title}, p. ${pages.map((p) => p.pageNumber).join(", ")} - ${file.webUrl}` };
}
