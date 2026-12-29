// Exportable per-run measures, kept in memory for the server session. No document content: no excerpt, page text,
// answer or tool payload; only the user's question, counts, timings, file names and grading verdicts.
import type { Usage } from "./model.ts";
import { WORKIQ_CREDITS_PER_ACTION, type Comparison, type PathKey, type PathRun } from "./pipeline.ts";
import type { CitationVerdict, Grade } from "./usecase.ts";

export interface PathMetrics {
  status: PathRun["status"];
  tools: string[];
  /** ms from the comparison launch (shared Work IQ connection included) to this path's answer. */
  durationMs?: number;
  llmChars: number;
  llmCalls: number;
  toolCalls: number;
  /** Searches run (retrieve, semantic_search) and refused by the per-path cap. */
  searches: number;
  searchesRefused: number;
  /** Work IQ tool calls sent and their credits (WORKIQ_CREDITS_PER_ACTION each; model calls not included). */
  workiqActions: number;
  workiqCredits: number;
  usage?: Usage;
  state?: "chained" | "replay";
  excerpts: number;
  pagesRead: number;
  pagesSent: number;
  documentsRead: string[];
  truncated?: boolean;
  stopped?: "turns" | "deadline";
  grade?: {
    factsFound: number; factsTotal: number; citation: CitationVerdict; evidence: boolean; citedPages: number; wideCitation: boolean; trapAvoided?: boolean;
    documentsCited?: number; documentsExpected?: number;
    documents?: { id: string; read: "pages" | "excerpt" | null; cited: boolean; rightPage: boolean }[];
  };
}

export interface RunMetrics {
  runId: string;
  mode: Comparison["mode"];
  startedAt: string;
  finishedAt?: string;
  lang: Comparison["lang"];
  model: string;
  profile: string;
  /** Corpus tier of the profile ("palier-<series>"), for the B/C tier measurements. */
  series?: string;
  /** Same search cap for the three paths. */
  maxSearches: number;
  question: string;
  caseId?: string;
  questionId?: string;
  error?: boolean;
  paths: Record<PathKey, PathMetrics>;
}

export const timingNote = {
  fr: "durationMs : du lancement de la comparaison à la réponse du parcours, ouverture de la connexion Work IQ partagée incluse ; n'inclut pas le temps qu'un orchestrateur passerait à choisir la stratégie de recherche avant de la démarrer.",
  en: "durationMs: from the comparison launch to the path's answer, opening the shared Work IQ connection included; excludes the time an orchestrator would spend choosing the search strategy before starting it.",
};

export const creditsNote = "workiqCredits: WORKIQ_CREDITS_PER_ACTION per Work IQ tool call sent (retrieve, each call_function, each get_document_pages batch of read_full_document); refused searches cost 0; model calls are billed separately; ask is not used (priced differently). Rate is an assumption: check current Work IQ pricing.";

function gradeOf(grade: Grade | undefined): PathMetrics["grade"] {
  if (!grade) return undefined;
  return { factsFound: grade.found, factsTotal: grade.total, citation: grade.citation, evidence: grade.evidence,
    citedPages: grade.precision.pages, wideCitation: grade.precision.wide, trapAvoided: grade.trapAvoided,
    documentsCited: grade.distinctCited, documentsExpected: grade.documents?.length,
    documents: grade.documents?.map((d) => ({ id: d.id, read: d.read, cited: d.cited, rightPage: d.rightPage })) };
}

function pathMetrics(path: PathRun, grade: Grade | undefined): PathMetrics {
  const docs = path.pages ?? [];
  const tools = [...new Set(path.steps.filter((s) => s.toolCall).map((s) => s.toolCall!.name === "call_function" ? s.operation : s.toolCall!.name))];
  return {
    status: path.status, tools, durationMs: path.durationMs, llmChars: path.llmChars, llmCalls: path.llmCalls, toolCalls: path.toolCalls ?? 0,
    searches: path.searches ?? 0, searchesRefused: path.searchesRefused ?? 0,
    workiqActions: path.workiqActions ?? 0, workiqCredits: path.workiqCredits ?? 0,
    usage: path.usage, state: path.state,
    excerpts: path.steps.reduce((n, s) => n + (s.grounding ?? []).filter((g) => g.kind === "excerpt").length, 0),
    pagesRead: docs.reduce((n, d) => n + d.read.length, 0), pagesSent: docs.reduce((n, d) => n + d.sent.length, 0),
    documentsRead: docs.filter((d) => d.read.length).map((d) => d.title),
    truncated: path.truncated, stopped: path.stopped, grade: gradeOf(grade),
  };
}

export function runMetrics(run: Comparison): RunMetrics {
  const e = run.evaluation;
  return {
    runId: run.id, mode: run.mode, startedAt: run.startedAt, finishedAt: run.finishedAt, lang: run.lang, model: run.model.name,
    profile: run.profile.name, series: run.series, maxSearches: run.maxSearches, question: run.prompt, caseId: e?.caseId, questionId: e?.questionId, error: !!run.error || undefined,
    paths: { a: pathMetrics(run.a, e?.a), b: pathMetrics(run.b, e?.b), c: pathMetrics(run.c, e?.c) },
  };
}

/** The export file: every finished run of this server session, oldest first. */
export function metricsExport(runs: RunMetrics[]) {
  return { kind: "workiq-demo-metrics", version: 1, exportedAt: new Date().toISOString(), timing: timingNote,
    credits: { perAction: WORKIQ_CREDITS_PER_ACTION, note: creditsNote },
    content: "Aucun contenu de document / No document content", runs };
}
