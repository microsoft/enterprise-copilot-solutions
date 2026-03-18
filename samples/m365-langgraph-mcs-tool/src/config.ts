export interface Config {
  // Azure AI Foundry configuration (kept for reference, no longer used by default)
  azureAIFoundryProjectEndpoint?: string;
  agentId?: string;

  // MCS (Copilot Studio) configuration
  mcsConnectionName: string;
  mcsEnvironmentId: string;
  mcsSchemaName: string;

  // Azure OpenAI configuration (for LangGraph orchestrator)
  azureOpenAiEndpoint?: string;
  azureOpenAiDeployment: string;
  azureOpenAiApiKey?: string;
  azureOpenAiApiVersion: string;

  // Bot auth connection name
  ssoConnectionName: string;
}

const config: Config = {
  // Foundry (legacy)
  azureAIFoundryProjectEndpoint: process.env.AZURE_AI_FOUNDRY_PROJECT_ENDPOINT,
  agentId: process.env.AGENT_ID,

  // MCS
  mcsConnectionName: process.env.MCS_CONNECTION_NAME || "mcs",
  mcsEnvironmentId: process.env.MCS_ENVIRONMENT_ID || "",
  mcsSchemaName: process.env.MCS_SCHEMA_NAME || "",

  // Azure OpenAI
  azureOpenAiEndpoint: process.env.AZURE_OPENAI_ENDPOINT,
  azureOpenAiDeployment: process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4o",
  azureOpenAiApiKey: process.env.AZURE_OPENAI_API_KEY,
  azureOpenAiApiVersion: process.env.AZURE_OPENAI_API_VERSION || "2024-12-01-preview",

  // OAuth connection name for SSO
  ssoConnectionName: process.env.AIFOUNDRYCONNECTIONNAME || "SsoConnection",
};

export default config;
