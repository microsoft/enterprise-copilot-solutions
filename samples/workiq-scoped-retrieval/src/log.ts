import { appendFileSync, mkdirSync, openSync, closeSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** Default log path: one new file per run, matched by the sample's .gitignore. */
export const defaultLogPath = (now = new Date()) =>
  `logs/${now.toISOString().replace(/[:.]/gu, "-")}.local.jsonl`;

/**
 * Appends one JSON object per line, with complete tool inputs and outputs, so a run can be reviewed without
 * rerunning it in debug mode. The file holds document content: it is created new and readable only by its owner.
 */
export class RunLog {
  readonly path: string;

  constructor(path: string) {
    this.path = resolve(path);
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    closeSync(openSync(this.path, "wx", 0o600));
  }

  write(entry: Record<string, unknown>) {
    appendFileSync(this.path, `${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`);
  }
}
