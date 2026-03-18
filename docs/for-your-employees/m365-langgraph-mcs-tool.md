---
layout: sample
title: M365 Agents SDK + LangGraph + Copilot Studio Tool
category: For Your Employees
category_url: /for-your-employees/
summary: A custom engine agent deployed to M365 Copilot that uses LangGraph for orchestration and calls a Copilot Studio agent as a tool, with full SSO and streaming.
tech: TypeScript
order: 1
---

# M365 Agents SDK + LangGraph + Copilot Studio Tool

A custom engine agent deployed to M365 Copilot and Teams that uses **LangGraph** for orchestration and calls a **Copilot Studio agent as a tool** — with full SSO and streaming.

<div class="badges">
  <span class="badge">TypeScript</span>
  <span class="badge">M365 Agents SDK</span>
  <span class="badge">LangGraph</span>
  <span class="badge">Azure OpenAI</span>
  <span class="badge">Copilot Studio</span>
  <span class="badge">SSO</span>
</div>

## Architecture

<div class="mermaid">
sequenceDiagram
    participant U as M365 Copilot User
    participant A as M365 Agents SDK<br/>(Express server)
    participant L as LangGraph ReAct Agent<br/>(Azure OpenAI)
    participant C as Copilot Studio Agent<br/>(M365 Agents SDK client)

    U->>A: User prompt
    A->>A: SSO token exchange
    A->>L: HumanMessage
    L->>L: Decide tool call
    L->>C: ask_copilot_studio_agent(message)
    C-->>A: Stream activities (typing, text)
    A-->>U: Stream response to M365 Copilot
</div>

## Key Features

- **LangGraph orchestration** — ReAct agent decides when to call Copilot Studio vs. answer directly or use other tools
- **Copilot Studio as a tool** — The MCS agent is wrapped as a LangGraph tool (`ask_copilot_studio_agent`), keeping the LLM in control of routing
- **Full SSO flow** — User signs in once via M365 Copilot; tokens are exchanged and forwarded to Copilot Studio with delegated permissions
- **Streaming end-to-end** — LLM tokens and MCS responses both stream to the user in real time via the M365 Agents SDK activity protocol
- **Conversation continuity** — MCS conversation ID is persisted across turns so the Copilot Studio agent retains context
- **Multi-tool support** — Extensible tool set (includes a `get_current_time` demo tool alongside the MCS tool)

## Tech Stack

| Component | Technology |
|---|---|
| Runtime | Node.js 22+, TypeScript |
| Bot Framework | M365 Agents SDK (`@microsoft/agents-hosting`) |
| Orchestration | LangGraph (`@langchain/langgraph`) |
| LLM | Azure OpenAI (GPT-4o / GPT-4.1) |
| MCS Client | `@microsoft/agents-copilotstudio-client` |
| Auth | Entra ID SSO, Managed Identity |
| Deployment | Azure App Service, M365 Agents Toolkit |
| IaC | Bicep |

## Prerequisites

- Node.js 22 or 24
- Azure CLI
- M365 Agents Toolkit CLI (`atk`)
- An Azure OpenAI deployment (GPT-4o or GPT-4.1)
- A published Copilot Studio agent with authentication enabled
- An M365 tenant with Teams or Copilot access
- An Azure subscription

## Quick Start

```bash
# Clone and navigate
cd samples/m365-langgraph-mcs-tool

# Install dependencies
npm install

# Copy and fill in environment variables
cp env/env.TEMPLATE env/.env.local

# Local development (VS Code)
# Press F5 — uses M365 Agents Toolkit for tunneling + sideloading
```

### Environment Variables

| Variable | Description |
|---|---|
| `MCS_ENVIRONMENT_ID` | Copilot Studio environment ID |
| `MCS_SCHEMA_NAME` | Copilot Studio agent schema name |
| `MCS_CONNECTION_NAME` | OAuth connection name in Azure Bot Service |
| `AZURE_OPENAI_ENDPOINT` | Azure OpenAI endpoint URL |
| `AZURE_OPENAI_DEPLOYMENT` | Model deployment name |
| `AZURE_OPENAI_API_KEY` | Azure OpenAI API key (local dev only) |

### Azure Deployment

```bash
atk provision --env dev
atk deploy --env dev
```

See the sample's [AZURE_DEPLOYMENT.md](https://github.com/microsoft/copilot-enterprise-agents-procode/tree/main/samples/m365-langgraph-mcs-tool/AZURE_DEPLOYMENT.md) and [LOCAL_DEPLOYMENT.md](https://github.com/microsoft/copilot-enterprise-agents-procode/tree/main/samples/m365-langgraph-mcs-tool/LOCAL_DEPLOYMENT.md) for full guides.

## Project Structure

```
m365-langgraph-mcs-tool/
├── src/
│   ├── index.ts                # Express server entry point
│   ├── agent.ts                # M365 Agents SDK app + LangGraph streaming
│   ├── config.ts               # Environment config
│   ├── logger.ts               # Logging
│   └── mcs/
│       ├── orchestrator.ts     # LangGraph ReAct agent (Azure OpenAI + tools)
│       ├── mcsTool.ts          # Copilot Studio tool for LangGraph
│       ├── mcsClientFactory.ts # MCS client creation with token
│       ├── mcsTokenProvider.ts # SSO token provider
│       └── mcsActivityProcessor.ts  # Stream MCS activities to user
├── infra/                      # Bicep IaC templates
├── appPackage/                 # Teams app manifest
├── env/                        # Environment config files
├── scripts/                    # Utility scripts
├── package.json
└── tsconfig.json
```

## Source Code

[Browse on GitHub](https://github.com/microsoft/copilot-enterprise-agents-procode/tree/main/samples/m365-langgraph-mcs-tool)
