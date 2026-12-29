# Work IQ search strategies: generic, scoped skill, or full document

## Purpose

An agent that grounds answers in SharePoint or OneDrive documents through [Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference) can search in several ways. This sample measures three of them with the same agent loop and packages the result as an orchestrator skill that picks one:

- [`demo/`](demo/): a local web app that sends one prompt to three agents in parallel and grades their answers, citations and costs;
- [`skills/workiq-search-strategy/`](skills/workiq-search-strategy/SKILL.md): the skill that chooses strategy A, B or C, with the [measured findings](skills/workiq-search-strategy/references/findings.md) and a [script](skills/workiq-search-strategy/scripts/summarize-export.mjs) that turns a demo export into updated thresholds;
- [`test-documents/`](test-documents/): synthetic "Northwind" PDFs ready to upload, and how to regenerate them.

It builds on [Scoped Work IQ retrieval](../workiq-scoped-retrieval/): strategy B is that sample's [`workiq-sharepoint-retrieval` skill](../workiq-scoped-retrieval/skills/workiq-sharepoint-retrieval/SKILL.md) and scope-profile approach, used unchanged.

## The three strategies

All three use the same model, the Responses API, the same reasoning effort, the same limits (12 model turns, 10-minute deadline, 5 documents, 8 passages) and the same search cap. Only the tools differ.

```mermaid
flowchart LR
    Q[Question] --> A["A: retrieve, no location filter"]
    Q --> B["B: scoped retrieve + SharePoint skill"]
    Q --> C["C: scoped retrieve + read_full_document"]
    A --> AX[Indexed excerpts]
    B --> BX["semantic_search pointers, then chosen pages"]
    C --> CX[Every page of chosen documents]
    AX --> R[Answer, Sources, grade, costs]
    BX --> R
    CX --> R
```

| | A - generic grounding | B - scoped SharePoint skill | C - full-document read |
|---|---|---|---|
| Tools | `retrieve` (`strategy: "grounding"`), no location filter | `retrieve` filtered to the profile + `call_function` limited to `/sharepoint/get_site_key`, `semantic_search`, `get_table_of_contents`, `get_document_pages` | `retrieve` filtered to the profile + `read_full_document(driveId, itemId)` (all pages via `get_document_pages`, 25 per call) |
| What the model sees | Indexed excerpts per file | Scored passages (page pointers), then the pages it chooses | Every page of the documents it chooses |
| Citations | Document level; page numbers are guesses | Precise pages | Right pages, sometimes wide ranges |

## Measured findings

Measured on one small synthetic corpus (3 PDFs, 41 pages, about 55k characters), French questions, one reasoning-model deployment, 11 live runs. Details are in [`findings.md`](skills/workiq-search-strategy/references/findings.md).

| Path | Facts found | Superseded-value trap | Pages cited | Characters sent | Input tokens (cached) | Time |
|---|---|---|---|---|---|---|
| A | variable (all but one question in series 1; 0/1 on Q1 and 3/5 on Q6 in series 2) | hit once | wrong in every run that cited a page | 18k-52k | 4k-12k | 12-41 s |
| B | 100 % | always avoided | right, 1-2 pages per document | 56k-82k | 29k-51k (66-77 %) | 22-42 s |
| C | 100 % with a search cap of 3 | always avoided | right, sometimes wide ranges | 77k-111k | 24k-49k (23-56 %) | 17-36 s |

- A is cheapest but cannot be trusted for page citations, multi-document answers or amended values.
- B and C were equally accurate on this corpus; **no B/C tipping point was reached** at 41 pages.
- A search cap of 2 starved A and C on one question; multi-document questions need 3.
- Chaining turns with `previous_response_id` cut B's transmitted characters from about 171k to 57k-82k per question; input tokens did not drop, but most became cached.

### Work IQ credits

The demo counts **0.1 credit per call sent to the Work IQ MCP server**: each `retrieve` and each `call_function` (`get_site_key`, `semantic_search`, `get_table_of_contents`, `get_document_pages`). For C, `read_full_document` is a local tool; each `get_document_pages` batch it sends is counted, not the local call. Searches refused by the search cap make no Work IQ call and cost 0. Model calls are billed separately and are not counted. `ask` is never used in this sample; it is priced differently. The rate is the constant `WORKIQ_CREDITS_PER_ACTION` in [`demo/server/pipeline.ts`](demo/server/pipeline.ts): an assumption to check against current Work IQ pricing.

