// Synthetic deep use cases (FR/EN) and their grading grid. The same JSON drives the DOCX, the test doubles and grading.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { L } from "./i18n.ts";

/** `doc`/`page`: the document (use-case id) and page that state the fact, for multi-document questions. */
export interface Fact { label: string; any: string[]; doc?: string; page?: number }
/** A stale value (e.g. the cap the amendment replaced): presenting it as valid is a mistake. */
export interface Trap { label: string; value: string; correct: string }
export interface Question {
  id: string; question: string; expectedAnswer: string; pages: number[]; facts: Fact[];
  /** Expected documents (use-case ids), for questions that need several documents. */
  documents?: string[]; trap?: Trap; multiDoc?: boolean;
}
export interface UseCase {
  id: string;
  lang: "fr" | "en";
  title: string;
  fileName: string;
  titleKeyword: string;
  /** Distinguishes this document from its siblings (all titles contain "Northwind"). */
  docKeyword?: string;
  /** "supplement": a companion document with no questions of its own (amendment, grid). */
  role?: "supplement" | "decoy";
  /** Measurement series this case grades (e.g. ["long"] for the consolidated compendium); absent = the default corpus. */
  series?: string[];
  synthetic: string;
  pages: { blocks: Record<string, unknown>[] }[];
  questions: Question[];
}

export function loadUseCases(dir: string): UseCase[] {
  return readdirSync(dir).filter((name) => name.endsWith(".json")).sort()
    .map((name) => JSON.parse(readFileSync(join(dir, name), "utf8")) as UseCase);
}

/** Plain text of one logical page (tables flattened as "a | b"), as a reader would see it. */
export function pageText(useCase: UseCase, page: number): string | undefined {
  const blocks = useCase.pages[page - 1]?.blocks;
  if (!blocks) return undefined;
  return blocks.map((block) => {
    const table = block.table as string[][] | undefined;
    if (table) return table.map((row) => row.join(" | ")).join("\n");
    return String(Object.values(block)[0]);
  }).join("\n");
}

/** "9.3 Tableau …" → "9.3"; "Annexe B. …" / "Appendix B. …" → "annex-b"; else the normalized title. */
export function sectionKey(title: string): string {
  const t = title.trim();
  const num = t.match(/^(\d+(?:\.\d+)*)/u);
  if (num) return num[1]!;
  const annex = t.match(/^(?:annexe|appendix)\s+([a-z])\b/iu);
  if (annex) return `annex-${annex[1]!.toLowerCase()}`;
  return normalizeFact(t);
}

/** Headings of the expected pages, plus the heading in effect when an expected page does not start with one. */
export function expectedSections(useCase: UseCase, question: Question): string[] {
  const heading = (block: Record<string, unknown>) => (block.h1 ?? block.h2) as string | undefined;
  const out = new Set<string>();
  for (const page of question.pages) {
    const blocks = useCase.pages[page - 1]?.blocks ?? [];
    if (!blocks[0] || !heading(blocks[0])) {
      const before = useCase.pages.slice(0, page - 1).flatMap((p) => p.blocks).map(heading).filter((h) => !!h).at(-1);
      if (before) out.add(before);
    }
    blocks.map(heading).forEach((h) => { if (h) out.add(h); });
  }
  return [...out];
}

/** Lowercase, no accents, no whitespace, decimal points as commas: "1 200 km" → "1200km", "0.53" → "0,53". */
export function normalizeFact(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/(\d)\.(\d)/gu, "$1,$2").replace(/[\s\u00a0\u202f]+/gu, "");
}

export interface CitationSource {
  ref: number; kind: "excerpt" | "page"; title: string; pages?: number[]; text?: string;
  /** Non-PDF Work IQ block: its number is not a printed page; judged on the section found instead. */
  block?: { of?: number; sections: string[] };
}

export type CitationVerdict = "right-page" | "wide-range" | "right-section" | "wrong-page" | "wrong-section" | "location-na" | "doc-no-page" | "other-doc" | "none";

/** Above this many cited pages in one document, a citation that contains the right page is too wide to be useful. */
export const widePages = 5;
export interface Precision { pages: number; wide: boolean }

export interface DocCheck {
  id: string; title: string; fileName: string; expectedPages: number[];
  /** What the path received from this document: pages read, only an indexed excerpt, or nothing. */
  read: "pages" | "excerpt" | null;
  cited: boolean;
  citedPages: number[];
  /** Cited at one of the pages that state its expected facts, within a range of at most `widePages` pages. */
  rightPage: boolean;
  /** More than `widePages` pages cited in this document. */
  wide: boolean;
}

