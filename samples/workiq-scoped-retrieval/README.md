# Scoped Work IQ retrieval

A small TypeScript CLI agent that answers questions from selected SharePoint sites or libraries through the [Work IQ](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference) MCP server. Documents are read on the server with the SharePoint tools for Work IQ; nothing is downloaded or parsed locally.

```text
retrieve (find files) -> get_site_key -> semantic_search (passages) -> get_table_of_contents / get_document_pages -> cited answer
```

- **Tools come from the MCP server.** [`@langchain/mcp-adapters`](https://www.npmjs.com/package/@langchain/mcp-adapters) loads Work IQ's own tool names, descriptions and schemas into a small LangGraph loop.
- **A skill teaches the workflow.** [`skills/workiq-sharepoint-retrieval/SKILL.md`](skills/workiq-sharepoint-retrieval/SKILL.md) explains when to use each tool, plus this run's scope and budgets.
- **Two-level allow list.** The model gets only `retrieve` and `call_function`. Inside `call_function`, only the four `/sharepoint/...` reading functions are allowed. Write tools such as `do_action` and `delete_entity` are never exposed.

## Requirements

- Node.js 22.13 or newer.
- An Entra public-client app with the delegated Work IQ permissions `WorkIQAgent.Ask` and `WorkIQ.Read`, with consent granted. The sample never creates apps or grants consent.
- Work IQ enabled for the tenant, with applicable Copilot Credits billing.
- An OpenAI-compatible, tool-calling model endpoint.
- SharePoint site or library URLs that the signed-in user can read.

## Configure and run

```sh
cp scopes.example.json scopes.local.json   # add the site/library URLs to search
npm ci && npm run build
export WORKIQ_TENANT_ID="<tenant-uuid>"
export WORKIQ_CLIENT_ID="<public-client-app-uuid>"
export MODEL_BASE_URL="https://api.openai.com/v1"   # or an Azure OpenAI .../openai/v1 endpoint
export MODEL_NAME="<tool-calling-model>"
export MODEL_API_KEY="<provider-credential>"
npm start -- --config scopes.local.json --scope project-docs
```

To search everything the signed-in user can access instead of a scope profile, use `--unscoped` in place of `--config` and `--scope`:

```sh
npm start -- --unscoped
```

Without `--query`, the CLI starts a multi-turn chat. Follow-up questions keep the earlier conversation, including documents already read; `/new` starts over and `/exit` quits. Add `--query "..."` for a single question. A spinner shows while the agent works, and each tool call is printed as `⚙ tool call`.

Options:

- `--debug` prints each tool call's full input and output, with nested JSON decoded.
- `--max-documents` sets how many distinct documents the agent should read. The default is 5.
- `--max-passages` sets how many passages to use from each `semantic_search` call. The default is 8.
- `--log <path>` sets where the run log is written. By default each run writes `logs/<timestamp>.local.jsonl`, with every question, each tool call's full input and output, and each answer, so you can review a run without rerunning it with `--debug`. Logs contain document content, are ignored by Git and are readable only by you; delete them when you're done.
- `--output <path>` writes the full transcript to a new file that only you can read.

Sign-in uses the device code flow, pinned to `WORKIQ_TENANT_ID`. To reuse tokens between runs during local development, set `WORKIQ_TOKEN_CACHE=.token-cache.local.json`. Tokens are stored with [MSAL Node extensions](https://www.npmjs.com/package/@azure/msal-node-extensions) in the operating system's secure storage: Keychain on macOS, a DPAPI-encrypted file at that path on Windows, and libsecret on Linux. On macOS and Linux the file only records when the cache changed. There's no plaintext fallback; if secure storage isn't available, sign-in fails. To sign out, delete the `workiq-scoped-retrieval` entry from your OS credential store and the file.

The MSAL extensions package is optional, so installs can work without native secure-storage support when token caching is disabled. To use the cache on Linux, install the platform's libsecret development package before `npm ci` (for example, `libsecret-1-dev` on Debian/Ubuntu, `libsecret-devel` on Fedora/RHEL, or `libsecret` on Arch); caching fails explicitly if the secure store is unavailable. To sign out, delete the `workiq-scoped-retrieval` credential-store entry on macOS/Linux, or delete the DPAPI cache file on Windows. Also remove the cache marker file and its `.lockfile` sidecar.

Answers are followed by a numbered list of sources. Tool calls are printed as they happen, and in a scoped run a `retrieve` call that is not limited to the configured locations is flagged.

```sh
npm run typecheck
npm test
```

## What is enforced, and what is guidance

| Enforced in code | Guidance in the skill and the run's prompt |
|---|---|
| Delegated access: Work IQ returns only what the signed-in user can open | Search only the configured sites or libraries (or, with `--unscoped`, all accessible SharePoint and OneDrive content) |
| Only `retrieve` and `call_function` are exposed | Locate passages with `semantic_search`, then read those pages before answering |
| `call_function` is limited to `get_site_key`, `semantic_search`, `get_table_of_contents` and `get_document_pages` | Document and passage budgets |
| A disallowed call is refused, never rewritten | Cite the document and page for each claim |
| Run deadline and a limit on model turns | |

Work IQ returns results as MCP `structuredContent`. An `afterToolCall` hook passes that structured result to the model as JSON text, unchanged, because the adapter otherwise keeps it out of the model's context.

Scope is guidance in this sample. With `--unscoped`, the model is told to search without `items_by_url`, so results can come from any SharePoint site or OneDrive the user can open. In a scoped run, the model is told which locations to search and passes them in `retrieve`'s `OneDriveAndSharePoint.items_by_url`. A site key routes a request to a site; it is not a permission boundary. To make scope a hard boundary, add checks in the same `beforeToolCall` hook: verify `retrieve` arguments against the configured locations, and only accept file IDs that came from in-scope results. Refuse calls that fail a check rather than rewriting them, so the model knows exactly what ran.

## Boundaries and references

Work IQ runs as the signed-in user. Document text reaches your model provider, so apply your organization's data-handling rules. A hosted multi-user app needs per-user delegated OAuth or on-behalf-of (OBO) tokens. Never reuse developer token caches or app-only Work IQ access. The SharePoint tools for Work IQ are in preview; review Work IQ billing for their usage.

More detail: [Scoped Work IQ retrieval](https://microsoft.github.io/enterprise-copilot-solutions/samples/workiq-scoped-retrieval/).

- [Work IQ MCP tools](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/tool-reference)
- [Work IQ retrieve](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve)
- [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions)
- [LangChain MCP adapters](https://docs.langchain.com/oss/javascript/langchain/mcp)
- [LangGraph JS](https://docs.langchain.com/oss/javascript/langgraph/overview)
