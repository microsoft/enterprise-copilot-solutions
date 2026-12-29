// Reads Work IQ responses defensively. Unknown shapes produce empty lists; the raw transport response stays visible.

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => !!value && typeof value === "object" && !Array.isArray(value);

function str(obj: Obj, keys: string[], depth = 2): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  if (depth <= 0) return undefined;
  for (const value of Object.values(obj)) {
    if (isObj(value)) {
      const found = str(value, keys, depth - 1);
      if (found) return found;
    }
  }
  return undefined;
}

function num(obj: Obj, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return undefined;
}

/** Depth-first list of object arrays, so shapes such as `{ "<mime>": { results: [...] } }` are found. */
function objectArrays(value: unknown, depth = 5): Obj[][] {
  if (depth < 0) return [];
  if (Array.isArray(value)) {
    const objects = value.filter(isObj);
    return [objects, ...value.flatMap((item) => objectArrays(item, depth - 1))];
  }
  if (isObj(value)) return Object.values(value).flatMap((item) => objectArrays(item, depth - 1));
  if (typeof value === "string" && /^\s*[[{]/u.test(value)) {
    try {
      return objectArrays(JSON.parse(value), depth - 1);
    } catch {
      return [];
    }
  }
  return [];
}

export interface RetrievedFile {
  title: string;
  webUrl?: string;
  driveId?: string;
  itemId?: string;
  excerpt: string;
  sensitivityLabel?: string;
}

export function retrievedFiles(data: unknown): RetrievedFile[] {
  const list = objectArrays(data).find((items) => items.some((item) =>
    str(item, ["markdown", "webUrl", "url", "itemId"], 1) !== undefined)) ?? [];
  return list.map((item) => {
    const webUrl = str(item, ["webUrl", "url", "link", "webLink"]);
    return {
      title: str(item, ["title", "name", "fileName", "displayName"]) ??
        (webUrl ? decodeURIComponent(webUrl.split("/").at(-1) ?? webUrl) : "Sans titre"),
      webUrl,
      driveId: str(item, ["driveId"]),
      itemId: str(item, ["itemId", "driveItemId"]),
      excerpt: str(item, ["markdown", "excerpt", "snippet", "summary", "text", "content"], 1) ?? "",
      sensitivityLabel: str(item, ["sensitivityLabel", "sensitivity_label", "labelName"]),
    };
  });
}

export function siteKey(data: unknown): string | undefined {
  if (typeof data === "string" && data.trim() && !/\s/u.test(data.trim())) return data.trim();
  return isObj(data) ? str(data, ["siteKey", "site_key", "key"], 3) : undefined;
}

export interface Passage {
  text: string;
  score?: number;
  pageNumbers: number[];
  /** Chunk index as returned by Work IQ; not assumed to be a page number. */
  index?: number;
}

function pageList(item: Obj): number[] {
  const raw = item.pageNumbers ?? item.pages ?? item.pageNumber ?? item.page;
  const values = Array.isArray(raw) ? raw : [raw];
  return [...new Set(values.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

const passageKeys = ["text", "content", "passage", "snippet", "chunk"];

/**
 * Scored passages. Passages with page numbers are preferred; the live service may instead return
 * `data.results[].matches[]` as `{ index, score, text }` without pages, which are kept (pageNumbers = []).
 */
export function passages(data: unknown): Passage[] {
  const lists = objectArrays(data);
  const text = (item: Obj) => str(item, passageKeys, 1);
  const list = lists.find((items) => items.some((item) => pageList(item).length > 0 && text(item) !== undefined)) ??
    lists.find((items) => items.some((item) => text(item) !== undefined &&
      num(item, ["score", "relevanceScore", "similarity"]) !== undefined)) ?? [];
  return list.map((item) => ({
    text: text(item) ?? "",
    score: num(item, ["score", "relevanceScore", "similarity"]),
    pageNumbers: pageList(item),
    index: num(item, ["index", "chunkIndex"]),
  })).filter((passage) => passage.text);
}

export interface PageText {
  pageNumber: number;
  text: string;
}

/** Page chunks; several chunks of one page are joined in order. */
export function pageTexts(data: unknown): PageText[] {
  const list = objectArrays(data).find((items) => items.some((item) => pageList(item).length > 0 &&
    str(item, ["text", "content", "markdown"], 1) !== undefined)) ?? [];
  const byPage = new Map<number, string[]>();
  for (const item of list) {
    const text = str(item, ["text", "content", "markdown"], 1);
    const page = pageList(item)[0];
    if (!text || !page) continue;
    byPage.set(page, [...byPage.get(page) ?? [], text]);
  }
  return [...byPage].sort(([a], [b]) => a - b).map(([pageNumber, texts]) => ({ pageNumber, text: texts.join("\n") }));
}

/**
 * Page numbers that get_document_pages reports as absent (live: `missingPageNumbers`, DOCX past the end).
 * Its `pageCount` is not a document total: for a PDF it counts the page fragments returned.
 */
export function missingPages(data: unknown, depth = 0): number[] | undefined {
  if (!data || typeof data !== "object" || depth > 3) return undefined;
  const value = (data as Record<string, unknown>).missingPageNumbers;
  if (Array.isArray(value)) return value.filter((n): n is number => Number.isInteger(n));
  for (const child of Object.values(data as Record<string, unknown>)) {
    if (child && typeof child === "object" && !Array.isArray(child)) {
      const found = missingPages(child, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/** `pageCount` field of get_document_pages, kept only for display (fragments returned, not a document total). */
export function pageCount(data: unknown, depth = 0): number | undefined {
  if (!data || typeof data !== "object" || depth > 3) return undefined;
  const value = (data as Record<string, unknown>).pageCount;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return value;
  for (const child of Object.values(data as Record<string, unknown>)) {
    if (child && typeof child === "object" && !Array.isArray(child)) {
      const found = pageCount(child, depth + 1);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

export interface TocEntry {
  title: string;
  startPage?: number;
  endPage?: number;
}

/** Headings, with page numbers when provided; the live service may return only `{ level, title }`. */
export function tableOfContents(data: unknown): TocEntry[] {
  const lists = objectArrays(data);
  const title = (item: Obj) => str(item, ["title", "heading", "text"], 0);
  const start = (item: Obj) => num(item, ["startPage", "pageStart", "page", "pageNumber"]);
  const list = lists.find((items) => items.some((item) => title(item) !== undefined && start(item) !== undefined)) ??
    lists.find((items) => items.some((item) => title(item) !== undefined && num(item, ["level", "depth"]) !== undefined)) ?? [];
  return list.map((item) => ({
    title: title(item) ?? "",
    startPage: start(item),
    endPage: num(item, ["endPage", "pageEnd"]),
  })).filter((entry) => entry.title);
}

const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Words of four letters or more, used to match table-of-contents headings to the question. */
export function keywords(text: string): Set<string> {
  return new Set(normalize(text).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 4));
}

export function matchesKeywords(text: string, words: Set<string>): boolean {
  return [...keywords(text)].some((word) => words.has(word));
}
