import type { AgentEvent } from "./agent.js";
import { retrieveInScope, type Scope } from "./config.js";

const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
const words = ["Thinking", "Pondering", "Confabulating", "Cogitating", "Rummaging", "Skimming", "Cross-referencing",
  "Mulling it over", "Connecting dots", "Consulting the archives", "Synthesizing"];
const debugChars = 4_000;

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code: number) => (text: string) => tty ? `\u001b[${code}m${text}\u001b[0m` : text;
const dim = paint(2);
const cyan = paint(36);
const yellow = paint(33);

/** Terminal presentation for one question: a spinner while waiting, labelled tool calls and optional debug detail. */
export class Console {
  private timer?: NodeJS.Timeout;
  private names = new Map<string, string>();

  constructor(private readonly scope: Scope | undefined, private readonly debug = false) {}

  readonly event = (event: AgentEvent) => {
    this.stop();
    if (event.type === "tool_call") {
      if (event.id) this.names.set(event.id, event.name);
      console.log(`${cyan("⚙ tool call")} ${event.name}${summary(event, this.scope)}`);
      if (this.debug) console.log(dim(indent(`input: ${JSON.stringify(event.args, null, 2)}`)));
    } else if (event.type === "tool_result" && this.debug) {
      const readable = JSON.stringify(decode(event.content), null, 2) ?? event.content;
      const content = readable.length > debugChars ?
        `${readable.slice(0, debugChars)}… (${readable.length - debugChars} more characters)` : readable;
      console.log(dim(indent(`output (${event.name ?? this.names.get(event.id) ?? "tool"}): ${content}`)));
    }
    this.start();
  };

  start() {
    if (!process.stdout.isTTY || this.timer) return;
    let frame = 0;
    // One phrase per spinner; a new one is picked the next time work starts.
    const word = words[Math.floor(Math.random() * words.length)]!;
    this.timer = setInterval(() => {
      frame++;
      process.stdout.write(`\r\u001b[2K${cyan(frames[frame % frames.length]!)} ${dim(`${word}…`)}`);
    }, 100);
  }

  stop() {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = undefined;
    process.stdout.write("\r\u001b[2K");
  }
}

function summary(event: Extract<AgentEvent, { type: "tool_call" }>, scope: Scope | undefined): string {
  const { name, args } = event;
  if (name === "retrieve") {
    const outside = !scope || retrieveInScope(args, scope) ? "" : ` ${yellow("(not limited to the configured scope)")}`;
    return dim(`  query=${JSON.stringify(String(args.query ?? "")).slice(0, 120)}`) + outside;
  }
  if (name === "call_function") return dim(`  ${String(args.functionUrl)}`);
  return "";
}

// Work IQ nests JSON inside JSON strings (for example call_function's data[0].text); unwrap it for display.
function decode(value: unknown): unknown {
  if (typeof value === "string" && /^\s*[[{]/u.test(value)) {
    try { return decode(JSON.parse(value)); } catch { return value; }
  }
  if (Array.isArray(value)) return value.map(decode);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, decode(v)]));
  return value;
}

const indent = (text: string) => text.split("\n").map((line) => `    ${line}`).join("\n");
