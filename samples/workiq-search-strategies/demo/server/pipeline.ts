import { missingPages, pageTexts, type RetrievedFile } from "./extract.ts";
import { l, type L, type Lang } from "./i18n.ts";
import type { ChatFn, ModelCall, Usage } from "./model.ts";
import type { Scope } from "./scope.ts";
import { expectedSections, findQuestion, grade, type Evaluation, type Received, type UseCase } from "./usecase.ts";
import { errorMessage, type TransportCall, type WorkIQSession } from "./workiq.ts";
import { runAgent } from "./agent.ts";

export const budgets = {
  /** C's read_full_document: pages per get_document_pages call (the skill's limit) and page guard per file. */
  fullBatch: 25, fullMaxPages: 200,
  /** C: characters of page text returned to the model over the run (about 150k tokens by default); WQ_FULL_CONTEXT_CHARS overrides. */
  fullContextChars: Number(process.env.WQ_FULL_CONTEXT_CHARS) > 0 ? Number(process.env.WQ_FULL_CONTEXT_CHARS) : 600_000,
  concurrency: 4,
};

export type StepStatus = "running" | "done" | "error" | "skipped";
export type PathKey = "a" | "b" | "c";

export interface GroundingItem {
  kind: "excerpt" | "passage" | "page" | "site-key" | "toc" | "tool-text";
  title?: string;
  url?: string;
  text: string;
  pages?: number[];
  score?: number;
  use: L;
  fed: boolean;
  ref?: number;
  outOfScope?: boolean;
  truncated?: boolean;
  block?: { of?: number; sections: string[] };
}

/**
 * Work IQ credits per MCP tool call sent (retrieve, and each call_function). Assumption taken from the Work IQ
 * pricing at the time of writing: check it against current Work IQ billing. `ask` is priced differently and is never
 * used here. Model calls are billed separately and are not counted.
 */
export const WORKIQ_CREDITS_PER_ACTION = 0.1;

export const roundCredits = (credits: number) => Math.round(credits * 100) / 100;

export interface Step {
  id: string;
  label: L;
  operation: string;
  query?: string;
  scope: L;
  filtered: boolean;
  status: StepStatus;
  note?: L;
  error?: string;
  /** ms since the comparison launch, server clock. */
  startMs?: number;
  durationMs?: number;
  transport?: TransportCall;
  /** Work IQ credits of this step: set when a Work IQ tool call is sent (refused searches and local tools cost 0). */
  workiqCredits?: number;
  model?: ModelCall;
  /** Agent path: the tool call exactly as the model emitted it, and the tool message returned to the model. */
  toolCall?: { id: string; name: string; arguments: string };
  toolResult?: string;
  /** semantic_search reduced before reaching the model: passage budget and bounded excerpts. */
  trimmed?: { rawChars: number; sentChars: number; passages: number; kept: number; passageChars: number };
  /** Agent path: model turn number (1-based). */
  turn?: number;
  grounding: GroundingItem[];
}

export interface Source {
  ref: number;
  kind: "excerpt" | "page";
  title: string;
  url?: string;
  pages?: number[];
  /** Non-PDF file: Work IQ "pages" are blocks, never shown as printed pages. */
  block?: { of?: number; sections: string[] };
  text: string;
}

/** Pages of one document read by a path, and those whose text reached the model. */
export interface DocPages {
  title: string;
  url?: string;
  paginated: boolean;
  read: number[];
  readChars: number;
  sent: number[];
  sentChars: number;
}

