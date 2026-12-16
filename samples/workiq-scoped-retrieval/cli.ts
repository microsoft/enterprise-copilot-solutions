import { parseArgs } from "node:util";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { loadScope, positiveInteger, type Scope } from "./src/config.js";
import { checkModelSettings, createModel, runAgent, startConversation, systemPrompt } from "./src/agent.js";
import { defaultLogPath, RunLog } from "./src/log.js";
import { Console } from "./src/ui.js";
import { authSettings, connectWorkIQ } from "./src/workiq.js";

const questionMs = 600_000;

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: "string" }, scope: { type: "string" }, unscoped: { type: "boolean" }, query: { type: "string" },
      "max-documents": { type: "string" }, "max-passages": { type: "string" },
      output: { type: "string" }, log: { type: "string" }, debug: { type: "boolean" }, help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log("npm start -- (--config scopes.local.json --scope project-docs | --unscoped) [--query \"Launch risks?\"] " +
      "[--max-documents 5] [--max-passages 8] [--debug] [--log logs/run.local.jsonl] [--output output/run.local.json]\n" +
      "Without --query, starts an interactive conversation (/new to start over, /exit to quit).");
    return;
  }
  if (values.unscoped ? values.config !== undefined || values.scope !== undefined : !values.config || !values.scope) {
    throw new Error("Required: --config <path> --scope <name>, or --unscoped (not both)");
  }
  if (values.query !== undefined && (!values.query.trim() || values.query.length > 4_000)) {
    throw new Error("--query must contain 1-4000 characters");
  }
  // Check all local settings before signing in or touching the network.
  const scope = values.unscoped ? undefined : await loadScope(values.config!, values.scope!);
  const budgets = { documents: positiveInteger(values["max-documents"]), passages: positiveInteger(values["max-passages"], 8) };
  const settings = authSettings(process.env);
  checkModelSettings(process.env);
  const skill = await readFile(new URL("../skills/workiq-sharepoint-retrieval/SKILL.md", import.meta.url), "utf8");
  const system = systemPrompt(skill, scope, budgets);

  const log = new RunLog(values.log ?? defaultLogPath());
  log.write({ type: "run", scope: scope ?? "unscoped", budgets, model: process.env.MODEL_NAME });
  console.error(`Logging this run to ${log.path} (it contains document content).`);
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
      log.write({ type: "question", query });
      ui.start();
      const result = await runAgent(model, workiq.tools, history, query,
        AbortSignal.any([controller.signal, AbortSignal.timeout(questionMs)]), (event) => {
          if (event.type !== "thinking") log.write(event);
          ui.event(event);
        });
      ui.stop();
      log.write({ type: "answer", answer: result.answer, toolCalls: result.toolCalls, turns: result.turns, stopped: result.stopped });
      history = result.messages;
      console.log(`\n${result.answer}\n`);
      return result;
    } catch (error) {
      log.write({ type: "error", message: message(error) });
      throw error;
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
      await chat(ask, () => { history = startConversation(system); log.write({ type: "new_conversation" }); }, scope);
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

async function chat(ask: (query: string) => Promise<unknown>, reset: () => void, scope: Scope | undefined) {
  const where = scope ? `scope "${scope.name}" (${scope.urls.length} location(s))` : "unscoped (all SharePoint and OneDrive content you can access)";
  console.log(`Work IQ agent - ${where}. Ask a question; /new starts over, /exit quits.`);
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
