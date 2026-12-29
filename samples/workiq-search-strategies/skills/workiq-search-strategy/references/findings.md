# Findings behind the strategy skill

Evidence from the Work IQ live demonstrator. All runs used synthetic "Northwind" documents (marked synthetic),
French questions, one reasoning-model deployment (Responses API, medium reasoning effort) and the same agent loop
for the three paths. No document content is reproduced here.

## Setup

- **Corpus:** 3 PDFs in one SharePoint document library: a travel and expense manual (35 pages), an amendment that
  replaces some manual values from a given date (3 pages) and a grid of zones and approvers (3 pages). In total
  41 pages, about 55k characters.
- **Questions:** Q1-Q5 need one document (a cap, a procedure, a mileage rate in an appendix). Q6 and Q7 need all three
  documents, and contain a **trap**: a manual value replaced by the amendment.
- **Grading:** expected facts, expected document and page per fact, "trap avoided", documents cited out of expected,
  citation precision (more than 5 pages in one document = `wide-range`), and evidence (the cited source text contains
  the answer).
- **Timing:** from path launch, including opening the shared Work IQ connection. It excludes the time an orchestrator
  would spend choosing a strategy.

## Series 1 - Q1 to Q7, cap unlimited, before the grading fixes

Seven runs, reported run by run at the time. Ranges per path.

| Path | Facts found | Trap avoided (Q6 / Q7) | Pages | Characters sent | Time |
|---|---|---|---|---|---|
| A - generic grounding | all except Q2 (2/4) | yes / **no** | often wrong, manual sometimes not cited | 26k-52k | 19-41 s |
| B - scoped skill | 100 % | yes / yes | always right and precise | 56k-82k | 22-41 s |
| C - full document | 100 % | yes / yes | right, sometimes a range of 8-28 pages | 77k-106k | 17-32 s |

- B read 3-11 pages, C 35-41 pages. B sent 20-35 % fewer characters than C, but often used **more input tokens**
  (more turns), 70-80 % of them cached, and was usually slightly slower.
- On Q7 one Work IQ function returned an error; B recovered on its own.
- `previous_response_id` chaining worked on every run: B went from about 171k characters per question (full history
  replayed each turn) to 57k-82k.
- Grading flaws found and fixed afterwards: wide citations counted as "right page"; three false "no cited source
  contains the answer" (shortened titles written by the model, A sources without text).

## Series 2 - after the grading fixes, with a search cap

Four runs on the same corpus. Tokens are the API `usage` totals across all turns.

| Run | Path | Facts | Trap | Docs cited | Citation | Pages cited | Time | Chars sent | LLM / tool calls | Searches | Input tokens (cached) | Output | Pages read |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Q1, cap 2 | A | 0/1 | - | - | none | 0 | 12.4 s | 18k | 3 / 2 | 2 | 4.1k (64 %) | 166 | 0 |
| Q1, cap 2 | B | 1/1 | - | - | right page | 1 | 33.7 s | 63k | 5 / 5 | 2 | 29.1k (66 %) | 747 | 4 |
| Q1, cap 2 | C | 0/1 | - | - | none | 0 | 12.4 s | 20k | 3 / 2 | 2 | 4.5k (64 %) | 189 | 0 |
| Q1, cap 3 | A | 0/1 | - | - | wrong page | 1 | 19.6 s | 29k | 3 / 3 | 3 | 7.5k (35 %) | 445 | 0 |
| Q1, cap 3 | B | 1/1 | - | - | right page | 1 | 24.1 s | 61k | 5 / 4 | 2 | 28.6k (68 %) | 567 | 4 |
| Q1, cap 3 | C | 1/1 | - | - | right page | 2 | 17.3 s | 81k | 3 / 2 | 1 | 24.3k (23 %) | 403 | 35 |
| Q7, cap 3 | A | 3/3 | yes | 3/3 | wrong page (manual) | 1 | 24.5 s | 38k | 3 / 3 | 3 | 12.5k (49 %) | 747 | 0 |
| Q7, cap 3 | B | 3/3 | yes | 3/3 | right page | 2 | 41.8 s | 81k | 6 / 8 | 3 | 51.4k (77 %) | 1,608 | 9 |
| Q7, cap 3 | C | 3/3 | yes | 3/3 | right page | 1 | 29.4 s | 97k | 4 / 5 | 2 | 48.8k (56 %) | 891 | 41 |
| Q6, cap 3 | A | 3/5 | yes | 3/3 | wrong page (all 3) | 3 | 21.4 s | 38k | 3 / 3 | 3 | 10.3k (37 %) | 763 | 0 |
| Q6, cap 3 | B | 5/5 | yes | 3/3 | right page | 2 | 27.8 s | 74k | 5 / 6 | 2 | 39.7k (71 %) | 1,334 | 11 |
| Q6, cap 3 | C | 5/5 | yes | 3/3 | right page | 4 | 36.3 s | 111k | 4 / 6 | 3 | 38.8k (34 %) | 1,461 | 41 |

