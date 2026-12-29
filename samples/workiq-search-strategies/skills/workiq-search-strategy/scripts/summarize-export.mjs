// Summarize a Work IQ demonstrator metrics export (no document content) to update the skill's provisional thresholds.
// Usage: node summarize-export.mjs <export.json>
import fs from "node:fs";

const file = process.argv[2];
if (!file) {
  console.error("Usage: node summarize-export.mjs <export.json>");
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const runs = Array.isArray(data) ? data : data.runs ?? [];

const pct = (part, total) => (total ? Math.round((100 * part) / total) : 0);
const score = (g) => {
  if (!g) return 0;
  const facts = g.factsTotal ? g.factsFound / g.factsTotal : 0;
  const page = g.citation === "right-page" ? 1 : 0;
  const trap = g.trapAvoided === false ? 0 : 1;
  return Math.round(100 * facts * trap * (0.5 + page / 2));
};

const rows = [];
for (const run of runs) {
  for (const [path, p] of Object.entries(run.paths ?? {})) {
    if (!p || p.status !== "done") continue;
    const u = p.usage ?? {};
    rows.push({
      series: run.series ?? "-",
      question: run.questionId ?? "-",
      cap: run.maxSearches ?? "-",
      path,
      score: score(p.grade),
      trap: p.grade?.trapAvoided === undefined ? "-" : p.grade.trapAvoided ? "ok" : "HIT",
      citation: p.grade?.citation ?? "-",
      citedPages: p.grade?.citedPages ?? "-",
      seconds: Math.round((p.durationMs ?? 0) / 100) / 10,
      chars: p.llmChars ?? 0,
      input: u.input ?? 0,
      cachedPct: pct(u.cached ?? 0, u.input ?? 0),
      llmCalls: p.llmCalls ?? 0,
      searches: `${p.searches ?? 0}/${p.searchesRefused ?? 0}`,
      pagesRead: p.pagesRead ?? 0,
      // Work IQ credits: 0.1 per Work IQ call sent (assumed rate); model calls not included; ask is not used.
      wqActions: p.workiqActions ?? "-",
      credits: p.workiqCredits ?? "-",
    });
  }
}
console.log("Per run and path (score = facts x trap x page; searches = done/refused)");
console.table(rows);

const groups = new Map();
for (const r of rows) {
  const key = `${r.series}|${r.question}|${r.cap}`;
  groups.set(key, { ...groups.get(key), [r.path]: r });
}
console.log("\nB vs C per series and question (tipping point: B >= C in score AND C costs > 20 % more in time, input tokens or Work IQ credits)");
const verdicts = [];
for (const [key, g] of groups) {
  if (!g.b || !g.c) continue;
  const [series, question, cap] = key.split("|");
  const slower = g.c.seconds > 1.2 * g.b.seconds;
  const costlier = g.c.input > 1.2 * g.b.input;
  const moreCredits = typeof g.c.credits === "number" && typeof g.b.credits === "number" && g.c.credits > 1.2 * g.b.credits;
  verdicts.push({
    series, question, cap,
    scoreB: g.b.score, scoreC: g.c.score,
    secondsB: g.b.seconds, secondsC: g.c.seconds,
    inputB: g.b.input, inputC: g.c.input,
    creditsB: g.b.credits, creditsC: g.c.credits,
    pagesReadC: g.c.pagesRead,
    prefer: g.b.score > g.c.score ? "B (more accurate)"
      : g.c.score > g.b.score ? "C (more accurate)"
      : slower || costlier || moreCredits ? "B (C costs > 20 % more)" : "C",
  });
}
console.table(verdicts);
