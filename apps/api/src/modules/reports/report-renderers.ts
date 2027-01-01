import { buildXlsxWorkbook, type XlsxCell } from "../../common/export/xlsx-writer";
import { renderPdf, type PdfTable } from "../../common/pdf/pdf-writer";
import type { ReportResult } from "./reports.service";

function asCell(value: unknown): XlsxCell {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  if (value instanceof Date) return value;
  return JSON.stringify(value);
}

function asText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return value instanceof Date ? value.toISOString() : JSON.stringify(value);
  return String(value);
}

function label(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/^./, (char) => char.toUpperCase());
}

function summaryEntries(summary: Record<string, unknown>): Array<[string, unknown]> {
  return Object.entries(summary);
}

function rowColumns(report: ReportResult): string[] {
  const first = report.rows[0];
  if (!first) return ["result"];
  return Object.keys(first);
}

function columnWeights(columns: string[], rows: Array<Record<string, unknown>>): number[] {
  return columns.map((column) => {
    let longest = column.length;
    for (const row of rows) {
      const length = asText(row[column]).length;
      if (length > longest) longest = length;
    }
    return Math.min(40, Math.max(6, longest));
  });
}

export function renderReportXlsx(report: ReportResult): Buffer {
  const columns = rowColumns(report);
  const summaryRows: XlsxCell[][] = [
    ["Report", report.type],
    ["From", report.from],
    ["To", report.to],
    ["Generated at", report.generatedAt],
    ["Data scope", report.scope.dataScope],
    ["Visible employees", report.scope.visibleEmployeeCount],
    ...summaryEntries(report.summary).map(([key, value]): XlsxCell[] => [label(key), asCell(value)]),
  ];
  return buildXlsxWorkbook({
    sheets: [
      { name: "Summary", columns: ["Metric", "Value"], rows: summaryRows },
      {
        name: report.type.toLowerCase(),
        columns,
        rows: report.rows.map((row) => columns.map((column) => asCell(row[column]))),
      },
    ],
  });
}

export function renderReportPdf(report: ReportResult): Buffer {
  const columns = rowColumns(report);
  const dataTable: PdfTable = {
    columns,
    widths: columnWeights(columns, report.rows),
    rows: report.rows.map((row) => columns.map((column) => asText(row[column]))),
  };
  const summaryTable: PdfTable = {
    columns: ["Metric", "Value"],
    widths: [2, 3],
    rows: summaryEntries(report.summary).map(([key, value]): string[] => [label(key), asText(value)]),
  };
  return renderPdf({
    title: `${label(report.type)} report`,
    subtitle: `${report.from} to ${report.to}`,
    meta: [
      { label: "Report type", value: report.type },
      { label: "Generated at", value: report.generatedAt },
      { label: "Data scope", value: report.scope.dataScope },
      {
        label: "Visible employees",
        value: report.scope.visibleEmployeeCount === null ? "All" : String(report.scope.visibleEmployeeCount),
      },
    ],
    sections: [
      { heading: "Summary", table: summaryTable },
      { heading: "Data", table: dataTable },
    ],
    footer: `${report.type} report - ${report.from} to ${report.to}`,
  });
}
