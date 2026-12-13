import assert from "node:assert/strict";
import { readdir, readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import config from "../astro.config.mjs";

const output = fileURLToPath(new URL("../dist/", import.meta.url));
const base = `${config.base.replace(/\/$/, "")}/`;
const origin = new URL(config.site).origin;
const pages = new Map();

async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await collect(file);
    else if (file.endsWith(".html")) {
      const html = await readFile(file, "utf8");
      const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
      assert.equal(new Set(ids).size, ids.length, `Duplicate heading/element IDs in ${file}`);
      pages.set(file, { html, ids: new Set(ids) });
    }
  }
}

await collect(output);
assert(pages.size >= 8, "Missing catalog, technologies, guides, or legacy redirects");

for (const [file, { html }] of pages) {
  const relative = path.relative(output, file).split(path.sep).join("/");
  const pageUrl = new URL(`${base}${relative}`, origin);
  assert.equal((html.match(/<h1(?:\s|>)/g) ?? []).length, 1, `Expected one page heading in ${relative}`);
  assert(!html.includes("turbo-adventure-1qkg5n5"), `Stale Pages host in ${relative}`);
  assert(!html.includes("copilot-enterprise-agents-procode"), `Stale repository link in ${relative}`);
  for (const [, attribute] of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const link = new URL(attribute.replaceAll("&amp;", "&"), pageUrl);
    if (link.origin !== origin || !["http:", "https:"].includes(link.protocol)) continue;
    assert(link.pathname.startsWith(base), `Link escapes the Pages base: ${link.href}`);
    const relativeTarget = decodeURIComponent(link.pathname.slice(base.length));
    let target = path.join(output, relativeTarget);
    const details = await stat(target).catch((error) => {
      if (error.code === "ENOENT") assert.fail(`Broken local link in ${relative}: ${attribute}`);
      throw error;
    });
    if (details.isDirectory()) target = path.join(target, "index.html");
    const targetPage = pages.get(target);
    if (target.endsWith(".html")) assert(targetPage, `Missing HTML target: ${attribute}`);
    if (link.hash && targetPage) {
      assert(targetPage.ids.has(decodeURIComponent(link.hash.slice(1))), `Broken fragment in ${relative}: ${attribute}`);
    }
  }
}

const sampleFiles = (await readdir(new URL("../src/content/samples/", import.meta.url)))
  .filter((name) => name.endsWith(".md"));
for (const sampleFile of sampleFiles) {
  const slug = sampleFile.replace(/\.md$/, "");
  const guide = pages.get(path.join(output, "samples", slug, "index.html"));
  const legacy = pages.get(path.join(output, "for-your-employees", `${slug}.html`));
  assert(guide, `Guide was not built: ${slug}`);
  assert(legacy, `Published guide URL was not preserved: ${slug}`);
  assert(legacy.html.includes(`${base}samples/${slug}/`), `Wrong redirect destination: ${slug}`);
  assert(legacy.html.includes("location.search + location.hash"), `Redirect loses query/fragment: ${slug}`);
  assert(guide.html.includes('class="mermaid"'), `Architecture diagram source missing: ${slug}`);
}

console.log(`Checked ${pages.size} generated pages: local links, fragments, headings, and legacy guide redirects.`);
