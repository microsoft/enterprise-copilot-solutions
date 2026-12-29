// Citations of the agent's answer: the skill asks for a "Sources" list, "[1] <document title>, p. <pages> - <location>".
import type { RetrievedFile } from "./extract.ts";
import type { Source } from "./pipeline.ts";

const norm = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/gu, " ").trim();

/** "14", "16-17", "29–31, 33" → page numbers (ranges expanded, capped to keep a typo from exploding). */
export function pageNumbers(text: string): number[] {
  const out = new Set<number>();
  for (const part of text.split(/[,;]|\bet\b|\band\b/u)) {
    const m = part.match(/(\d+)\s*(?:[-–—]|à|to)\s*(\d+)/u);
    if (m) {
      const [from, to] = [Number(m[1]), Number(m[2])];
      for (let p = from; p <= Math.min(to, from + 50); p++) out.add(p);
    } else {
      for (const n of part.match(/\d+/gu) ?? []) out.add(Number(n));
    }
  }
  return [...out].filter((n) => n > 0).sort((x, y) => x - y);
}

interface Doc { title: string; url?: string; paginated: boolean; pages: Map<number, string> }

const stop = new Set(["des", "les", "aux", "une", "pour", "the", "and", "for", "with", "pdf", "docx", "synthetique", "synthetic"]);
const words = (text: string) => new Set(norm(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !stop.has(w)));

/** Share of the cited title's words found in a known title: the model often shortens or paraphrases titles. */
export function titleScore(cited: string, title: string): number {
  const want = words(cited);
  if (!want.size) return 0;
  const have = words(title);
  return [...want].filter((w) => have.has(w)).length / want.size;
}

/**
 * Sources of an agent answer, from its own "Sources" list. Each cited document is matched to a document the agent
 * read (or found) by title; the text attached is the agent's page text for the cited pages, used only for grading evidence.
 */
export function answerSources(answer: string, docs: Doc[], files: RetrievedFile[]): Source[] {
  const heading = answer.search(/^\s*(?:#+\s*)?\**\s*sources?\s*\**\s*:?\s*$/imu);
  const list = heading >= 0 ? answer.slice(heading) : answer;
  const out: Source[] = [];
  for (const match of list.matchAll(/^\s*(?:[-*]\s*)?\[(\d+)\]\s*(.+)$/gmu)) {
    const ref = Number(match[1]);
    const line = match[2]!;
    if (out.some((s) => s.ref === ref)) continue;
    const pageMatch = line.match(/\b(?:pp?|pages?)\.?\s*(\d+(?:\s*(?:[-–—,;]|à|to|et|and)\s*\d+)*)/iu);
    const cited = pageMatch ? pageNumbers(pageMatch[1]!) : [];
    const head = norm(line.split(/,\s*(?:pp?|pages?)\.?\s*\d|\s+-\s+/iu)[0] ?? line);
    const known = [...docs, ...files.map((f) => ({ title: f.title, url: f.webUrl, paginated: true, pages: new Map<number, string>() }))];
    const fuzzy = known.map((d) => ({ d, score: d.title ? titleScore(head, d.title) : 0 }))
      .filter((m) => m.score >= 0.6).sort((x, y) => y.score - x.score)[0]?.d;
    const doc = known.find((d) => d.title && norm(line).includes(norm(d.title))) ??
      known.find((d) => d.title && head.length >= 6 && norm(d.title).includes(head)) ?? fuzzy;
    const read = doc ? docs.find((d) => d.title === doc.title) : undefined;
    const excerpt = doc ? files.filter((f) => f.title === doc.title).map((f) => f.excerpt).join("\n") : "";
    const pagesText = read ? (cited.length ? cited : [...read.pages.keys()]).map((p) => read.pages.get(p) ?? "").join("\n") : "";
    // Evidence for a cited page comes from the page the path read, otherwise from the indexed excerpt it received.
    const text = pagesText.trim() ? pagesText : excerpt;
    out.push({ ref, kind: "page", title: doc?.title ?? head, url: doc?.url, pages: cited,
      ...(read && !read.paginated ? { block: { sections: [] } } : {}), text });
  }
  return out;
}
