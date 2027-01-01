export interface PdfTable {
  columns: string[];
  rows: Array<Array<string | number | null | undefined>>;
  widths?: number[];
}

export interface PdfSection {
  heading?: string;
  paragraphs?: string[];
  table?: PdfTable;
}

export interface PdfDocumentInput {
  title: string;
  subtitle?: string;
  meta?: Array<{ label: string; value: string }>;
  sections?: PdfSection[];
  footer?: string;
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const FOOTER_RESERVE = 26;
const BOTTOM_LIMIT = MARGIN + FOOTER_RESERVE;

const REPLACEMENTS: Record<string, string> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201c": '"',
  "\u201d": '"',
  "\u2013": "-",
  "\u2014": "-",
  "\u2022": "*",
  "\u2026": "...",
  "\u2192": "->",
  "\u00a0": " ",
};

function sanitize(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  let out = "";
  for (const char of raw) out += REPLACEMENTS[char] ?? char;
  return out
    .replace(/\r\n?/g, "\n")
    .replace(/[^\x20-\x7e\n]/g, "?");
}

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function approxChars(width: number, fontSize: number): number {
  return Math.max(4, Math.floor(width / (fontSize * 0.52)));
}

function wrapText(value: string, maxChars: number): string[] {
  const normalized = sanitize(value);
  const paragraphs = normalized.split("\n");
  const lines: string[] = [];
  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of paragraph.split(/\s+/)) {
      if (!word) continue;
      let remaining = word;
      while (remaining.length > maxChars) {
        if (current) {
          lines.push(current);
          current = "";
        }
        lines.push(remaining.slice(0, maxChars));
        remaining = remaining.slice(maxChars);
      }
      if (!remaining) continue;
      const candidate = current ? `${current} ${remaining}` : remaining;
      if (candidate.length <= maxChars) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = remaining;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}

