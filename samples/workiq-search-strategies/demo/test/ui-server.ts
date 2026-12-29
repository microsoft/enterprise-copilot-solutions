// Test-only: serves the real app wired to doubles for browser checks, plus an inspection port with recorded calls.
import { createServer } from "node:http";
import { harness } from "./harness.ts";

// WQ_UI_SCENARIO=flatDocx serves the live DOCX shape (2 Work IQ blocks) for visual checks of block/section labels.
const h = await harness({ scenario: { deepCase: true, flatDocx: process.env.WQ_UI_SCENARIO === "flatDocx" } });
const inspect = createServer((_req, res) => {
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ workiq: h.workiq.calls.map(({ name, args }) => ({ name, args })),
    model: h.model.requests.map((r) => r.body) }));
});
await new Promise<void>((resolve) => inspect.listen(0, "127.0.0.1", resolve));
console.log(JSON.stringify({ app: h.origin, inspect: `http://127.0.0.1:${(inspect.address() as { port: number }).port}` }));
process.once("SIGTERM", async () => { inspect.close(); await h.close(); process.exit(0); });
