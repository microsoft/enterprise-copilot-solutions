# Scoped Work IQ retrieval for custom agents

## Purpose

Ground a custom agent in Microsoft 365 data with support for scoped retrieval. Each run can select a named profile of SharePoint sites or libraries, or search without a location filter. Work IQ provides file discovery, search within retrieved documents, and server-side parsing that returns document structure and page text. The sample delegates indexing, document retrieval, and parsing to Work IQ.

## Design

LangGraph is a replaceable custom-agent harness. Here it provides a model/tools loop and conversation history. The Work IQ MCP tools and skill describe the retrieval workflow; another MCP-capable framework or a custom loop can use the same contract.

The model chooses its next step from tool results. The diagram shows one typical sequence:

```mermaid
sequenceDiagram
    actor User
    participant H as Agent harness (LangGraph sample)
    participant M as Tool-calling model
    participant W as Work IQ MCP
    User->>H: Question and selected scope
    H->>M: Question, skill, scope, tool schemas
    M-->>H: retrieve(query, scoped locations)
    H->>W: retrieve(items_by_url, strategy=grounding)
    W-->>H: Candidate files, IDs, indexed excerpts
    H->>M: Candidate files
    M-->>H: call_function(get_site_key)
    H->>W: get_site_key(siteUrl)
    W-->>H: Site key
    H->>M: Site key
    M-->>H: call_function(semantic_search, selected file IDs)
    H->>W: semantic_search
    W-->>H: Scored passages and page numbers
    H->>M: Passage pointers
    M-->>H: call_function(get_document_pages)
    H->>W: get_document_pages(page numbers)
    W-->>H: Server-parsed page text
    H->>M: Supporting text
    M-->>H: Answer with page citations
    H-->>User: Answer and Sources
```

### Tool flow

| Work IQ operation | Purpose |
|---|---|
| MCP `retrieve` | Find candidate files; scoped runs pass configured URLs in `OneDriveAndSharePoint.items_by_url` with `strategy: "grounding"` |
| `/sharepoint/get_site_key` | Get a key for the SharePoint site; reuse it for files on that site |
| `/sharepoint/semantic_search` | Search within selected retrieved files; returns scored passages and page numbers |
| `/sharepoint/get_table_of_contents` | Optional. Returns headings with page ranges. The skill recommends it when headings help choose pages, such as a named section or coverage across several sections |
| `/sharepoint/get_document_pages` | Read server-parsed text for relevant pages before answering |

The LangChain MCP adapter loads Work IQ tool schemas. The model receives only `retrieve` and `call_function`; a `beforeToolCall` hook allows only the four listed SharePoint functions through `call_function`. The hook rejects other calls and preserves accepted arguments unchanged. [`SKILL.md`](skills/workiq-sharepoint-retrieval/SKILL.md) teaches the workflow and citation format. The prompt supplies the scope profile and document and passage budgets. The CLI enforces the question deadline, model-turn ceiling, and tool allow lists.

## Prerequisites

- Node.js **22.13+**.
- Work IQ enabled in the tenant, an applicable Copilot Credits billing plan, and a user assigned to that plan. See [Enable Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/enable-work-iq).
- OpenAI-compatible model endpoint and tool-calling model; Azure OpenAI supports the `/openai/v1` endpoint.
- SharePoint site/library URLs readable by the signed-in user for scoped runs.

## Setup

### 1. Configure a Microsoft Entra app registration

