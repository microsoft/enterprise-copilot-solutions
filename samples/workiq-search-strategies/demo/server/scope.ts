// Adapted from microsoft/enterprise-copilot-solutions, samples/workiq-scoped-retrieval/src/config.ts (MIT License).

export type Scope = Readonly<{ name: string; urls: readonly string[] }>;

const profileName = /^[A-Za-z0-9._-]{1,64}$/u;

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

/** Parses `{ profiles: { name: { urls: [...] } } }`; profiles are sites or libraries, never files or views. */
export function parseProfiles(config: unknown): Scope[] {
  const profiles = (config as { profiles?: unknown } | null)?.profiles;
  if (!profiles || typeof profiles !== "object" || Array.isArray(profiles) ||
      Object.keys(config as object).some((key) => key !== "profiles")) {
    throw new Error("Expected { \"profiles\": { \"<name>\": { \"urls\": [...] } } }");
  }
  const result: Scope[] = [];
  for (const [name, value] of Object.entries(profiles)) {
    if (!profileName.test(name)) throw new Error(`Invalid profile name: ${name.slice(0, 64)}`);
    const urls = (value as { urls?: unknown } | null)?.urls;
    if (!Array.isArray(urls) || urls.length === 0 || Object.keys(value as object).some((k) => k !== "urls") ||
        urls.some((url) => typeof url !== "string")) {
      throw new Error(`Profile ${name} needs a non-empty urls array`);
    }
    const canonical = [...new Set((urls as string[]).map(canonicalUrl))];
    for (const url of canonical) {
      const parts = new URL(url).pathname.split("/").filter(Boolean);
      if (parts.length > 3 || parts.at(-1)!.includes(".")) {
        throw new Error(`Profile ${name} must identify a site or library, not a file, folder or view`);
      }
    }
    result.push(Object.freeze({ name, urls: Object.freeze(canonical) }));
  }
  if (result.length === 0) throw new Error("No scope profile configured");
  return result;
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

/**
 * Classifies a result webUrl (not a request URL). Work IQ often returns `/sites/<site>/_layouts/15/Doc.aspx?sourcedoc=…`,
 * which only proves the site: "site" means same site as a library profile, library not provable from the URL.
 */
export function resultLocation(webUrl: string, scope: Scope): "in" | "site" | "out" {
  try {
    const url = new URL(webUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "out";
    const raw = webUrl.replace(/^https:\/\/[^/]+/iu, "").split(/[?#]/u)[0]!.split("/").filter(Boolean);
    let segments = raw.map((s) => decodeURIComponent(s));
    if (segments.some((s) => s === "." || s === ".." || /[/\\\u0000-\u001f]/u.test(s))) return "out";
    segments = segments.map((s) => s.toLowerCase());
    const layouts = segments.indexOf("_layouts");
    const siteOnly = layouts >= 0;
    if (siteOnly) segments = segments.slice(0, layouts);
    let best: "in" | "site" | "out" = "out";
    for (const base of scope.urls) {
      const allowed = new URL(base);
      if (allowed.origin !== url.origin) continue;
      const root = allowed.pathname.split("/").filter(Boolean).map((s) => decodeURIComponent(s).toLowerCase());
      const prefix = (a: string[], b: string[]) => a.length <= b.length && a.every((s, i) => s === b[i]);
      if (prefix(root, segments)) return "in";
      if (siteOnly && segments.length >= 2 && prefix(segments, root)) best = "site";
    }
    return best;
  } catch {
    return "out";
  }
}

/** `https://<tenant>.sharepoint.com/sites/<site>` for a file URL, as the skill passes to get_site_key. */
export function siteUrlOf(webUrl: string): string | undefined {
  try {
    const url = new URL(webUrl);
    if (url.protocol !== "https:" || !/^[a-z0-9-]+\.sharepoint\.com$/u.test(url.hostname)) return undefined;
    const [kind, site] = url.pathname.split("/").filter(Boolean);
    if (!kind || !site || !["sites", "teams"].includes(kind.toLowerCase())) return undefined;
    return `${url.origin}/${kind}/${site}`;
  } catch {
    return undefined;
  }
}
