# Copilot Studio connection settings
# Using Agent 1 from your local-agents.json
CS_ENVIRONMENT_ID = "08300adc-6f65-e2ab-b056-98e1cd5c4408"
CS_AGENT_IDENTIFIER = "cr981_agent1_PJmqLH"
CS_TENANT_ID = "efb073bb-283b-4757-a252-22af963721bc"

# Entra ID app registration
# This app needs:
#   - CopilotStudio.Copilots.Invoke delegated permission
#   - A client secret (for OAuth2 authorization code exchange)
#   - Redirect URI: http://localhost:8000/dev-ui (for adk web)
import os

CS_APP_CLIENT_ID = "22d7a573-f6eb-4e5d-9461-8141e3ac2359"
CS_APP_CLIENT_SECRET = os.environ.get("CS_APP_CLIENT_SECRET", "")

# OAuth2 endpoints
ENTRA_AUTH_URL = f"https://login.microsoftonline.com/{CS_TENANT_ID}/oauth2/v2.0/authorize"
ENTRA_TOKEN_URL = f"https://login.microsoftonline.com/{CS_TENANT_ID}/oauth2/v2.0/token"