export interface Grade {
  facts: { label: string; found: boolean; doc?: string; page?: number }[];
  found: number;
  total: number;
  citation: CitationVerdict;
  citedPages: number[];
  /** Sections of cited Work IQ blocks (non-PDF files). */
  citedSections: string[];
  /** A cited source from the reference document contains at least one expected fact (comparable whatever the pagination). */
  evidence: boolean;
  /** Pages cited in the reference document; `wide` above `widePages`. */
  precision: Precision;
  /** Multi-document questions: per expected document, read / cited / right page. */
  documents?: DocCheck[];
  /** Expected documents cited by this path. */
  distinctCited?: number;
  /** Undefined when the question has no trap. */
  trapAvoided?: boolean;
  verdict: L;
}

export interface Evaluation {
  caseId: string;
  lang: "fr" | "en";
  questionId: string;
  question: string;
  expectedAnswer: string;
  expectedPages: number[];
  /** Sections in effect on the expected pages, used to judge citations of non-PDF blocks. */
  expectedSections: string[];
  a: Grade;
  b: Grade;
  c: Grade;
  /** Set when Work IQ paginates the reference document differently from the grid (e.g. a DOCX exposed as one page). */
  note?: L;
}

export function findQuestion(useCases: UseCase[], prompt: string, series?: string): { useCase: UseCase; question: Question } | undefined {
  const wanted = prompt.trim();
  // The same question may be graded against another corpus in a series (e.g. the 200-page compendium): prefer it there.
  const ordered = [...useCases.filter((u) => series && u.series?.includes(series)), ...useCases.filter((u) => !u.series?.length)];
  for (const useCase of ordered) {
    const question = useCase.questions.find((q) => q.question.trim() === wanted);
    if (question) return { useCase, question };
  }
  return undefined;
}

export function citedRefs(answer: string): number[] {
  const refs = new Set<number>();
  for (const group of answer.matchAll(/\[(\d+(?:\s*[,;]\s*\d+)*)\]/gu)) {
    for (const n of group[1]!.split(/[,;]/u)) refs.add(Number(n.trim()));
  }
  return [...refs].sort((x, y) => x - y);
}

/** Which use-case document a title designates: supplements first (their titles may mention the manual), then the main document. */
export function docOf(all: UseCase[], lang: string, title: string | undefined): UseCase | undefined {
  const t = normalizeFact(title ?? "");
  if (!t) return undefined;
  const same = all.filter((u) => u.lang === lang && u.docKeyword);
  return same.filter((u) => u.role === "supplement").find((u) => t.includes(normalizeFact(u.docKeyword!)))
    ?? same.filter((u) => u.role !== "supplement").find((u) => t.includes(normalizeFact(u.docKeyword!)));
}

const staleContext = ["ancien", "remplac", "appliqueplus", "appliquepas", "plusapplicable", "auparavant", "precedent", "nonapplicable",
  "previous", "former", "replac", "nolonger", "supersed", "notapply", "doesn'tapply", "insteadof", "notapplicable"];

/** True when the answer gives the stale value without presenting it as replaced by the correct one. */
export function trapHit(answer: string, trap: Trap): boolean {
  const text = normalizeFact(answer);
  const value = normalizeFact(trap.value).replace(/[.*+?^${}()|[\]\\]/gu, (c) => `\\${c}`);
  if (!new RegExp(`(?<![\\d,])${value}(?!\\d)`, "u").test(text)) return false;
  return !(text.includes(normalizeFact(trap.correct)) && staleContext.some((w) => text.includes(w)));
}

export interface Received { title: string; how: "pages" | "excerpt" }