function truncate(value: string, maxChars: number): string {
  const singleLine = sanitize(value).replace(/\n/g, " ");
  if (singleLine.length <= maxChars) return singleLine;
  if (maxChars <= 3) return singleLine.slice(0, maxChars);
  return `${singleLine.slice(0, maxChars - 3)}...`;
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

class PdfLayout {
  private readonly pages: string[][] = [];
  private y = 0;

  constructor(private readonly footer?: string) {
    this.addPage();
  }

  private addPage(): void {
    this.pages.push(["0 g"]);
    this.y = PAGE_HEIGHT - MARGIN;
  }

  private ensureSpace(height: number): void {
    if (this.y - height < BOTTOM_LIMIT) this.addPage();
  }

  private drawText(text: string, x: number, y: number, size: number, font: "F1" | "F2" = "F1", gray = 0): string {
    const color = gray === 0 ? "0 g" : `${formatNumber(gray)} g`;
    return `${color} BT /${font} ${formatNumber(size)} Tf 1 0 0 1 ${formatNumber(x)} ${formatNumber(y)} Tm (${escapeText(text)}) Tj ET`;
  }

  private drawRule(y: number): void {
    this.pages[this.pages.length - 1]?.push(`0.8 G 0.5 w ${MARGIN} ${formatNumber(y)} m ${PAGE_WIDTH - MARGIN} ${formatNumber(y)} l S 0 G`);
  }

  addTitle(title: string, subtitle?: string): void {
    this.ensureSpace(50);
    const lines = wrapText(title, approxChars(CONTENT_WIDTH, 18));
    for (const line of lines) {
      this.ensureSpace(22);
      this.pages[this.pages.length - 1]?.push(this.drawText(line, MARGIN, this.y, 18, "F2"));
      this.y -= 22;
    }
    if (subtitle) {
      for (const line of wrapText(subtitle, approxChars(CONTENT_WIDTH, 10))) {
        this.ensureSpace(14);
        this.pages[this.pages.length - 1]?.push(this.drawText(line, MARGIN, this.y, 10, "F1", 0.35));
        this.y -= 14;
      }
    }
    this.y -= 6;
    this.drawRule(this.y);
    this.y -= 14;
  }

  addMeta(meta: Array<{ label: string; value: string }>): void {
    if (meta.length === 0) return;
    const gap = 14;
    const colWidth = (CONTENT_WIDTH - gap) / 2;
    const valueSize = 9;
    const labelSize = 7;
    for (let index = 0; index < meta.length; index += 2) {
      const pair = meta.slice(index, index + 2);
      const wrapped = pair.map((item) => wrapText(item.value, approxChars(colWidth, valueSize)));
      const rowHeight = Math.max(...wrapped.map((lines) => lines.length), 1) * 12 + 14;
      this.ensureSpace(rowHeight);
      pair.forEach((item, column) => {
        const x = MARGIN + column * (colWidth + gap);
        this.pages[this.pages.length - 1]?.push(this.drawText(item.label.toUpperCase(), x, this.y, labelSize, "F2", 0.4));
        const lines = wrapped[column] ?? [""];
        lines.forEach((line, lineIndex) => {
          this.pages[this.pages.length - 1]?.push(
            this.drawText(line, x, this.y - 12 - lineIndex * 12, valueSize),
          );
        });
      });
      this.y -= rowHeight;
    }
    this.y -= 4;
  }

  addParagraphs(paragraphs: string[]): void {
    for (const paragraph of paragraphs) {
      for (const line of wrapText(paragraph, approxChars(CONTENT_WIDTH, 9))) {
        this.ensureSpace(13);
        this.pages[this.pages.length - 1]?.push(this.drawText(line, MARGIN, this.y, 9));
        this.y -= 13;
      }
      this.y -= 4;
    }
  }

  addHeading(text: string): void {
    this.ensureSpace(24);
    this.y -= 4;
    this.pages[this.pages.length - 1]?.push(this.drawText(sanitize(text), MARGIN, this.y, 12, "F2"));
    this.y -= 16;
  }

  addTable(table: PdfTable): void {
    if (table.columns.length === 0) return;
    const columnCount = table.columns.length;
    const rawWeights =
      table.widths && table.widths.length === columnCount && table.widths.every((value) => value > 0)
        ? table.widths
        : table.columns.map(() => 1);
    const totalWeight = rawWeights.reduce((sum, value) => sum + value, 0);
    const widths = rawWeights.map((weight) => (weight / totalWeight) * CONTENT_WIDTH);
    const headerSize = 8;
    const bodySize = 8.5;
    const padding = 4;
    const lineHeight = 11;

    const drawHeader = () => {
      const x = MARGIN;
      const headerHeight = 16;
      this.ensureSpace(headerHeight + 18);
      const y = this.y;
      this.pages[this.pages.length - 1]?.push(
        `0.93 g ${formatNumber(MARGIN)} ${formatNumber(y - 4)} ${formatNumber(CONTENT_WIDTH)} ${headerHeight} re f 0 g`,
      );
      let cursor = x;
      table.columns.forEach((column, index) => {
        const width = widths[index] ?? CONTENT_WIDTH / columnCount;
        const text = truncate(column, approxChars(width - padding * 2, headerSize));
        this.pages[this.pages.length - 1]?.push(this.drawText(text, cursor + padding, y, headerSize, "F2"));
        cursor += width;
      });
      this.y -= headerHeight;
    };

    const drawRow = (row: Array<string | number | null | undefined>, index: number) => {
      const cells = table.columns.map((_, columnIndex) => {
        const width = widths[columnIndex] ?? CONTENT_WIDTH / columnCount;
        const raw = row[columnIndex];
        const value = raw === null || raw === undefined ? "" : typeof raw === "number" ? formatNumber(raw) : String(raw);
        return wrapText(value, approxChars(width - padding * 2, bodySize));
      });
      const maxLines = Math.max(...cells.map((lines) => lines.length), 1);
      const rowHeight = maxLines * lineHeight + 6;
      if (this.y - rowHeight < BOTTOM_LIMIT) {
        this.addPage();
        drawHeader();
      }
      if (index % 2 === 1) {
        this.pages[this.pages.length - 1]?.push(
          `0.975 g ${formatNumber(MARGIN)} ${formatNumber(this.y - rowHeight + 8)} ${formatNumber(CONTENT_WIDTH)} ${formatNumber(rowHeight)} re f 0 g`,
        );
      }
      let cursor = MARGIN;
      cells.forEach((lines, columnIndex) => {
        const width = widths[columnIndex] ?? CONTENT_WIDTH / columnCount;
        lines.forEach((line, lineIndex) => {
          const baseline = this.y - 9 - lineIndex * lineHeight;
          this.pages[this.pages.length - 1]?.push(this.drawText(line, cursor + padding, baseline, bodySize));
        });
        cursor += width;
      });
      this.y -= rowHeight;
    };

    drawHeader();
    if (table.rows.length === 0) {
      this.pages[this.pages.length - 1]?.push(this.drawText("No data", MARGIN + padding, this.y - 9, bodySize, "F1", 0.45));
      this.y -= 18;
      return;
    }
    table.rows.forEach((row, index) => drawRow(row, index));
    this.y -= 8;
  }

  render(): Buffer {
    const totalPages = this.pages.length;
    this.pages.forEach((commands, index) => {
      const footerY = 24;
      if (this.footer) {
        const footerText = truncate(this.footer, approxChars(CONTENT_WIDTH - 90, 7));
        commands.push(this.drawText(footerText, MARGIN, footerY, 7, "F1", 0.45));
      }
      const pageLabel = `Page ${index + 1} of ${totalPages}`;
      const x = PAGE_WIDTH - MARGIN - pageLabel.length * 7 * 0.52;
      commands.push(this.drawText(pageLabel, x, footerY, 7, "F1", 0.45));
    });

    const pageObjectStart = 5;
    const objects = new Map<number, string>();
    objects.set(1, "<< /Type /Catalog /Pages 2 0 R >>");
    const kids = this.pages.map((_, index) => `${pageObjectStart + index * 2} 0 R`).join(" ");
    objects.set(2, `<< /Type /Pages /Kids [${kids}] /Count ${totalPages} >>`);
    objects.set(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    objects.set(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    this.pages.forEach((commands, index) => {
      const pageId = pageObjectStart + index * 2;
      const contentId = pageId + 1;
      objects.set(
        pageId,
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${formatNumber(PAGE_WIDTH)} ${formatNumber(PAGE_HEIGHT)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`,
      );
      const stream = commands.join("\n");
      objects.set(
        contentId,
        `<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`,
      );
    });

    const maxObjectId = 4 + totalPages * 2;
    let pdf = "%PDF-1.4\n";
    const offsets: number[] = new Array(maxObjectId + 1).fill(0);
    for (let id = 1; id <= maxObjectId; id += 1) {
      offsets[id] = Buffer.byteLength(pdf, "latin1");
      pdf += `${id} 0 obj\n${objects.get(id) ?? "<<>>"}\nendobj\n`;
    }
    const xrefOffset = Buffer.byteLength(pdf, "latin1");
    pdf += `xref\n0 ${maxObjectId + 1}\n0000000000 65535 f \n`;
    for (let id = 1; id <= maxObjectId; id += 1) {
      pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    }
    pdf += `trailer\n<< /Size ${maxObjectId + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return Buffer.from(pdf, "latin1");
  }
}

export function renderPdf(input: PdfDocumentInput): Buffer {
  const layout = new PdfLayout(input.footer);
  layout.addTitle(input.title, input.subtitle);
  if (input.meta && input.meta.length > 0) layout.addMeta(input.meta);
  for (const section of input.sections ?? []) {
    if (section.heading) layout.addHeading(section.heading);
    if (section.paragraphs && section.paragraphs.length > 0) layout.addParagraphs(section.paragraphs);
    if (section.table) layout.addTable(section.table);
  }
  return layout.render();
}