| Path | Credits per question (derived from the measured runs) | What drives it |
|---|---|---|
| A | 0.2-0.3 | Number of `retrieve` calls, bounded by the search cap |
| B | 0.4-0.8 | `retrieve`, site key, `semantic_search` and page reads; does not grow with document size |
| C | 0.4-0.8 when it read documents | `retrieve`, site key and `floor(pages / 25) + 1` page batches per document; grows with page count (about 1.0 to read a 200-page document) |

These ranges are derived from tool-call counts of the last measured series (see [`findings.md`](skills/workiq-search-strategy/references/findings.md#work-iq-credits-derived)); the demo now measures and exports `workiqActions` and `workiqCredits` per path.

### Provisional thresholds

| Key | Value | Status |
|---|---|---|
| `smallCorpusPages` | 45 pages | Provisional: C was accurate up to 41 pages; nothing larger measured |
| `smallCorpusChars` | 120k characters sent | Provisional: max measured for C was 111k |
| `longDocumentPages` | 60 pages | Provisional: extrapolated; to be measured on the 200-page tier |
| `wideCitationPages` | more than 5 pages per document | Grading rule |
| `searchCap` | 3 (2 for a single-document lookup) | Measured |

Run the tier series (S1, S3, S6, long; see [`test-documents`](test-documents/)), export the measures (including credits) from the demo and run `node skills/workiq-search-strategy/scripts/summarize-export.mjs <export.json>` to replace these values. The update rule is in the [skill](skills/workiq-search-strategy/SKILL.md#provisional-thresholds).

## Prerequisites

- Node.js **22.18+**.
- Work IQ enabled in the tenant, an applicable Copilot Credits billing plan and a user assigned to it. See [Enable Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq).
- A Microsoft Entra **public-client** app registration with public client flows enabled and the delegated [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) `WorkIQ.Read` and `WorkIQAgent.Ask` for `api://workiq.svc.cloud.microsoft`, with admin consent. Follow [step 1 of the scoped retrieval sample](../workiq-scoped-retrieval/README.md#1-configure-a-microsoft-entra-app-registration).
- An OpenAI-compatible endpoint whose deployment supports the **Responses API** with function tools, for example Azure OpenAI `https://<resource>.openai.azure.com/openai/v1`. `/chat/completions` is not used: it refuses function tools when reasoning is on.
- SharePoint document libraries the signed-in user can read, holding the [test documents](test-documents/) or your own.

## Setup

From the repository root:

```powershell
cd samples/workiq-search-strategies/demo
npm ci
npm run build
Copy-Item .env.example .env.local
Copy-Item scopes.example.json scopes.local.json
```

Fill in `.env.local` (tenant ID, client ID, model endpoint, deployment name and key) and replace the URLs in `scopes.local.json` with your library roots. Both files are ignored by Git.

## Run

```powershell
.\start.ps1      # or: npm start
```

Open http://127.0.0.1:4319, sign in with the device code, choose a profile and a question, and run the comparison. See the [demo README](demo/README.md) for the UI, measures, grading, search cap and export.

## Upload the test documents

Upload the PDFs from [`test-documents/`](test-documents/) to SharePoint libraries, wait for Work IQ to index them, then add one profile per library to `scopes.local.json`. Name tier profiles `palier-S1`, `palier-S3`, `palier-S6` and `palier-long`. The [test documents README](test-documents/README.md) lists which file goes into which library.

## Use the skill

Give [`SKILL.md`](skills/workiq-search-strategy/SKILL.md) to an orchestrator that has the Work IQ MCP tools. It explains how to measure the candidate corpus, a decision table, escalation rules (start cheap, escalate on proof failure, always look for overriding documents) and an output contract (answer, strategy, sources with pages, conflicts and amendments, coverage).

## Limitations

- Thresholds are provisional: one small synthetic corpus, French questions, one model deployment and 11 runs. The B/C tier series has not been run.
- Timing starts at path launch and includes opening the Work IQ connection; it excludes the time an orchestrator spends choosing a strategy.
- Grading looks for expected values in the answer; it does not judge reasoning.
- Unscoped `retrieve` results vary between runs and depend on everything the user can read.
- Work IQ does not paginate DOCX files; page citations need PDFs.
- Document text is sent to the configured model provider. A scope is a filter, not a security boundary: Work IQ enforces the signed-in user's permissions.
- The SharePoint document functions are in preview; review current Work IQ billing before use.
- Server error messages and test names are in French; the UI is in English and French.

## Validation

```powershell
cd demo
npm run typecheck
npm test
```

Offline tests use Work IQ and model doubles over the real MCP Streamable HTTP transport; they do not validate tenant consent, Work IQ availability or model credentials.

## References

- [Work IQ MCP tools](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference)
- [Work IQ retrieve](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve)
- [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions)
- [Azure OpenAI Responses API](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/how-to/responses)
