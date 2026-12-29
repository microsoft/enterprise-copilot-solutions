# Work IQ search strategies demo: generic grounding (A), scoped skill (B), full document (C)

A small local web app. A Node.js/TypeScript server listens **only on 127.0.0.1** and serves a Fluent UI page (English and French). The same editable prompt is sent **in parallel** to three agents that share one model/tool loop (`server/agent.ts`, adapted from [`workiq-scoped-retrieval`](../../workiq-scoped-retrieval/)): same model, same Responses API, same reasoning effort, same guardrails (12 model turns, 10-minute deadline, 5 documents) and the same answer format (`[n]` citations and a "Sources" list). **Only the tools differ.**

- **A, generic grounding**: one tool, Work IQ `retrieve` (`strategy: "grounding"`) **without a location filter**. An `items_by_url` requested by the model is removed and the trace says so. The agent can rephrase and call `retrieve` again; it answers from the indexed excerpts. No skill, only a short instruction.
- **B, scoped SharePoint skill**:
  - the system prompt is the skill [`workiq-sharepoint-retrieval/SKILL.md`](../../workiq-scoped-retrieval/skills/workiq-sharepoint-retrieval/SKILL.md), read in place from the sibling sample, followed by "This run": profile, URLs and budgets;
  - tools: `retrieve` and `call_function`, with the schemas returned by Work IQ. `call_function` is limited to `/sharepoint/get_site_key`, `semantic_search`, `get_table_of_contents` and `get_document_pages`. Any other call is refused and the refusal is returned to the model;
  - a non-blocking warning is logged when `retrieve` leaves the profile, as in the sample;
  - `semantic_search` output reaches the model as **pointers**: at most 8 passages (the sample's `--max-passages`), sorted by score, each with its page range, score and an excerpt capped at 600 characters. The server never chooses pages.
- **C, full document**: `retrieve` forced to the profile and a local tool `read_full_document(driveId, itemId)`. It accepts only documents returned by `retrieve` in the profile (5 at most), calls `get_site_key`, then `get_document_pages` in batches of 25 for **every** page (200 at most), and returns the text page by page. The budget is 600,000 characters per run (`WQ_FULL_CONTEXT_CHARS`); beyond it, the tool reports `truncated`.

**Model: Responses API with chained state.** Every call goes to `<MODEL_BASE_URL>/responses` (Azure OpenAI v1) with the same model and no forced `reasoning_effort`; the deployment default applies and the UI shows it on each turn. `/chat/completions` is not used: with reasoning on, it refuses function tools (HTTP 400). Between turns each agent sends `previous_response_id` and only the new content. This reduces transmitted data; the model still processes the full context, so billed input tokens do not necessarily drop (most become cached). If the endpoint refuses `previous_response_id`, the path visibly falls back to replaying the full history. `WQ_STATE=replay` forces that mode. If the deployment does not support `/responses`, the error is explicit and nothing falls back.

**Pages or blocks.** Only PDFs keep their pagination in Work IQ. A DOCX is exposed as a few text blocks (a 35-page DOCX gave 2), so DOCX sources are shown as "Work IQ block N/M" with the matched section, never "p. N". Use the PDFs in [`../test-documents`](../test-documents/).

## Measures and export

Each path shows the answer and its citations first, then:

- **Total time**, measured by the server from launch to the path's final answer, including opening the shared Work IQ connection. It does **not** include the time an orchestrator would spend choosing a strategy.
- **Characters sent to the model** (instructions and tool schemas, replayed history, new content), **tokens** reported by the API (input, cached, output), **model and tool calls**, **pages read or sent** and **excerpts received**.
- **Work IQ credits**: 0.1 credit per call sent to Work IQ (`retrieve`, each `call_function`, each `get_document_pages` batch of `read_full_document`), shown as `0.6 credits · 6 Work IQ actions`. Refused searches cost 0; model calls are billed separately and not counted; `ask` is never used (it is priced differently). The rate is `WORKIQ_CREDITS_PER_ACTION` in `server/pipeline.ts`, an assumption to check against current Work IQ pricing. Each step of the trace shows its own cost.
- A detailed trace: time breakdown, every turn and tool call with arguments and response, Work IQ and model transport bodies.

**Export measures (JSON)** downloads `GET /api/metrics`: a summary of every finished comparison of the server session, kept in memory (500 at most) and cleared on exit. Per path it holds the tools, time, characters, tokens, Work IQ actions and credits (`workiqActions`, `workiqCredits`), calls, searches, pages, titles of documents read and the grade. The export contains **no document content**: no excerpt, page text or answer. Summarize it with [`summarize-export.mjs`](../skills/workiq-search-strategy/scripts/summarize-export.mjs).

## Synthetic use case and grading

`usecase/northwind-voyages.json` (FR) and `usecase/northwind-travel.en.json` (EN) describe an **entirely fictitious** 35-page travel and expense manual ("Northwind", v2) with questions, expected answers and reference pages. These JSON files are at once the document source, the data for test doubles and the grading grid.

Multi-document questions Q6 and Q7 need two short companion documents (3 pages each, FR and EN): an amendment that replaces some manual values from a given date, and a grid of zones and approvers. Each contains a **trap**: a value replaced by the amendment. If the answer presents the old value as current, the trap is marked as hit.

When the prompt exactly matches a grid question, the UI grades A, B and C on **expected facts found**, **right page cited**, **trap avoided** and **documents cited**. Time, characters and tokens are costs, not scores. Grading looks for expected values in the answer; it does not judge reasoning. A citation wider than 5 pages in one document counts as a "wide range", not as the right page. Abbreviated titles written by the model are matched to the documents read by word overlap.

## Search cap

"Max searches per path" ranges from 1 to 5 (default 2) and applies equally to A, B and C. `retrieve` and `/sharepoint/semantic_search` count; `get_site_key`, `get_table_of_contents`, page reads and `read_full_document` do not. Beyond the cap the tool no longer calls Work IQ and returns "Search limit reached… Answer with what you have". The cap is stated in each agent's instructions. With the default of 2, B can search passages in only one document on a multi-document question; use 3 for Q6 and Q7.

## Tier series (B/C tipping point)

A profile named `palier-<series>` sets the `series` label of the export. Each profile must be a **document library** (the scope parser refuses folders). See [`../test-documents`](../test-documents/) for which PDFs go into each library.

| Profile | Library | Content |
|---|---|---|
| `palier-S1` | `PalierS1` | manual v2 (35 pages) |
| `palier-S3` | `PalierS3` | manual, amendment, grid (41 pages) |
| `palier-S6` | `PalierS6` | S3 + 3 decoy policies (143 pages) |
| `palier-long` | `PalierLong` | consolidated compendium (200 pages) |

With `palier-long`, Q3, Q6 and Q7 are graded on the compendium's own pages (17, 19, 34, 39-41).

## Prerequisites

- Node.js **22.18+** (TypeScript runs with Node's built-in type stripping).
- A Microsoft Entra public-client app with delegated `WorkIQAgent.Ask` and `WorkIQ.Read` and admin consent, as described in [the scoped retrieval sample](../../workiq-scoped-retrieval/README.md#1-configure-a-microsoft-entra-app-registration). No client secret.
- An HTTPS OpenAI-compatible endpoint whose deployment supports the **Responses API** and function tools, for example Azure OpenAI `https://<resource>.openai.azure.com/openai/v1`.
- SharePoint sites or libraries the signed-in user can read.

## Setup

From the repository root:

```powershell
cd samples/workiq-search-strategies/demo
npm ci
npm run build                                   # bundles Fluent UI into public/ (no CDN)
Copy-Item .env.example .env.local               # then fill in .env.local in an editor
Copy-Item scopes.example.json scopes.local.json # replace with your SharePoint library URLs
```

`.env.local` and `scopes.local.json` are ignored by Git. The server never sends Entra values, the model key or tokens to the browser.

## Run

```powershell
.\start.ps1        # or: npm start
```

Open **http://127.0.0.1:4319**.

1. **Configuration and sign-in.** If a setting is missing, the UI names it and disables every run. No fallback results are shown.
2. **Sign in.** A device code is shown; enter it at `https://microsoft.com/devicelogin`. The token stays in server memory.
3. Enter the **prompt** (or pick a use-case question), choose the **profile** for B and C, and set the search cap.
4. **Run the comparison.** A dialog asks for explicit consent on each run: A searches everything your account can read, and excerpts and pages are sent to the configured model endpoint.
5. Changing the prompt or profile marks results as stale.

"Clear results" removes traces kept in memory. Stopping the server clears tokens, traces and excerpts.

The **English / Français** toggle switches all fixed UI text and the instructions sent to the model. The prompt is never translated. Technical server error messages and test names are in French.

## Guardrails

- **Network**: loopback only; `Host` and `Origin` checks; anti-CSRF token; JSON bodies of 16 KB at most; strict CSP (`default-src 'none'`); no external resources.
- **Read-only**: only `retrieve` and the four SharePoint document functions are allowed; every B URL is checked against the profile. A location filter is a requested scope, not a permission: Work IQ applies the account's rights.
- **Data**: document content is treated as untrusted; the model is told not to follow instructions it contains; rendering is plain text.
- **Logs**: counters only, no prompt, excerpt, token or key.

## Validation

```powershell
npm run typecheck
npm test       # builds the UI, then runs MCP and model doubles over the real Streamable HTTP transport
```

End-to-end UI check (headless Edge, test doubles only):

```powershell
node test/ui-server.ts          # prints the app and inspect URLs
$env:EDGE_TEST_EXE = "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe"
node test/ui-e2e.mjs <app> <inspect> $env:TEMP\wq-shots
```

Test doubles exist only in tests; the UI then shows "Test doubles · no real call". `npm start` never uses simulated data. Offline tests do not validate tenant consent, Work IQ availability or model credentials.

## Regenerating the use case

```powershell
node usecase/make-multidoc.mjs   # amendment and grid (FR/EN), adds Q6 and Q7 to the manuals
node usecase/make-tiers.mjs      # decoy policies and the 200-page compendium (FR), deterministic
node usecase/build-docx.mjs usecase/northwind-voyages.json out.docx
npm run build:tokens             # only if ui-src/tokens.txt changes
```

`build-docx.mjs` inserts an explicit page break between logical pages. Export the DOCX to PDF with Word to freeze pagination; the ready-to-upload PDFs are in [`../test-documents`](../test-documents/).

This demo does not reproduce Microsoft 365 Copilot internals.
