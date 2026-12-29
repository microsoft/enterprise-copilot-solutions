// Builds the synthetic use-case DOCX from usecase/northwind-voyages.json (single source shared with test doubles and grading).
// One JSON page = one Word page (explicit page breaks, short content), so expected page numbers stay valid.
// Usage: node usecase/build-docx.mjs [usecase.json] [output.docx]   (default: northwind-voyages.json)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AlignmentType, BorderStyle, Document, Footer, Header, Packer, PageBreak, PageNumber, Paragraph, ShadingType, Table,
  TableCell, TableRow, TextRun, WidthType, HeadingLevel } from "docx";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const source = args[0]?.endsWith(".json") ? path.resolve(args.shift()) : path.join(here, "northwind-voyages.json");
const useCase = JSON.parse(fs.readFileSync(source, "utf8"));
const out = args[0] ?? path.join(here, useCase.fileName);
const en = useCase.lang === "en";
const company = useCase.title.split(" — ")[0];

const contentWidth = 9026; // A4, 1 inch margins
const border = { style: BorderStyle.SINGLE, size: 4, color: "BFBFBF" };
const borders = { top: border, bottom: border, left: border, right: border };

function table(rows) {
  const cols = rows[0].length;
  const first = cols === 2 ? Math.round(contentWidth * 0.38) : Math.round(contentWidth / cols);
  const widths = cols === 2 ? [first, contentWidth - first] : Array.from({ length: cols }, (_, i) =>
    i === cols - 1 ? contentWidth - first * (cols - 1) : first);
  return new Table({
    width: { size: contentWidth, type: WidthType.DXA },
    columnWidths: widths,
    rows: rows.map((row, r) => new TableRow({ tableHeader: r === 0, children: row.map((cell, c) => new TableCell({
      borders, width: { size: widths[c], type: WidthType.DXA },
      shading: r === 0 ? { fill: "EDEDED", type: ShadingType.CLEAR } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({ children: [new TextRun({ text: cell, bold: r === 0, size: 20 })] })],
    })) })),
  });
}

function block(b) {
  if (b.title) return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 2400, after: 240 },
    children: [new TextRun({ text: b.title, bold: true, size: 48 })] })];
  if (b.subtitle) return [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 480 },
    children: [new TextRun({ text: b.subtitle, size: 32 })] })];
  if (b.h1) return [new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(b.h1)] })];
  if (b.h2) return [new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(b.h2)] })];
  if (b.note) return [new Paragraph({ spacing: { before: 480 }, border: { top: border, bottom: border, left: border, right: border },
    children: [new TextRun({ text: b.note, bold: true })] })];
  if (b.table) return [table(b.table), new Paragraph({ children: [] })];
  return [new Paragraph({ spacing: { after: 160 }, children: [new TextRun(b.p)] })];
}

const children = useCase.pages.flatMap((page, index) => {
  const parts = page.blocks.flatMap(block);
  // Explicit page break (w:br w:type="page") before every logical page keeps 1 JSON page = 1 rendered page.
  if (index > 0) parts.unshift(new Paragraph({ children: [new PageBreak()] }));
  return parts;
});

const doc = new Document({
  creator: en ? "Work IQ demonstrator (synthetic)" : "Démonstrateur Work IQ (synthétique)",
  title: useCase.title,
  description: useCase.synthetic,
  styles: {
    default: { document: { run: { font: "Arial", size: 22 } } },
    paragraphStyles: [
      { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 30, bold: true, font: "Arial" }, paragraph: { spacing: { before: 120, after: 200 }, outlineLevel: 0 } },
      { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 26, bold: true, font: "Arial" }, paragraph: { spacing: { before: 120, after: 160 }, outlineLevel: 1 } },
    ],
  },
  sections: [{
    properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } },
    headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: `${company} — ${en ? "SYNTHETIC TEST DOCUMENT" : "DOCUMENT SYNTHÉTIQUE DE TEST"}`, size: 16, color: "666666" })] })] }) },
    footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER,
      children: [new TextRun({ size: 18, children: ["Page ", PageNumber.CURRENT, en ? " of " : " sur ", PageNumber.TOTAL_PAGES] })] })] }) },
    children,
  }],
});

fs.writeFileSync(out, await Packer.toBuffer(doc));
console.log(`${out} (${useCase.pages.length} ${en ? "logical pages" : "pages logiques"})`);