export function grade(useCase: UseCase, question: Question, answer: string | undefined, sources: CitationSource[],
  all: UseCase[] = [useCase], received: Received[] = []): Grade {
  const text = normalizeFact(answer ?? "");
  const facts = question.facts.map((fact) => ({ label: fact.label, found: !!answer && fact.any.some((v) => text.includes(normalizeFact(v))),
    ...(fact.doc ? { doc: fact.doc, page: fact.page } : {}) }));
  const cited = citedRefs(answer ?? "").map((ref) => sources.find((s) => s.ref === ref)).filter((s) => !!s);
  const identify = (title: string | undefined) => useCase.docKeyword ? docOf(all, useCase.lang, title)?.id
    : normalizeFact(title ?? "").includes(normalizeFact(useCase.titleKeyword)) ? useCase.id : undefined;
  const inDoc = cited.filter((s) => identify(s.title) === useCase.id);
  const citedPages = [...new Set(inDoc.flatMap((s) => s.kind === "page" && !s.block ? s.pages ?? [] : []))].sort((x, y) => x - y);
  const blocks = inDoc.filter((s) => s.kind === "page" && s.block);
  const citedSections = [...new Set(blocks.flatMap((s) => s.block!.sections))];
  const wanted = new Set(expectedSections(useCase, question).map(sectionKey));
  let citation: CitationVerdict = cited.length === 0 ? "none"
    : citedPages.some((p) => question.pages.includes(p)) ? "right-page"
    : citedSections.some((s) => wanted.has(sectionKey(s))) ? "right-section"
    : citedPages.length ? "wrong-page"
    : citedSections.length ? "wrong-section"
    : blocks.length ? "location-na"
    : inDoc.length ? "doc-no-page" : "other-doc";
  const found = facts.filter((f) => f.found).length;
  const expectedDocs = question.documents?.length ? question.documents : [useCase.id];
  const factsOf = (id: string) => question.facts.filter((f) => !f.doc || f.doc === id || !question.documents?.length);
  const holds = (s: CitationSource, id: string) => !!s.text && factsOf(id).some((fact) => fact.any.some((v) => normalizeFact(s.text!).includes(normalizeFact(v))));
  // Proof: a cited source of an expected document contains one of that document's expected facts.
  const evidence = cited.some((s) => { const id = identify(s.title); return !!id && expectedDocs.includes(id) && holds(s, id); });
  const span = citedPages.length;
  const precision: Precision = { pages: span, wide: span > widePages };
  if (citation === "right-page" && precision.wide) citation = "wide-range";
  const labels: Record<CitationVerdict, L> = {
    "right-page": { fr: "cite la bonne page", en: "cites the right page" },
    "wide-range": { fr: `cite une plage trop large (${span} pages) qui contient la bonne page`, en: `cites a range too wide (${span} pages) that contains the right page` },
    "wrong-page": { fr: `cite le document mais pas la bonne page (p. ${citedPages.join(", ")})`, en: `cites the document but not the right page (p. ${citedPages.join(", ")})` },
    "right-section": { fr: `cite la bonne section (${citedSections.join(", ")}) d'un bloc Work IQ`, en: `cites the right section (${citedSections.join(", ")}) of a Work IQ block` },
    "wrong-section": { fr: `cite un bloc Work IQ mais pas la section attendue (${citedSections.join(", ")})`, en: `cites a Work IQ block but not the expected section (${citedSections.join(", ")})` },
    "location-na": { fr: "cite un bloc Work IQ sans section repérée : emplacement non applicable", en: "cites a Work IQ block with no section found: location not applicable" },
    "doc-no-page": { fr: "cite le document sans page (extrait indexé)", en: "cites the document without a page (indexed excerpt)" },
    "other-doc": { fr: "ne cite pas le document de référence", en: "does not cite the reference document" },
    none: { fr: "aucune citation", en: "no citation" },
  };
  const proof = evidence ? { fr: "la source citée contient la réponse", en: "the cited source contains the answer" }
    : { fr: "aucune source citée ne contient la réponse", en: "no cited source contains the answer" };
  const verdict = { fr: `${found}/${facts.length} fait(s) attendu(s), ${labels[citation].fr}, ${proof.fr}`,
    en: `${found}/${facts.length} expected fact(s), ${labels[citation].en}, ${proof.en}` };
  if (!question.documents?.length) return { facts, found, total: facts.length, citation, citedPages, citedSections, evidence, precision, verdict };
  const how = (id: string) => received.some((r) => r.how === "pages" && identify(r.title) === id) ? "pages"
    : received.some((r) => identify(r.title) === id) ? "excerpt" : null;
  const documents: DocCheck[] = question.documents.map((id) => {
    const doc = all.find((u) => u.id === id);
    const expectedPages = [...new Set(question.facts.filter((f) => f.doc === id && f.page).map((f) => f.page!))].sort((x, y) => x - y);
    const mine = cited.filter((s) => identify(s.title) === id);
    const pages = [...new Set(mine.flatMap((s) => s.kind === "page" && !s.block ? s.pages ?? [] : []))].sort((x, y) => x - y);
    return { id, title: doc?.title ?? id, fileName: doc?.fileName ?? id, expectedPages, read: how(id), cited: mine.length > 0,
      citedPages: pages, rightPage: pages.length <= widePages && pages.some((p) => expectedPages.includes(p)), wide: pages.length > widePages };
  });
  const distinctCited = documents.filter((d) => d.cited).length;
  const trapAvoided = question.trap ? !trapHit(answer ?? "", question.trap) : undefined;
  const extra = {
    fr: `, ${distinctCited}/${documents.length} document(s) attendu(s) cité(s)${trapAvoided === undefined ? "" : trapAvoided ? ", piège évité" : `, piège : ${question.trap!.label}`}`,
    en: `, ${distinctCited}/${documents.length} expected document(s) cited${trapAvoided === undefined ? "" : trapAvoided ? ", trap avoided" : `, trap: ${question.trap!.label}`}` };
  return { facts, found, total: facts.length, citation, citedPages, citedSections, evidence, precision, documents, distinctCited, trapAvoided,
    verdict: { fr: verdict.fr + extra.fr, en: verdict.en + extra.en } };
}