export interface PathRun {
  status: "running" | "done" | "error" | "no-context";
  steps: Step[];
  sources: Source[];
  answer?: string;
  error?: string;
  /** Characters of grounding sent to the model (excerpts, pages, or tool results for the agent). */
  contextChars: number;
  /**
   * Server-side ms from the comparison launch to the end of this path: the shared Work IQ connection is included,
   * the time an orchestrator would spend choosing a search strategy before starting it is not.
   */
  durationMs?: number;
  /** Characters sent to the model, summed over every call: instructions and tool schemas, history resent, new content. */
  llmChars: number;
  /** Token usage reported by the API, summed over every call (input includes cached). */
  usage?: Usage;
  /** How the conversation state is kept: previous_response_id (chained) or the whole history resent (replay). */
  state?: "chained" | "replay";
  stateNote?: L;
  llmCalls: number;
  pages?: DocPages[];
  /** C: the page budget was reached before every page read was sent. */
  truncated?: boolean;
  /** B: model turns, tool calls, retrieve calls outside the profile, stop at the turn limit or deadline. */
  turns?: number;
  toolCalls?: number;
  /** Searches run (retrieve, semantic_search) and refused by the per-path cap. */
  searches?: number;
  searchesRefused?: number;
  /** Work IQ tool calls sent (retrieve, call_function, read_full_document batches) and their credits. */
  workiqActions?: number;
  workiqCredits?: number;
  scopeWarnings?: number;
  stopped?: "turns" | "deadline";
}

export interface FileRef { key: string; title: string; url?: string }

export interface Summary {
  files: Record<PathKey, FileRef[]>;
  /** Documents found by B or C (scoped) and not by A. */
  onlyScoped: FileRef[];
  outOfScope: { b: number; c: number };
  statements: L[];
}

export interface Comparison {
  id: string;
  mode: "live" | "test-doubles";
  lang: Lang;
  prompt: string;
  /** Same search cap for A, B and C. */
  maxSearches: number;
  /** Measurement series (corpus tier), from the profile. */
  series?: string;
  profile: Scope;
  model: { name: string; host: string };
  startedAt: string;
  finishedAt?: string;
  status: "running" | "done";
  error?: string;
  a: PathRun;
  b: PathRun;
  c: PathRun;
  summary?: Summary;
  evaluation?: Evaluation;
}

export interface RunnerDeps {
  openSession(signal: AbortSignal): Promise<WorkIQSession>;
  chat: ChatFn;
  useCases?: UseCase[];
  /** The sample's skill (SKILL.md), given to the agent as its system prompt. */
  skill: string;
}

export interface Ctx { session: WorkIQSession; chat: ChatFn; signal: AbortSignal; lang: Lang; t0: number; limit: Limiter; maxSearches?: number }

type Limiter = <T>(work: () => Promise<T>) => Promise<T>;

function limiter(max: number): Limiter {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async (work) => {
    while (active >= max) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      return await work();
    } finally {
      active--;
      waiting.shift()?.();
    }
  };
}

export const fileKey = (file: RetrievedFile) => file.driveId && file.itemId ? `${file.driveId}:${file.itemId}` :
  (file.webUrl ?? file.title).toLowerCase();
export const fileRef = (file: RetrievedFile): FileRef => ({ key: fileKey(file), title: file.title, url: file.webUrl });

export function isPaginated(file: { title: string; webUrl?: string }): boolean {
  const ext = (name: string | null | undefined) => (name?.match(/\.([a-z0-9]+)$/iu)?.[1] ?? "").toLowerCase();
  let candidates = [file.title];
  try {
    const url = new URL(file.webUrl ?? "");
    candidates = [url.searchParams.get("file") ?? "", decodeURIComponent(url.pathname), file.title];
  } catch { /* title only */ }
  const known = candidates.map(ext).find((e) => e && e !== "aspx");
  if (known) return known === "pdf";
  try { return /\/_layouts\/15\/viewer\.aspx$/iu.test(new URL(file.webUrl ?? "").pathname); } catch { return false; }
}

