"""AuthenticatedFunctionTool that calls Copilot Studio with ADK-managed OAuth."""

import logging

from fastapi.openapi.models import OAuth2, OAuthFlows, OAuthFlowAuthorizationCode
from google.adk.auth.auth_credential import AuthCredential, AuthCredentialTypes, OAuth2Auth
from google.adk.auth.auth_tool import AuthConfig
from google.adk.tools.authenticated_function_tool import AuthenticatedFunctionTool
from google.adk.tools import ToolContext
from microsoft_agents.copilotstudio.client import CopilotClient, ConnectionSettings
from microsoft_agents.activity import ActivityTypes

from .config import (
    CS_ENVIRONMENT_ID,
    CS_AGENT_IDENTIFIER,
    CS_APP_CLIENT_ID,
    CS_APP_CLIENT_SECRET,
    ENTRA_AUTH_URL,
    ENTRA_TOKEN_URL,
)

logger = logging.getLogger(__name__)

# --- OAuth2 config for Entra ID / Power Platform ---

auth_scheme = OAuth2(
    flows=OAuthFlows(
        authorizationCode=OAuthFlowAuthorizationCode(
            authorizationUrl=ENTRA_AUTH_URL,
            tokenUrl=ENTRA_TOKEN_URL,
            scopes={
                "https://api.powerplatform.com/CopilotStudio.Copilots.Invoke": "Invoke Copilot Studio agents",
                "offline_access": "Refresh token support",
            },
        )
    )
)

auth_credential = AuthCredential(
    auth_type=AuthCredentialTypes.OAUTH2,
    oauth2=OAuth2Auth(
        client_id=CS_APP_CLIENT_ID,
        client_secret=CS_APP_CLIENT_SECRET,
    ),
)

cs_auth_config = AuthConfig(
    auth_scheme=auth_scheme,
    raw_auth_credential=auth_credential,
)

# --- The tool function ---


async def ask_copilot_studio(
    question: str,
    tool_context: ToolContext,
    credential: AuthCredential = None,
) -> dict:
    """Ask the Copilot Studio enterprise agent a question on behalf of the signed-in user.

    Use this tool when the user asks about company policies, HR, internal processes,
    or anything that the enterprise knowledge base can answer.

    Args:
        question: The question to ask the Copilot Studio agent.

    Returns:
        dict: The agent's response.
    """
    access_token = credential.oauth2.access_token
    if not access_token:
        return {"error": "No access token in credential. OAuth exchange may have failed."}

    logger.error(f"[CS] access_token length: {len(access_token)}, first 20: {access_token[:20]}")

    settings = ConnectionSettings(
        environment_id=CS_ENVIRONMENT_ID,
        agent_identifier=CS_AGENT_IDENTIFIER,
        cloud=None,
        copilot_agent_type=None,
        custom_power_platform_cloud=None,
    )
    client = CopilotClient(settings, access_token)

    # Reuse conversation if we have one
    conv_id = tool_context.state.get("cs_conversation_id")

    if not conv_id:
        logger.error("[CS] Starting new conversation...")
        try:
            async for activity in client.start_conversation(True):
                logger.error(f"[CS] start_conversation activity: type={activity.type}, text={activity.text}")
                if hasattr(activity, "conversation") and activity.conversation:
                    conv_id = activity.conversation.id
                    tool_context.state["cs_conversation_id"] = conv_id
                    logger.error(f"[CS] Got conversation_id: {conv_id}")
        except Exception as e:
            logger.error(f"[CS] Error in start_conversation: {e}", exc_info=True)
            return {"error": f"Failed to start conversation: {str(e)}"}

    if not conv_id:
        return {"error": "Failed to get conversation ID from Copilot Studio"}

    # Send question and collect response
    logger.error(f"[CS] Asking question: {question}")
    final_text = ""
    try:
        async for activity in client.ask_question(question, conv_id):
            logger.error(f"[CS] activity: type={activity.type}, text={activity.text!r}")
            if activity.type == ActivityTypes.message:
                if activity.text:
                    final_text = activity.text
                if activity.suggested_actions:
                    for action in activity.suggested_actions.actions:
                        logger.error(f"[CS] suggested action: {action.title}")
            elif activity.type == ActivityTypes.end_of_conversation:
                logger.error("[CS] End of conversation")
                break
    except Exception as e:
        logger.error(f"[CS] Error in ask_question: {e}", exc_info=True)
        return {"error": f"Failed to ask question: {str(e)}"}

    logger.error(f"[CS] Final response: {final_text!r}")
    return {"response": final_text} if final_text else {"response": "No response from agent."}


# --- Wrap as AuthenticatedFunctionTool ---

copilot_studio_tool = AuthenticatedFunctionTool(
    func=ask_copilot_studio,
    auth_config=cs_auth_config,
    response_for_auth_required="Please sign in with your Microsoft account to access the enterprise agent.",
)
