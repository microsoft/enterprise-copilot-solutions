"""ADK orchestrator agent that delegates to Copilot Studio."""

from google.adk.agents import Agent
from .cs_tool import copilot_studio_tool

root_agent = Agent(
    model="gemini-2.5-flash",
    name="copilot_orchestrator",
    description="Orchestrator that routes enterprise questions to Copilot Studio.",
    instruction="""You are a helpful assistant. You have access to the ask_copilot_studio tool which can answer questions about Copilot Studio documentation and how to build agents in Copilot Studio. Use it when the user asks about Copilot Studio. For other topics, answer directly.""",
    tools=[copilot_studio_tool],
)
