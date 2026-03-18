# ADK + Copilot Studio Orchestrator

A Google ADK orchestrator agent that calls Microsoft Copilot Studio using the M365 Agents SDK, with delegated user authentication via Entra ID.

## Architecture

```
┌─────────────────────────────┐
│  ADK Web UI / Custom Client │
│  (handles OAuth redirect)   │
└──────────────┬──────────────┘
               │
               ▼
┌─────────────────────────────┐
│  ADK Orchestrator Agent     │
│  (Gemini 2.5 Flash)         │
│                             │
│  AuthenticatedFunctionTool  │
│  ├─ OAuth2 → Entra ID      │
│  └─ CopilotStudioClient    │
└──────────────┬──────────────┘
               │ delegated user token
               ▼
┌─────────────────────────────┐
│  Copilot Studio Agent       │
│  (M365 Agents SDK client)   │
└─────────────────────────────┘
```

## How it works

1. User sends a message via the ADK web UI
2. ADK's `AuthenticatedFunctionTool` triggers an OAuth2 authorization code flow against Entra ID
3. User signs in — ADK exchanges the auth code for an access token (`CopilotStudio.Copilots.Invoke` scope)
4. The tool creates a `CopilotStudioClient` with the delegated token and forwards the question
5. Copilot Studio streams back activities (typing indicators, search results, final response)
6. The orchestrator returns the response to the user

## Setup

### Prerequisites

- Python 3.12+
- A Google Gemini API key ([AI Studio](https://aistudio.google.com))
- An Entra ID app registration (Web platform) with:
  - `CopilotStudio.Copilots.Invoke` delegated permission
  - A client secret
  - Redirect URI: `http://localhost:8000/dev-ui`
- A published Copilot Studio agent with "Authenticate with Microsoft" enabled

### Install

```bash
pip install -r requirements.txt
```

### Configure

Create `copilot_orchestrator/.env`:

```
GOOGLE_GENAI_USE_VERTEXAI=FALSE
GOOGLE_API_KEY=your-gemini-api-key
CS_APP_CLIENT_SECRET=your-entra-client-secret
```

Update `copilot_orchestrator/config.py` with your Copilot Studio agent's environment ID, schema name, tenant ID, and app client ID.

### Run

```bash
adk web
# or
python3 -c "from google.adk.cli import main; main(['web'])"
```

Open http://localhost:8000/dev-ui, select `copilot_orchestrator`, and start chatting.

## Project structure

```
├── requirements.txt
├── copilot_orchestrator/
│   ├── __init__.py
│   ├── .env              # API keys (gitignored)
│   ├── agent.py           # ADK root_agent definition
│   ├── config.py          # Copilot Studio + Entra ID settings
│   └── cs_tool.py         # AuthenticatedFunctionTool wrapping CopilotStudioClient
```

## Notes

- ADK's `AuthenticatedFunctionTool` is marked **experimental**
- `adk web` has a [known issue](https://github.com/google/adk-python/issues/779) with non-Google OAuth state matching, but token exchange still succeeds
- Local models (llama3.2, qwen2.5:7b) struggled with tool calling and the auth handshake — Gemini 2.5 Flash works reliably
- For production, consider having the frontend handle auth (MSAL) and passing the token to ADK's REST API, rather than relying on ADK's built-in OAuth flow