const entity = (text: string) => text.replace(/&#(\d+);/gu, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/giu, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/gu, "&").replace(/&lt;/gu, "<").replace(/&gt;/gu, ">").replace(/&quot;/gu, "\"");
const headingLine = /^[ \t#*]*((?:\d+(?:\.\d+)*\.?|Annexe [A-Z]\.|Appendix [A-Z]\.)[ \t]+\p{L}[^\n|]{2,90}?)[ \t*]*\r?$/gmu;

/**
 * Sections of a passage: the nearest numbered heading ("9.3 …", "Annexe B. …") before it starts, then any heading
 * inside it (a passage may begin at the end of the previous section).
 */
export function sectionsAt(text: string, start: number, end = start): string[] {
  let before: string | undefined;
  const inside: string[] = [];
  for (const match of text.matchAll(headingLine)) {
    if (match.index! >= end) break;
    const title = entity(match[1]!).trim();
    if (/[€$%]|\d\s*$/u.test(title)) continue;
    if (match.index! <= start) before = title; else inside.push(title);
  }
  return [...(before ? [before] : []), ...inside];
}

export function newStep(path: PathRun, step: Omit<Step, "status" | "grounding">): Step {
  const created: Step = { ...step, status: "running", grounding: [] };
  path.steps.push(created);
  return created;
}

export async function workiq(ctx: Ctx, path: PathRun, step: Step, name: string, args: Record<string, unknown>): Promise<unknown> {
  return ctx.limit(async () => {
    step.startMs = Math.round(performance.now() - ctx.t0);
    step.workiqCredits = WORKIQ_CREDITS_PER_ACTION;
    path.workiqActions = (path.workiqActions ?? 0) + 1;
    path.workiqCredits = roundCredits((path.workiqActions) * WORKIQ_CREDITS_PER_ACTION);
    try {
      const { data, trace } = await ctx.session.call(name, args, ctx.signal);
      step.transport = trace;
      return data;
    } catch (error) {
      step.transport = (error as { trace?: TransportCall }).trace;
      step.status = "error";
      step.error = errorMessage(error);
      throw error;
    } finally {
      step.durationMs = Math.round(performance.now() - ctx.t0) - step.startMs!;
    }
  });
}

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/** Every page Work IQ returns for one file, in batches of at most 25 pages, until it reports the end. */
export async function readWholeFile(ctx: Ctx, path: PathRun, idPrefix: string, file: RetrievedFile, key: string, turn?: number):
  Promise<{ pages: Map<number, string>; items: Map<number, GroundingItem>; paginated: boolean; blocks?: number }> {
  const paginated = isPaginated(file);
  const pages = new Map<number, string>();
  const items = new Map<number, GroundingItem>();
  let blocks: number | undefined;
  for (let k = 0, first = 1; first <= budgets.fullMaxPages; k++, first += budgets.fullBatch) {
    const numbers = range(first, Math.min(first + budgets.fullBatch - 1, budgets.fullMaxPages));
    const step = newStep(path, { id: `${idPrefix}.${k + 1}`, turn,
      label: l(`Lecture des pages ${numbers[0]}–${numbers.at(-1)} de « ${file.title} »`, `Reading pages ${numbers[0]}–${numbers.at(-1)} of “${file.title}”`),
      operation: "/sharepoint/get_document_pages", scope: l(`pages ${numbers[0]}–${numbers.at(-1)} (lot de ${budgets.fullBatch} au plus)`,
        `pages ${numbers[0]}–${numbers.at(-1)} (batch of at most ${budgets.fullBatch})`), filtered: true });
    let texts: { pageNumber: number; text: string }[] = [];
    let missing: number[] | undefined;
    try {
      const data = await workiq(ctx, path, step, "call_function",
        { functionUrl: "/sharepoint/get_document_pages", jsonBody: { siteKey: key, driveId: file.driveId, itemId: file.itemId, pageNumbers: numbers } });
      texts = pageTexts(data);
      missing = missingPages(data);
      step.status = "done";
      step.note = texts.length ? l(`${texts.length} ${paginated ? "page(s)" : "bloc(s) Work IQ"} de texte reçu(s)`, `${texts.length} ${paginated ? "page(s)" : "Work IQ block(s)"} of text received`)
        : l("Aucun texte de page dans la réponse (fin du document ou forme inconnue : voir la réponse transport)",
          "No page text in the response (end of document or unknown shape: see the transport response)");
    } catch {
      break; // Error kept on the step.
    }
    for (const page of texts) {
      pages.set(page.pageNumber, page.text);
      const item: GroundingItem = { kind: "page", title: file.title, url: file.webUrl, text: page.text, pages: [page.pageNumber], fed: false,
        use: l("Lue", "Read") };
      items.set(page.pageNumber, item);
      step.grounding.push(item);
    }
    // PDFs: no missingPageNumbers until a request goes past the end; fewer pages than asked also means the end.
    const got = new Set(texts.map((t) => t.pageNumber));
    if (missing?.length || numbers.some((p) => !got.has(p))) {
      if (!paginated) blocks = Math.max(0, ...got, ...pages.keys());
      break;
    }
  }
  return { pages, items, paginated, blocks };
}

export function summarize(files: Record<PathKey, RetrievedFile[]>, outOfScope: { b: number; c: number }, run: Comparison): Summary {
  const unique = (list: RetrievedFile[]) => [...new Map(list.map((file) => [fileKey(file), fileRef(file)])).values()];
  const refs = { a: unique(files.a), b: unique(files.b), c: unique(files.c) };
  const keysA = new Set(refs.a.map((ref) => ref.key));
  const onlyScoped = unique([...files.b, ...files.c]).filter((ref) => !keysA.has(ref.key));
  const statements: L[] = [];
  if (onlyScoped.length) statements.push(l(`Filtre : ${onlyScoped.length} document(s) trouvé(s) par B ou C (profil) et pas par A.`,
    `Filter: ${onlyScoped.length} document(s) found by B or C (profile) and not by A.`));
  const pagesOf = (path: PathRun) => ({
    read: (path.pages ?? []).reduce((n, d) => n + d.read.length, 0), sent: (path.pages ?? []).reduce((n, d) => n + d.sent.length, 0),
    readChars: (path.pages ?? []).reduce((n, d) => n + d.readChars, 0), sentChars: (path.pages ?? []).reduce((n, d) => n + d.sentChars, 0) });
  for (const key of ["a", "b", "c"] as const) {
    const path = run[key];
    if (!path.turns) continue;
    const p = pagesOf(path);
    const excerpts = path.steps.reduce((n, s) => n + s.grounding.filter((g) => g.kind === "excerpt").length, 0);
    const K = key.toUpperCase();
    statements.push(l(
      `${K} : ${path.turns} tour(s) du modèle, ${path.toolCalls ?? 0} appel(s) d'outil, ${path.searches ?? 0} recherche(s) sur ${run.maxSearches} autorisée(s)${path.searchesRefused ? ` (${path.searchesRefused} refusée(s))` : ""}, ${excerpts} extrait(s) indexé(s) reçu(s), ${p.read} page(s) lue(s) (${p.sent} renvoyée(s) au modèle, ${p.sentChars} caractères), ${path.llmChars} caractères envoyés au LLM en cumulé, ${path.workiqActions ?? 0} action(s) Work IQ (${path.workiqCredits ?? 0} crédit(s))${path.truncated ? " ; tronqué par le budget du document complet" : ""}.`,
      `${K}: ${path.turns} model turn(s), ${path.toolCalls ?? 0} tool call(s), ${path.searches ?? 0} search(es) of ${run.maxSearches} allowed${path.searchesRefused ? ` (${path.searchesRefused} refused)` : ""}, ${excerpts} indexed excerpt(s) received, ${p.read} page(s) read (${p.sent} returned to the model, ${p.sentChars} characters), ${path.llmChars} characters sent to the LLM in total, ${path.workiqActions ?? 0} Work IQ action(s) (${path.workiqCredits ?? 0} credit(s))${path.truncated ? "; truncated by the full-document budget" : ""}.`));
  }
  if (run.b.scopeWarnings) statements.push(l(`Garde de périmètre : ${run.b.scopeWarnings} appel(s) retrieve de l'agent B hors du profil (signalés, non bloqués, comme dans le sample).`,
    `Scope guard: ${run.b.scopeWarnings} agent B retrieve call(s) outside the profile (flagged, not blocked, as in the sample).`));
  return { files: refs, onlyScoped, outOfScope, statements };
}

/** Every document a path received content from: pages read, or only indexed excerpts. */
export function readTitles(path: PathRun): Received[] {
  return [...(path.pages ?? []).filter((d) => d.read.length).map((d) => ({ title: d.title, how: "pages" as const })),
    ...path.steps.flatMap((step) => (step.grounding ?? []).filter((g) => g.kind === "excerpt" && g.title).map((g) => ({ title: g.title!, how: "excerpt" as const })))];
}

export async function runComparison(run: Comparison, deps: RunnerDeps, signal: AbortSignal, log: (line: string) => void): Promise<void> {
  const t0 = performance.now();
  const stamp = (path: PathRun) => { path.durationMs = Math.round(performance.now() - t0); };
  const paths = [run.a, run.b, run.c];
  let session: WorkIQSession | undefined;
  try {
    session = await deps.openSession(signal);
  } catch (error) {
    const message = `Connexion Work IQ impossible / Work IQ connection failed: ${errorMessage(error)}`;
    for (const path of paths) { path.status = "error"; path.error = message; stamp(path); }
    run.error = message;
    run.status = "done";
    run.finishedAt = new Date().toISOString();
    log(`[comparaison ${run.id}] erreur de connexion Work IQ`);
    return;
  }
  const ctx: Ctx = { session, chat: deps.chat, signal, lang: run.lang, t0, limit: limiter(budgets.concurrency), maxSearches: run.maxSearches };
  const settle = async <T>(key: PathKey, work: () => Promise<T>): Promise<T | undefined> => {
    const path = run[key];
    try {
      const result = await work();
      if (path.status === "running") path.status = "done";
      stamp(path);
      log(`[comparaison ${run.id}] parcours ${key.toUpperCase()} : ${path.status}, ${path.steps.length} étape(s)`);
      return result;
    } catch (error) {
      path.status = "error";
      path.error = errorMessage(error);
      stamp(path);
      log(`[comparaison ${run.id}] parcours ${key.toUpperCase()} : erreur`);
      return undefined;
    }
  };
  try {
    const [a, b, c] = await Promise.all((["a", "b", "c"] as const).map((key) =>
      settle(key, () => runAgent(ctx, run[key], run.prompt, run.profile, deps.skill, key))));
    run.summary = summarize({ a: a?.files ?? [], b: b?.files ?? [], c: c?.files ?? [] }, { b: run.b.scopeWarnings ?? 0, c: c?.outOfScope ?? 0 }, run);
    const match = deps.useCases ? findQuestion(deps.useCases, run.prompt, run.series) : undefined;
    if (match) {
      const { useCase, question } = match;
      run.evaluation = { caseId: useCase.id, lang: useCase.lang, questionId: question.id, question: question.question,
        expectedAnswer: question.expectedAnswer, expectedPages: question.pages,
        expectedSections: expectedSections(useCase, question),
        a: grade(useCase, question, run.a.answer, run.a.sources, deps.useCases, readTitles(run.a)),
        b: grade(useCase, question, run.b.answer, run.b.sources, deps.useCases, readTitles(run.b)),
        c: grade(useCase, question, run.c.answer, run.c.sources, deps.useCases, readTitles(run.c)) };
      const keyword = useCase.titleKeyword.toLowerCase();
      const flat = [...run.b.pages ?? [], ...run.c.pages ?? []].find((doc) => doc.title.toLowerCase().includes(keyword) && !doc.paginated);
      if (flat) {
        run.evaluation.note = l(`Work IQ expose ce document (hors PDF) en blocs qui ne correspondent pas aux ${useCase.pages.length} pages imprimées : ses sources sont des « blocs Work IQ », et la citation est jugée sur la section quand elle est indiquée.`,
          `Work IQ exposes this (non-PDF) document as blocks that do not match its ${useCase.pages.length} printed pages: its sources are “Work IQ blocks”, and the citation is judged on the section when one is given.`);
      }
    }
  } finally {
    await session.close().catch(() => undefined);
    run.status = "done";
    run.finishedAt = new Date().toISOString();
  }
}
