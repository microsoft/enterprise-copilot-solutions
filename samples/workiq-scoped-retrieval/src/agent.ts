import { AIMessage, HumanMessage, SystemMessage, type BaseMessage } from "@langchain/core/messages";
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

/** The skill teaches the workflow; the run context gives this run's scope and budgets as guidance. */
export function systemPrompt(skill: string, scope: Scope, budgets: { documents: number; passages: number }): string {
  return `${skill.trim()}

## This run

- Scope profile: ${scope.name}
- Search only these SharePoint locations. Pass exactly these in retrieve's OneDriveAndSharePoint items_by_url (or a subset):
${scope.urls.map((url) => `  - ${url}`).join("\n")}
- Read at most ${budgets.documents} distinct documents in total, including failed attempts.
- Use at most the ${budgets.passages} most relevant passages from each semantic_search.
- You have ${maxTurns} turns. Answer before you run out.`;
}

const State = Annotation.Root({
  ...MessagesAnnotation.spec,
  turns: Annotation<number>({ reducer: (_, next) => next, default: () => 0 }),
});

export async function runAgent(model: ToolModel, tools: StructuredToolInterface[], system: string, query: string,
  signal: AbortSignal) {
  const graph = new StateGraph(State)
    .addNode("model", async (state) => ({
      messages: [await model.invoke(state.messages, { signal })], turns: state.turns + 1,
    }))
    .addNode("tools", new ToolNode(tools))
    .addEdge(START, "model")
    .addConditionalEdges("model", (state) => {
      const last = state.messages.at(-1);
      return last instanceof AIMessage && last.tool_calls?.length && state.turns < maxTurns ? "tools" : END;
    }, ["tools", END])
    .addEdge("tools", "model")
    .compile();
  const result = await graph.invoke({ messages: [new SystemMessage(system), new HumanMessage(query)] },
    { signal, recursionLimit: maxTurns * 2 + 2 });
  const last = result.messages.at(-1) as AIMessage;
  const stopped = !!last.tool_calls?.length;
  return {
    answer: stopped ? "Stopped: the turn limit was reached before a final answer." : String(last.content),
    toolCalls: result.messages.flatMap((m) => m instanceof AIMessage ? m.tool_calls ?? [] : [])
      .map(({ name, args }) => ({ name, args })),
    turns: result.turns, stopped, messages: result.messages,
  };
}
