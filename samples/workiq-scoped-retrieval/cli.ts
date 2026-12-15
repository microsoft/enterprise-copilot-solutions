import { parseArgs } from "node:util";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { loadScope, positiveInteger, type Scope } from "./src/config.js";
import { checkModelSettings, createModel, runAgent, startConversation, systemPrompt } from "./src/agent.js";
import { Console } from "./src/ui.js";
import { authSettings, connectWorkIQ } from "./src/workiq.js";

const questionMs = 600_000;

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: "string" }, scope: { type: "string" }, query: { type: "string" },
      "max-documents": { type: "string" }, "max-passages": { type: "string" },
      output: { type: "string" }, debug: { type: "boolean" }, help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log("npm start -- --config scopes.local.json --scope project-docs [--query \"Launch risks?\"] " +
      "[--max-documents 5] [--max-passages 8] [--debug] [--output output/run.local.json]\n" +
      "Without --query, starts an interactive conversation (/new to start over, /exit to quit).");
    return;
  }
  if (!values.config || !values.scope) throw new Error("Required: --config <path> --scope <name>");
  if (values.query !== undefined && (!values.query.trim() || values.query.length > 4_000)) {
    throw new Error("--query must contain 1-4000 characters");
  }
  // Check all local settings before signing in or touching the network.
  const scope = await loadScope(values.config, values.scope);
  const budgets = { documents: positiveInteger(values["max-documents"]), passages: positiveInteger(values["max-passages"], 8) };
  const settings = authSettings(process.env);
  checkModelSettings(process.env);
  const skill = await readFile(new URL("../skills/workiq-sharepoint-retrieval/SKILL.md", import.meta.url), "utf8");
  const system = systemPrompt(skill, scope, budgets);

  const ui = new Console(scope, values.debug);
  const workiq = await connectWorkIQ(settings, AbortSignal.timeout(questionMs));
  const model = createModel(process.env, workiq.tools);
  let history = startConversation(system);
  // One question: abortable with Ctrl+C and bounded by a deadline. Earlier turns stay in the conversation.
  const ask = async (query: string) => {
    const controller = new AbortController();
    const interrupt = () => controller.abort();
    process.once("SIGINT", interrupt);
    try {
      ui.start();
      const result = await runAgent(model, workiq.tools, history, query,
        AbortSignal.any([controller.signal, AbortSignal.timeout(questionMs)]), ui.event);
      ui.stop();
      history = result.messages;
      console.log(`\n${result.answer}\n`);
      return result;
    } finally {
      ui.stop();
      process.removeListener("SIGINT", interrupt);
    }
  };

  try {
    if (values.query) {
      const result = await ask(values.query);
      if (result.stopped) process.exitCode = 2;
    } else {
      await chat(ask, () => { history = startConversation(system); }, scope);
    }
    if (values.output) {
      const path = resolve(values.output);
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(path, JSON.stringify(history, null, 2), { flag: "wx", mode: 0o600 });
      console.error("Transcript written; it contains document content, so protect and delete it appropriately.");
    }
  } finally {
    await workiq.close();
  }
}

async function chat(ask: (query: string) => Promise<unknown>, reset: () => void, scope: Scope) {
  console.log(`Work IQ agent - scope "${scope.name}" (${scope.urls.length} location(s)). Ask a question; /new starts over, /exit quits.`);
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    for (;;) {
      let line: string;
      try {
        line = (await terminal.question("\n> ")).trim();
      } catch {
        break; // Ctrl+C or Ctrl+D at the prompt
      }
      if (!line) continue;
      if (line === "/exit" || line === "/quit") break;
      if (line === "/new") {
        reset();
        console.log("Started a new conversation.");
        continue;
      }
      if (line.length > 4_000) {
        console.log("Questions are limited to 4000 characters.");
        continue;
      }
      try {
        await ask(line);
      } catch (error) {
        // Keep the session: the failed question is not added to the conversation.
        console.log(`\n${error instanceof Error && error.name === "AbortError" ? "Cancelled." : `Failed: ${message(error)}`}`);
      }
    }
  } finally {
    terminal.close();
  }
}

const message = (error: unknown) => error instanceof Error ? error.message.slice(0, 300) : "unknown error";

main().catch((error: unknown) => {
  console.error(message(error));
  process.exitCode = 1;
});
