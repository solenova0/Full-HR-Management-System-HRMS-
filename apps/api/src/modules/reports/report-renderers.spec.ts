import type { ReportResult } from "./reports.service";
import { renderReportPdf, renderReportXlsx } from "./report-renderers";

const report: ReportResult = {
  type: "LEAVE",
  format: "json",
  from: "2026-01-01",
  to: "2026-12-31",
  generatedAt: "2027-01-01T10:00:00.000Z",
  scope: { dataScope: "TENANT", visibleEmployeeCount: 3 },
  summary: {
    totalRequests: 2,
    totalDays: 4.5,
    byStatus: { APPROVED: 2 },
  },
  rows: [
    { employeeId: "emp-1", employeeName: "Alex Diaz", requests: 2, days: 4.5 },
    { employeeId: "emp-2", employeeName: "Sam Lee", requests: 0, days: 0 },
  ],
};

describe("report renderers", () => {
  it("renders an XLSX workbook with summary and data sheets", () => {
    const text = renderReportXlsx(report).toString("latin1");
    expect(text.startsWith("PK")).toBe(true);
    expect(text).toContain('name="Summary"');
    expect(text).toContain('name="leave"');
    expect(text).toContain("Total Requests");
    expect(text).toContain("&quot;APPROVED&quot;:2");
    expect(text).toContain("Alex Diaz");
    expect(text).toContain('<c r="D2" t="n"><v>4.5</v></c>');
  });

  it("renders a PDF report with scope metadata, summary and data", () => {
    const text = renderReportPdf(report).toString("latin1");
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("LEAVE report");
    expect(text).toContain("2026-01-01 to 2026-12-31");
    expect(text).toContain("TENANT");
    expect(text).toContain("Total Requests");
    expect(text).toContain("Alex Diaz");
    expect(text).toContain("Sam Lee");
    expect(text).toContain("LEAVE report - 2026-01-01 to 2026-12-31");
  });

  it("handles reports with no rows", () => {
    const empty: ReportResult = { ...report, rows: [], summary: { totalRequests: 0 } };
    expect(renderReportPdf(empty).toString("latin1")).toContain("No data");
    const xlsx = renderReportXlsx(empty).toString("latin1");
    expect(xlsx).toContain("result");
    expect(xlsx).toContain("Total Requests");
  });
});
