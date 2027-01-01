import { createZip } from "./zip-writer";

export type XlsxCell = string | number | boolean | Date | null | undefined;

export interface XlsxSheet {
  name: string;
  columns: string[];
  rows: XlsxCell[][];
}

export interface XlsxWorkbookInput {
  sheets: XlsxSheet[];
}

function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index: number): string {
  let value = index + 1;
  let result = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

function sanitizeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\[\]:*?/\\]/g, " ").trim() || "Sheet";
  let base = cleaned.slice(0, 31);
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    const suffixText = ` (${suffix})`;
    base = cleaned.slice(0, Math.max(1, 31 - suffixText.length));
    candidate = `${base}${suffixText}`;
    suffix += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

function cellValue(value: XlsxCell): { type: "inlineStr" | "n" | "b" | "empty"; text?: string; xml: string } {
  if (value === null || value === undefined) return { type: "empty", xml: "" };
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return { type: "inlineStr", text: "", xml: `<is><t>${escapeXml(String(value))}</t></is>` };
    return { type: "n", xml: `<v>${value}</v>` };
  }
  if (typeof value === "boolean") {
    return { type: "b", xml: `<v>${value ? 1 : 0}</v>` };
  }
  const text = value instanceof Date ? value.toISOString() : value;
  return {
    type: "inlineStr",
    text,
    xml: `<is><t${text.trim() !== text ? ' xml:space="preserve"' : ""}>${escapeXml(text)}</t></is>`,
  };
}

function renderSheet(sheet: XlsxSheet): string {
  const columnCount = Math.max(sheet.columns.length, ...sheet.rows.map((row) => row.length), 1);
  const columnWidths = Array.from({ length: columnCount }, (_, index) => {
    let longest = sheet.columns[index]?.length ?? 0;
    for (const row of sheet.rows) {
      const value = row[index];
      const length =
        value instanceof Date
          ? value.toISOString().length
          : value === null || value === undefined
            ? 0
            : String(value).length;
      if (length > longest) longest = length;
    }
    return Math.min(60, Math.max(10, longest + 2));
  });
  const columnsXml = columnWidths
    .map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
    .join("");
  const headerRow = [
    `<row r="1">`,
    ...Array.from({ length: columnCount }, (_, index) => {
      const header = sheet.columns[index] ?? "";
      const cell = cellValue(header);
      return `<c r="${columnName(index)}1" s="1" t="${cell.type === "empty" ? "inlineStr" : cell.type}">${cell.xml}</c>`;
    }),
    `</row>`,
  ].join("");
  const bodyRows = sheet.rows.map((row, rowIndex) => {
    const rowNumber = rowIndex + 2;
    const cells = Array.from({ length: columnCount }, (_, columnIndex) => {
      const cell = cellValue(row[columnIndex]);
      const reference = `${columnName(columnIndex)}${rowNumber}`;
      if (cell.type === "empty") return `<c r="${reference}"/>`;
      return `<c r="${reference}" t="${cell.type}">${cell.xml}</c>`;
    }).join("");
    return `<row r="${rowNumber}">${cells}</row>`;
  });
  return [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`,
    `<cols>${columnsXml}</cols>`,
    `<sheetData>${headerRow}${bodyRows.join("")}</sheetData>`,
    `</worksheet>`,
  ].join("");
}

const STYLES_XML = [
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`,
  `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>`,
  `<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>`,
  `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>`,
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>`,
  `<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>`,
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>`,
  `</styleSheet>`,
].join("");

export function buildXlsxWorkbook(input: XlsxWorkbookInput): Buffer {
  const usedNames = new Set<string>();
  const sheets = (input.sheets.length > 0 ? input.sheets : [{ name: "Sheet1", columns: [], rows: [] }]).map((sheet) => ({
    ...sheet,
    name: sanitizeSheetName(sheet.name, usedNames),
  }));

  const contentTypes = [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">`,
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`,
    `<Default Extension="xml" ContentType="application/xml"/>`,
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`,
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`,
    ...sheets.map(
      (_, index) =>
        `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    ),
    `</Types>`,
  ].join("");

  const rootRels = [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`,
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>`,
    `</Relationships>`,
  ].join("");

  const workbook = [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">`,
    `<sheets>`,
    ...sheets.map(
      (sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`,
    ),
    `</sheets>`,
    `</workbook>`,
  ].join("");

  const workbookRels = [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`,
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`,
    ...sheets.map(
      (_, index) =>
        `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`,
    ),
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
    `</Relationships>`,
  ].join("");

  return createZip([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rootRels },
    { name: "xl/workbook.xml", data: workbook },
    { name: "xl/_rels/workbook.xml.rels", data: workbookRels },
    { name: "xl/styles.xml", data: STYLES_XML },
    ...sheets.map((sheet, index) => ({
      name: `xl/worksheets/sheet${index + 1}.xml`,
      data: renderSheet(sheet),
    })),
  ]);
}
