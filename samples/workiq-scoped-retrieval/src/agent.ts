import { AIMessage, HumanMessage, SystemMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import type { StructuredToolInterface } from "@langchain/core/tools";
import { Annotation, END, MessagesAnnotation, START, StateGraph } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { ChatOpenAI } from "@langchain/openai";
import type { Scope } from "./config.js";

export const maxTurns = 12;

export interface ToolModel {
  invoke(messages: BaseMessage[], options: { signal: AbortSignal }): Promise<AIMessage>;
}

export function createModel(env: NodeJS.ProcessEnv, tools: StructuredToolInterface[]): ToolModel {
  if (!env.MODEL_BASE_URL || !env.MODEL_NAME || !env.MODEL_API_KEY) {
    throw new Error("Set MODEL_BASE_URL, MODEL_NAME and MODEL_API_KEY for your tool-calling model");
  }
  return new ChatOpenAI({
    apiKey: env.MODEL_API_KEY, model: env.MODEL_NAME,
    configuration: { baseURL: env.MODEL_BASE_URL.replace(/\/$/u, "") }, maxRetries: 1,
  }).bindTools(tools);
}

export function checkModelSettings(env: NodeJS.ProcessEnv): void {
  if (!env.MODEL_BASE_URL || !env.MODEL_NAME || !env.MODEL_API_KEY) {
    throw new Error("Set MODEL_BASE_URL, MODEL_NAME and MODEL_API_KEY for your tool-calling model");
  }
}

/**
 * The skill teaches the workflow; the run context gives this run's scope and budgets as guidance.
 * Without a scope, the agent searches all SharePoint and OneDrive content the signed-in user can access.
 */
export function systemPrompt(skill: string, scope: Scope | undefined, budgets: { documents: number; passages: number }): string {
  const location = scope ? `- Scope profile: ${scope.name}
- Search only these SharePoint locations. Pass exactly these in retrieve's OneDriveAndSharePoint items_by_url (or a subset):
${scope.urls.map((url) => `  - ${url}`).join("\n")}` :
    `- Unscoped: search all SharePoint and OneDrive content the user can access. Pass the OneDriveAndSharePoint capability without items_by_url.`;
  return `${skill.trim()}

## This run

${location}
- Read at most ${budgets.documents} distinct documents in total, including failed attempts.
- Use at most the ${budgets.passages} most relevant passages from each semantic_search.
- You have ${maxTurns} turns. Answer before you run out.`;
}

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  turns: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
});

/** Runs one user question through the model/tools loop, continuing from earlier messages in the conversation. */
export type AgentEvent =
  | { type: "thinking" }
  | { type: "tool_call"; id?: string; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; id: string; name?: string; content: string };

export async function runAgent(model: ToolModel, tools: StructuredToolInterface[], history: BaseMessage[], query: string,
  signal: AbortSignal, onEvent?: (event: AgentEvent) => void) {
  const graph = new StateGraph(State)
    .addNode("model", async (state) => {
      // Report the tool results that came back since the model last ran.
      for (const message of state.messages.slice(state.messages.findLastIndex((m) => m instanceof AIMessage) + 1)) {
        if (message instanceof ToolMessage) {
          onEvent?.({ type: "tool_result", id: message.tool_call_id, name: message.name, content: String(message.content) });
        }
      }
      onEvent?.({ type: "thinking" });
      const message = await model.invoke(state.messages, { signal });
      for (const { id, name, args } of message.tool_calls ?? []) onEvent?.({ type: "tool_call", id, name, args });
      return { messages: [message], turns: state.turns + 1 };
    })
    .addNode("tools", new ToolNode(tools))
    .addEdge(START, "model")
    .addConditionalEdges("model", (state) => {
      const last = state.messages.at(-1);
      return last instanceof AIMessage && last.tool_calls?.length && state.turns < maxTurns ? "tools" : END;
    }, ["tools", END])
    .addEdge("tools", "model")
    .compile();
  const result = await graph.invoke({ messages: [...history, new HumanMessage(query)] },
    { signal, recursionLimit: maxTurns * 2 + 2 });
  const added = result.messages.slice(history.length);
  const last = result.messages.at(-1) as AIMessage;
  const stopped = !!last.tool_calls?.length;
  return {
    answer: stopped ? "Stopped: the turn limit was reached before a final answer." : String(last.content),
    toolCalls: added.flatMap((m) => m instanceof AIMessage ? m.tool_calls ?? [] : []).map(({ name, args }) => ({ name, args })),
    turns: result.turns, stopped, messages: result.messages,
  };
}

export const startConversation = (system: string): BaseMessage[] => [new SystemMessage(system)];