- **The fixes work live:** evidence is "yes" for every path that cited the right document, and precision is
  reported (B cited 1-2 pages, C 1-4).
- **A is variable:** it avoided the Q7 trap here but fell into it in series 1. Its pages were wrong in every run
  where it cited one.
- **Cap 2 is too low for exploratory paths:** on Q1, A and C spent both searches on `retrieve` without reaching the
  answer; B still answered. Cap 3 let C answer. Multi-document questions need 3 (B: one `retrieve`, then one
  `semantic_search` per document, in parallel).
- **B vs C on this corpus:** equal accuracy. C used fewer LLM calls and similar or fewer input tokens; B was faster
  on Q6, C on Q1 and Q7. There is **no B/C tipping point at about 55k characters / 41 pages**.

### Work IQ credits (derived)

The demonstrator did not count credits during these runs. The values below are **derived** from the tool-call counts
above at 0.1 credit per Work IQ call (assumed rate). A: every tool call is a `retrieve`. B: every tool call is a Work IQ
call (assumes none was refused by the cap). C: `retrieve` calls + one site key + `floor(pages / 25) + 1` page batches
per document read (35-page manual: 2; 3-page companions: 1 each). Model calls are not included; `ask` was never used.

| Run | A | B | C |
|---|---|---|---|
| Q1, cap 2 | 0.2 | 0.5 | 0.2 (read nothing) |
| Q1, cap 3 | 0.3 | 0.4 | 0.4 |
| Q7, cap 3 | 0.3 | 0.8 | 0.7 |
| Q6, cap 3 | 0.3 | 0.6 | 0.8 |

On this 41-page corpus B and C cost about the same in credits. C's credits grow with page count, B's do not: on the
200-page `long` tier, reading the compendium whole takes 8 batches (about 1.0 credit with `retrieve` and the site key).
The demonstrator now exports `workiqActions` and `workiqCredits` per path, so the tier series will measure them.

## Earlier lessons (fixed-pipeline phase, before the agent design)

- `/v1/chat/completions` returns HTTP 400 for function tools with `reasoning_effort`; `/v1/responses` works.
- Raw `semantic_search` output reached 44k characters for 10 passages; replaying it twice per question doubled the
  cost. Bounding to 8 passages x 600 characters fixed it.
- Passage scores clustered between 0.80 and 0.82; a heuristic page selector narrowed a designated range (30-33 to
  32-33) and lost the answer on page 31. Letting the agent choose pages removed this class of failure.
- A DOCX was exposed by Work IQ as 2 "pages" (text blocks); PDFs have real page numbers, sometimes as ranges.
- Unscoped `retrieve` returned 0 results on one Q1 run and results on others. A fixed pipeline that passed the raw
  question to a scoped `retrieve` found nothing on Q2, where the agent's reformulated query succeeded.

## Pending: the B/C tier series

Not yet run. Same questions (Q3, Q6, Q7), cap 3, one document library per tier (scope = library):

| Series | Library content | Pages | Purpose |
|---|---|---|---|
| `S1` | the manual only | 35 | Baseline, one document |
| `S3` | manual, amendment, grid | 41 | Current corpus, as a library |
| `S6` | S3 + 3 decoy policies (purchasing, seminars, fleet) | about 140 | Does C still read everything? Does B still find the right documents? |
| `long` | one consolidated 200-page compendium (same facts, different pages) | 200 | Single long document: C cost and truncation vs B targeted reads |

For each run and path the export records `series`, `maxSearches`, `searches`, `searchesRefused`, `durationMs`,
`llmChars`, `llmCalls`, `toolCalls`, `workiqActions`, `workiqCredits`, input, cached and output tokens, `pagesRead`, and the grade (facts, trap,
documents, citation, cited pages, wide citation, evidence). It also tells whether a library URL is honoured as a
`retrieve` scope, which has not been observed live yet.

To update the skill thresholds: `node scripts/summarize-export.mjs workiq-metrics.json`, then apply the update rule
in `SKILL.md` ("Provisional thresholds").