1. In the [Microsoft Entra admin center](https://entra.microsoft.com/), open **App registrations**. Select an existing public-client app in your Work IQ tenant or choose **New registration** and select **Accounts in this organizational directory only**.
2. Under **Authentication**, set **Allow public client flows** to **Yes** for device-code sign-in. Leave the redirect URI blank for a new registration; this flow requires no client secret.
3. Under **API permissions**, add the delegated [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions) `WorkIQAgent.Ask` and `WorkIQ.Read` for `api://workiq.svc.cloud.microsoft`. Have a tenant admin grant consent.
4. On **Overview**, copy **Directory (tenant) ID** to use as `WORKIQ_TENANT_ID` and **Application (client) ID** to use as `WORKIQ_CLIENT_ID`.

### 2. Install and configure a SharePoint retrieval scope

A retrieval scope is a named profile containing SharePoint site or library URLs. The selected profile is passed to Work IQ in the `retrieve` call's `OneDriveAndSharePoint.items_by_url` filter, which selects locations to search. Work IQ still checks every result against the signed-in user's Microsoft 365 permissions.

From the repository root:

```sh
cd samples/workiq-scoped-retrieval
npm ci
npm run build
cp scopes.example.json scopes.local.json
```

Example `scopes.local.json`:

```json
{
  "profiles": {
    "project-docs": {
      "urls": [
        "https://example.sharepoint.com/sites/Project/Shared%20Documents",
        "https://example.sharepoint.com/sites/Research"
      ]
    }
  }
}
```

Replace the example URLs with SharePoint site or library roots the signed-in user can read. Use root URLs rather than sharing links or URLs for files, folders, or views. Select the profile with `--scope project-docs`. `scopes.local.json` is ignored by Git.

### 3. Set environment variables

Set environment variables in the same shell; do not commit credentials:

```sh
export WORKIQ_TENANT_ID="<directory-tenant-id>"
export WORKIQ_CLIENT_ID="<public-client-application-id>"
export MODEL_BASE_URL="https://api.openai.com/v1" # Azure OpenAI: https://<resource>.openai.azure.com/openai/v1
export MODEL_NAME="<tool-calling-model-or-deployment>"
export MODEL_API_KEY="<model-provider-api-key>"
```

## How to use

Start a scoped multi-turn chat:

```sh
npm start -- --config scopes.local.json --scope project-docs
```

Sign in using the device-code instructions. Ask questions at the prompt; `/new` resets conversation history and `/exit` quits. Follow-up turns reuse the conversation.

Run a single question:

```sh
npm start -- --config scopes.local.json --scope project-docs --query "What risks are still open for launch?"
```

To omit the location filter and search all accessible SharePoint and OneDrive content:

```sh
npm start -- --unscoped
```

`--unscoped` cannot be combined with `--config` or `--scope`.

### Runtime options

| Option | Default | Description |
|---|---:|---|
| `--config <path> --scope <name>` | required in scoped mode | Select a named scope profile |
| `--unscoped` | off | Search all accessible SharePoint and OneDrive content; mutually exclusive with `--config`/`--scope` |
| `--query <text>` | chat | Run a single question |
| `--max-documents <n>` | 5 | Suggested maximum distinct documents per question |
| `--max-passages <n>` | 8 | Suggested maximum passages per `semantic_search` call |
| `--debug` | off | Print tool inputs and truncated outputs in the terminal |
| `--log <path>` | timestamped JSONL | Set detailed run log location |
| `--output <path>` | off | Save transcript to a new file |

Detailed JSONL logs are written on every run, even without `--debug`. Logs and transcripts may contain document text; defaults are ignored by Git. Keep custom paths out of source control and delete files when no longer needed.

## Security

- Work IQ applies the signed-in user's Microsoft 365 permissions. In scoped mode, the sample CLI logs a warning in the terminal if a `retrieve` call omits the location filter or includes URLs outside the selected profile, then lets the call proceed.
- Document text is sent to the configured model provider. Apply organizational data-handling requirements.
- The SharePoint document tools are in preview; review current Work IQ billing before use.

### Token cache

The CLI reuses sign-in by default through [MSAL Node extensions](https://www.npmjs.com/package/@azure/msal-node-extensions). The cache path is `~/.workiq-scoped-retrieval/<tenant-id>/<client-id>.json`. Set `WORKIQ_TOKEN_CACHE` only to override that path.

- macOS: Keychain.
- Windows: DPAPI-encrypted cache file at the configured path.
- Linux: Secret Service via libsecret. Building the native dependency may require development packages: `libsecret-1-dev` (Debian/Ubuntu), `libsecret-devel` (Fedora/RHEL), or `libsecret` (Arch).

If secure storage can't initialize, the CLI warns and keeps tokens in memory for that run. To clear saved sign-in, exit the CLI. On macOS or Linux, remove the `workiq-scoped-retrieval` credential entry for `<tenant-id>/<client-id>` and the marker file at the cache path. On Windows, delete the encrypted cache file. Remove any remaining `.lockfile` sidecar at that path.

## Adapting the sample

- For a hosted multi-user agent, use per-user delegated OAuth or on-behalf-of (OBO) tokens. Keep the CLI token cache for local development.

## TODO

The sample currently covers SharePoint and OneDrive documents. Follow-up work:

- [ ] Extend source coverage to Teams, email, meetings, SharePoint lists/pages, and connected sources, with source-specific scope profiles.
- [ ] Enforce scope across document reads: verify each file against the selected profile before allowing its content to be read.

## Validation

```sh
npm run typecheck
npm test
```

Offline tests use stub tools and a scripted model; they do not validate tenant consent, Work IQ availability, or model credentials.

## References

- [Work IQ MCP tools](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference)
- [Work IQ retrieve](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve)
- [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions)
- [LangChain MCP adapter](https://docs.langchain.com/oss/javascript/langchain/mcp)
- [LangGraph JS](https://docs.langchain.com/oss/javascript/langgraph/overview)
