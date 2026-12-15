---
title: Scoped Work IQ retrieval
summary: A LangGraph agent that answers from selected SharePoint sites through the Work IQ MCP server, reading documents server-side with the SharePoint tools for Work IQ.
language: TypeScript
nav_order: 4
permalink: /samples/workiq-scoped-retrieval/
source: https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/workiq-scoped-retrieval
tags:
  - TypeScript
  - LangGraph
  - Work IQ
  - MCP
  - SharePoint
  - Retrieval
---

# Scoped Work IQ retrieval

This sample shows how an agent can answer questions from selected SharePoint sites or libraries by using the Work IQ MCP server alone. It finds files with Work IQ search, then reads them on the server with the SharePoint tools for Work IQ. Files are never downloaded or parsed locally.

```text
retrieve -> get_site_key -> semantic_search -> get_table_of_contents / get_document_pages -> cited answer
```

The runnable CLI and setup steps are in the [sample README](https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/workiq-scoped-retrieval#readme).

## Use the server's tools, teach the workflow

Work IQ publishes a few general MCP tools. `retrieve` searches indexed Microsoft 365 content. `call_function` is a gateway to many operations, including the SharePoint reading functions under `/sharepoint/...`. The sample does not redefine these tools. [`@langchain/mcp-adapters`](https://docs.langchain.com/oss/javascript/langchain/mcp) loads them from the server, with their own names and schemas, into a small LangGraph loop.

A [skill file](https://github.com/microsoft/enterprise-copilot-solutions/blob/main/samples/workiq-scoped-retrieval/skills/workiq-sharepoint-retrieval/SKILL.md) teaches the model how to use them:

1. **Find candidate files** with `retrieve`. Limit it to the configured locations with `OneDriveAndSharePoint.items_by_url` and the `grounding` strategy. An unscoped run (`--unscoped`) omits `items_by_url` and searches all SharePoint and OneDrive content the user can access. Each result includes a `driveId`, an `itemId` and an indexed excerpt.
2. **Get the site key** with `/sharepoint/get_site_key`. The other SharePoint tools require it.
3. **Locate passages** with `/sharepoint/semantic_search` across the most promising files. It returns scored passages with page numbers. It doesn't find files, and it can return passages even for unrelated questions, so the model should judge them by their text and score and use only the best.
4. **Read the pages before answering.** Passages point to pages; they are not a full reading. Use `/sharepoint/get_document_pages` to read the pages the best passages point to, plus adjacent pages, and `/sharepoint/get_table_of_contents` to find your way around long documents.
5. **Answer** with the document and page for each claim.

The run's prompt adds the configured locations (or says the run is unscoped), a document budget (default 5) and a passage budget (default 8) as guidance.

## Allow lists and hooks

The adapter's hooks keep the model to the tools this workflow needs:

- **Tools:** only `retrieve` and `call_function` are given to the model. Write tools such as `create_entity`, `update_entity`, `delete_entity` and `do_action` are never exposed.
- **Functions:** a `beforeToolCall` hook allows `call_function` only for `get_site_key`, `semantic_search`, `get_table_of_contents` and `get_document_pages`. It refuses any other call with an explicit error and never rewrites arguments, so the model always knows what actually ran.
- **Structured results:** Work IQ returns results as MCP `structuredContent`. An `afterToolCall` hook gives that structured result to the model as JSON text, unchanged.

Scope itself is guidance here. Work IQ always applies the signed-in user's permissions, and in a scoped run the CLI flags any `retrieve` call that wasn't limited to the configured locations. To make scope a hard boundary, add checks to the same `beforeToolCall` hook: validate `retrieve` locations and accept only file IDs that came from in-scope results. A SharePoint site key routes a request to a site; it does not limit access.

## Identity, model and hosting

Work IQ uses delegated Entra identity. Set `WORKIQ_TENANT_ID` and `WORKIQ_CLIENT_ID` to your tenant and an existing public-client app with consent for the delegated `WorkIQAgent.Ask` and `WorkIQ.Read` permissions. See [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions). The CLI signs in with the device code flow. An optional token cache, kept in the operating system's secure storage through MSAL Node extensions, skips repeat sign-ins during development. The extensions are an optional package dependency; using the cache on Linux requires libsecret development packages.

Set `MODEL_BASE_URL`, `MODEL_NAME` and `MODEL_API_KEY` for any OpenAI-compatible model that supports tool calling. An Azure OpenAI deployment works through its `/openai/v1` endpoint. Model access and billing are separate from Work IQ access.

A hosted multi-user app needs per-user delegated OAuth or on-behalf-of (OBO) tokens, never a developer's token cache or app-only Work IQ access. Document text reaches the model provider, so apply your organization's data-handling rules. The CLI also writes a local run log with full tool inputs and outputs, so treat those log files like the documents they contain.

## Limits

`retrieve` returns selected indexed results, not an exhaustive listing. The SharePoint tools for Work IQ are in preview, and live use depends on tenant enablement, consent, policy and billing. Offline tests use stub tools and a scripted model; they don't show that a tenant or model is set up.
