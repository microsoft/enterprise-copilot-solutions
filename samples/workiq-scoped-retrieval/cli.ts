import { parseArgs } from "node:util";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { loadScope, positiveInteger, retrieveInScope } from "./src/config.js";
import { checkModelSettings, createModel, runAgent, systemPrompt } from "./src/agent.js";
import { authSettings, connectWorkIQ } from "./src/workiq.js";

const runMs = 600_000;

async function main() {
  const { values } = parseArgs({
    options: {
      config: { type: "string" }, scope: { type: "string" }, query: { type: "string" },
      "max-documents": { type: "string" }, "max-passages": { type: "string" },
      output: { type: "string" }, help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log("npm start -- --config scopes.local.json --scope project-docs --query \"Launch risks?\" " +
      "[--max-documents 5] [--max-passages 8] [--output output/run.local.json]");
    return;
  }
  if (!values.config || !values.scope || !values.query?.trim() || values.query.length > 4_000) {
    throw new Error("Required: --config <path> --scope <name> --query <1-4000 characters>");
  }
  // Check all local settings before signing in or touching the network.
  const scope = await loadScope(values.config, values.scope);
  const budgets = { documents: positiveInteger(values["max-documents"]), passages: positiveInteger(values["max-passages"], 8) };
  const settings = authSettings(process.env);
  checkModelSettings(process.env);
  const skill = await readFile(new URL("../skills/workiq-sharepoint-retrieval/SKILL.md", import.meta.url), "utf8");

  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(runMs)]);
  const workiq = await connectWorkIQ(settings, signal);
  try {
    const model = createModel(process.env, workiq.tools);
    const result = await runAgent(model, workiq.tools, systemPrompt(skill, scope, budgets), values.query, signal);
    console.log(result.answer);
    console.log(`\nTool calls (${result.toolCalls.length}, ${result.turns} turns):`);
    for (const call of result.toolCalls) {
      const note = call.name === "retrieve" && !retrieveInScope(call.args, scope) ? "  <- not limited to the configured scope" : "";
      console.log(`- ${call.name} ${JSON.stringify(call.args).slice(0, 300)}${note}`);
    }
    if (values.output) {
      const path = resolve(values.output);
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await writeFile(path, JSON.stringify(result.messages, null, 2), { flag: "wx", mode: 0o600 });
      console.error("Transcript written; it contains document content, so protect and delete it appropriately.");
    }
    if (result.stopped) process.exitCode = 2;
  } finally {
    await workiq.close();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Run failed");
  process.exitCode = 1;
});
