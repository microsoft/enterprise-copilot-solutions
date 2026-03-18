---
layout: sample
title: Google ADK + Copilot Studio Delegated Auth
category: For Your Employees
category_url: /for-your-employees/
summary: An ADK orchestrator agent that calls a Copilot Studio agent with delegated user authentication via Entra ID OAuth2 and the M365 Agents SDK.
tech: Python
order: 2
---

# Google ADK + Copilot Studio Delegated Auth

A **Google ADK** orchestrator agent that calls a **Copilot Studio** agent using delegated user authentication via Entra ID OAuth2 and the **M365 Agents SDK** for Python.

<div class="badges">
  <span class="badge">Python</span>
  <span class="badge">Google ADK</span>
  <span class="badge">Gemini 2.5 Flash</span>
  <span class="badge">Copilot Studio</span>
  <span class="badge">M365 Agents SDK</span>
  <span class="badge">Entra ID OAuth2</span>
</div>

## Architecture

<div class="mermaid">
sequenceDiagram
    participant U as User (ADK Web UI)
    participant A as ADK Orchestrator<br/>(Gemini 2.5 Flash)
    participant E as Entra ID
    participant C as Copilot Studio Agent

    U->>A: User question
    A->>A: Decide to call tool
    A->>E: OAuth2 auth code flow
    E-->>U: Sign-in prompt
    U->>E: Credentials
    E-->>A: Access token<br/>(CopilotStudio.Copilots.Invoke)
    A->>C: ask_copilot_studio(question)<br/>with delegated token
    C-->>A: Response activities
    A-->>U: Agent response
</div>

## Key Features

- **ADK + Copilot Studio integration** — Demonstrates calling a Copilot Studio agent from Google's Agent Development Kit using the M365 Agents SDK for Python
- **Delegated user authentication** — Uses ADK's `AuthenticatedFunctionTool` with Entra ID OAuth2 authorization code flow — the Copilot Studio agent runs with the signed-in user's permissions
- **Conversation continuity** — Conversation ID is persisted in ADK's `ToolContext.state`, so follow-up questions maintain context
- **Multi-framework pattern** — Shows how non-Microsoft orchestrators (ADK/Gemini) can integrate with Copilot Studio as a backend

## Tech Stack

| Component | Technology |
|---|---|
| Runtime | Python 3.12+ |
| Orchestration | Google ADK (`google-adk`) |
| LLM | Gemini 2.5 Flash |
| MCS Client | M365 Agents SDK (`microsoft-agents-copilotstudio-client`) |
| Auth | Entra ID OAuth2 (authorization code flow) |
| UI | ADK built-in web UI |

## Prerequisites

- Python 3.12+
- A Google Gemini API key ([AI Studio](https://aistudio.google.com))
- An Entra ID app registration (Web platform) with:
  - `CopilotStudio.Copilots.Invoke` delegated permission
  - A client secret
  - Redirect URI: `http://localhost:8000/dev-ui`
- A published Copilot Studio agent with "Authenticate with Microsoft" enabled

## Quick Start

```bash
# Clone and navigate
cd samples/adk-mcs-delegated-auth

# Install dependencies
pip install -r requirements.txt

# Create environment file
cp copilot_orchestrator/.env.example copilot_orchestrator/.env
# Edit with your API keys

# Run the ADK web UI
adk web
```

Open [http://localhost:8000/dev-ui](http://localhost:8000/dev-ui), select `copilot_orchestrator`, and start chatting. On first tool use, you'll be prompted to sign in with your Microsoft account.

### Environment Variables

| Variable | Description |
|---|---|
| `GOOGLE_API_KEY` | Gemini API key |
| `CS_APP_CLIENT_SECRET` | Entra ID app client secret |

Configuration for the Copilot Studio agent (environment ID, schema name, tenant ID, app client ID) is set in `copilot_orchestrator/config.py`.

## Project Structure

```
adk-mcs-delegated-auth/
├── requirements.txt
├── copilot_orchestrator/
│   ├── __init__.py
│   ├── agent.py         # ADK root_agent definition (Gemini 2.5 Flash)
│   ├── config.py        # Copilot Studio + Entra ID settings
│   └── cs_tool.py       # AuthenticatedFunctionTool wrapping CopilotStudioClient
```

## How It Works

1. User sends a message via the ADK web UI
2. The ADK orchestrator (Gemini 2.5 Flash) decides to call the `ask_copilot_studio` tool
3. ADK's `AuthenticatedFunctionTool` triggers OAuth2 authorization code flow against Entra ID
4. User signs in — ADK exchanges the auth code for an access token with `CopilotStudio.Copilots.Invoke` scope
5. The tool creates a `CopilotClient` with the delegated token and forwards the question
6. Copilot Studio responds with activities (typing, message, end of conversation)
7. The orchestrator returns the final response to the user

## Source Code

[Browse on GitHub](https://github.com/microsoft/copilot-enterprise-agents-procode/tree/main/samples/adk-mcs-delegated-auth)
