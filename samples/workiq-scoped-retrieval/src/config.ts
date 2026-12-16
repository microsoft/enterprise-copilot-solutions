import { readFile } from "node:fs/promises";
import { z } from "zod";

const profileSchema = z.object({
  profiles: z.record(z.string(), z.object({ urls: z.array(z.string()).min(1) }).strict()),
}).strict();

export type Scope = Readonly<{ name: string; urls: readonly string[] }>;

// Reject ambiguous paths before URL's dot-segment normalization can erase them.
export function canonicalUrl(input: string): string {
  if (input !== input.trim() || /[\\\u0000-\u0020]/u.test(input)) {
    throw new Error("URL contains whitespace, controls or backslashes");
  }
  const rawPath = input.replace(/^https:\/\/[^/]+/iu, "").split(/[?#]/u)[0]!;
  for (const segment of rawPath.split("/")) {
    const decoded = decodeURIComponent(segment);
    if (decoded === "." || decoded === ".." || /[/\\%?#\u0000-\u001f]/u.test(decoded)) {
      throw new Error("Ambiguous URL path");
    }
  }
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password || url.port ||
      url.search || url.hash || !/^[a-z0-9-]+\.sharepoint\.com$/u.test(url.hostname)) {
    throw new Error("Expected a canonical HTTPS SharePoint URL, not a sharing link");
  }
  const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (!["sites", "teams"].includes(parts[0]?.toLowerCase() ?? "") || !parts[1] ||
      parts.some((p) => p.startsWith(":")) || parts.some((p) => p.toLowerCase() === "_layouts")) {
    throw new Error("Expected /sites/<site> or /teams/<site>, optionally followed by a library");
  }
  return `${url.origin}/${parts.map(encodeURIComponent).join("/")}`;
}

export function selectScope(config: unknown, name: string): Scope {
  const parsed = profileSchema.parse(config);
  if (!Object.hasOwn(parsed.profiles, name)) throw new Error("Unknown scope profile");
  const urls = [...new Set(parsed.profiles[name]!.urls.map(canonicalUrl))];
  // Profiles are sites or libraries, not individual files, folders or view URLs.
  for (const url of urls) {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    if (parts.length > 3 || parts.at(-1)!.includes(".")) {
      throw new Error("Scope must identify a site or library, not a file, folder or view");
    }
  }
  return Object.freeze({ name, urls: Object.freeze(urls) });
}

export async function loadScope(path: string, name: string): Promise<Scope> {
  return selectScope(JSON.parse(await readFile(path, "utf8")), name);
}

export function inScope(input: string, scope: Scope): boolean {
  try {
    const candidate = new URL(canonicalUrl(input));
    return scope.urls.some((base) => {
      const allowed = new URL(base);
      const path = candidate.pathname.toLowerCase();
      const root = allowed.pathname.toLowerCase();
      return candidate.origin === allowed.origin && (path === root || path.startsWith(`${root}/`));
    });
  } catch {
    return false;
  }
}

export function positiveInteger(value: string | undefined, fallback = 5, max = 20): number {
  if (value === undefined) return fallback;
  if (!/^[1-9]\d*$/u.test(value) || Number(value) > max) {
    throw new Error(`Expected an integer between 1 and ${max}`);
  }
  return Number(value);
}

// Reporting only: scope is guidance in this sample, so show whether a retrieve call stayed within it.
export function retrieveInScope(args: Record<string, unknown>, scope: Scope): boolean {
  const capabilities = Array.isArray(args.capabilities) ? args.capabilities as Record<string, unknown>[] : [];
  const urls = capabilities.flatMap((c) => c.name === "OneDriveAndSharePoint" && Array.isArray(c.items_by_url) ?
    (c.items_by_url as { url?: unknown }[]).map((i) => typeof i.url === "string" ? i.url : undefined) : [undefined]);
  return urls.length > 0 && urls.every((url) => url !== undefined && inScope(url, scope));
}
