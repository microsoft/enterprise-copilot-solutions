import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesSearch } from "../src/lib/search.ts";

const text = "Project teammate Summarize decisions from Microsoft 365 content TypeScript Work IQ Agent ID";

test("matches title, description, language, and multiword tags without case sensitivity", () => {
  for (const query of ["TEAMMATE", "decisions", "typescript", "work iq", "agent id"]) {
    assert(matchesSearch(text, query), query);
  }
});

test("requires every search term, regardless of order or extra whitespace", () => {
  assert(matchesSearch(text, "  IQ \t teammate  "));
  assert(!matchesSearch(text, "teammate python"));
  assert(!matchesSearch(text, "nothing-matches"));
});

test("empty or whitespace-only searches restore all samples", () => {
  assert(matchesSearch(text, ""));
  assert(matchesSearch(text, " \t\n "));
});

test("treats punctuation as text, not a regular expression, and normalizes Unicode", () => {
  assert(!matchesSearch(text, ".*"));
  assert(matchesSearch("C# agent", "C#"));
  assert(matchesSearch(text, "ＴｙｐｅＳｃｒｉｐｔ"));
});
