---
title: Custom Microsoft 365 teammate with Work IQ
summary: Independently hosted teammate for Teams direct chats and Teams/Word mentions, with a custom model, bounded OpenAI Agents orchestration, dedicated agent-user Work IQ grounding, and Microsoft OpenTelemetry Distro telemetry.
language: TypeScript
nav_order: 3
permalink: /samples/custom-teammate-workiq/
source: https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/custom-teammate-workiq
tags:
  - TypeScript
  - M365 Agents SDK
  - OpenAI Agents SDK
  - Work IQ
  - Agent 365
  - OpenTelemetry
  - Teams
  - Word
  - Teammate
---

# Custom Microsoft 365 teammate with Work IQ

Bring your own model and agent harness to Microsoft 365. This sample shows how to turn your agent into a teammate that responds to one-to-one chats in Teams and mentions in Teams and Word, grounds its answers in your organization's Microsoft 365 data through Work IQ, and replies in the original conversation or comment.

The example implementation uses **Microsoft 365 Agents SDK** for activity handling, conversation context, and replies, **OpenAI Agents SDK** as the harness, and a Microsoft Foundry Chat Completions deployment with an **API key**. Foundry and the harness are implementation choices, not requirements of the Work IQ grounding pattern.

The sample includes runnable TypeScript, focused offline tests, a local development bootstrap, an optional non-root container/App Service template, and a canonical [setup and validation README](https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/custom-teammate-workiq#readme).

## Architecture

```mermaid
sequenceDiagram
    accTitle: A grounded teammate response
    accDescr: A Teams direct message or a Teams or Word mention reaches an independently hosted Microsoft 365 Agents SDK app. The model requests grounding, the app retrieves approved content through Work IQ, and the grounded answer returns to the original conversation or thread. OpenTelemetry spans cover the invocation.

    participant C as Teams / Word
    participant A as Microsoft 365<br/>Agents SDK app
    participant F as Custom model
    participant W as Work IQ MCP

    C->>+A: Authenticated<br/>message
    Note over A: Reply context<br/>+ invoke_agent
    A->>+F: Model request<br/>API key
    F-->>-A: Request retrieval
    A->>+W: retrieve<br/>Agent-user token
    W-->>-A: Scoped grounding<br/>+ source references
    A->>+F: Grounded context
    F-->>-A: Grounded answer
    A-->>-C: Original-context<br/>reply
    Note over A: OpenTelemetry<br/>span outcomes
```

## Key implementation details

| Component | Implementation in this sample |
|---|---|
| Conversation handling | Microsoft 365 Agents SDK supplies per-turn conversation context and reply routing; adapters keep Teams conversations and Word comment threads separate |
| Microsoft 365 events | [Agent 365 SDK notifications module](https://learn.microsoft.com/en-us/microsoft-agent-365/developer/notification) interprets Word comment-mention events delivered through Microsoft 365 Agents SDK |
| Agent harness | OpenAI Agents SDK runs the model/tool loop inside the app |
| Model client | An isolated Chat Completions client uses Foundry with an API key in this implementation. Other providers require adapting the model integration |
| Work IQ client | A runtime-side Streamable HTTP MCP connection authenticates as a dedicated Entra agent-user and exposes `retrieve` over an approved corpus |
| Telemetry | Microsoft OpenTelemetry Distro emits an `invoke_agent` root with correlated model, tool, and reply spans. Local metadata export is on by default; Agent365 S2S export is opt-in. See [export configuration](https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/custom-teammate-workiq#opt-into-official-agent365-export) |

## One canonical setup path

Follow the README's [local development walkthrough](https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/custom-teammate-workiq#local-development-one-happy-path). It links the exact Microsoft Learn procedures for administrator setup rather than duplicating portal instructions here.

The local bootstrap reuses a dedicated development identity/workspace, creates or reuses a persistent HTTPS dev tunnel, starts the host, verifies public readiness/auth rejection and wires the actual `/api/messages` URL through the supported **Agent365 Teams Graph/MCP Platform** registration. No Azure Bot Service deployment is needed for that route. Replacing an endpoint is a separately authorized **delete-and-create**, not an atomic update; reuse, recovery and restoration are documented.

Blueprint/child/agent-user creation, licensing, Work IQ billing/consent, policies, content/audience permissions and channel approvals remain explicit administrator prerequisites. Cloud hosting is optional and uses an **existing App Service plan, user-assigned managed identity, ACR image and Key Vault secrets**; none is required for the local demo.

## Limitations

- **Human-user authentication:** No human-user OBO or human-token acquisition is implemented. Work IQ uses the dedicated agent-user's permissions, not the caller's. See [agent-user access versus human-user OBO](https://github.com/microsoft/enterprise-copilot-solutions/tree/main/samples/custom-teammate-workiq#agent-user-access-versus-human-user-obo).
- **Conversation memory:** Each accepted message starts a fresh model run; prior exchanges are not retained.
- **Audience and triggers:** Only explicitly approved conversations/documents are accepted. One-to-one Teams chats need no mention; group/channel messages and Word comments require one. Use only synthetic content and approve the entire audience for the corpus; agent-user access does not establish each participant's authorization.
- **Task scope:** The sample retrieves grounding and replies in the original context. It exposes no business-write tools, durable jobs, scheduling, or cross-surface task continuation.
- **Delivery guarantees:** Work continues in process after acknowledgement; a crash loses it. Duplicate handling is process-local, not exactly-once delivery. A timed-out reply may already have arrived and is not retried automatically.
- **Live validation:** Model/MCP access, Teams/Word delivery, tunnel wiring and Agent365 ingestion remain unverified. Offline serialization does not prove Word rendering; the README's acceptance checklist requires grounded replies in two Word documents and Teams concurrently.
- **Agent365 telemetry acceptance:** Registration, exporter access, licensing and per-span acceptance need independent validation; HTTP 200 can contain rejected spans. This sample omits raw payloads and unavailable caller metadata even where ingestion guidance marks them required. Metadata-only acceptance and resulting Agent365/Defender/Purview visibility remain unresolved.

## References

- [Foundry OpenAI v1 API](https://learn.microsoft.com/en-us/azure/foundry/openai/api-version-lifecycle)
- [Dedicated agent-user OAuth flow](https://learn.microsoft.com/en-us/entra/agent-id/agent-user-oauth-flow)
- [Work IQ permissions](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/permissions)
- [Work IQ retrieve contract](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/work-iq/mcp/retrieve)
- [Agent365 notifications](https://learn.microsoft.com/en-us/microsoft-agent-365/developer/notification)
- [Microsoft OpenTelemetry Distro](https://learn.microsoft.com/en-us/microsoft-agent-365/developer/microsoft-opentelemetry)
- [Agent365 ingestion concepts](https://learn.microsoft.com/en-us/microsoft-agent-365/developer/observability-concepts)
