import { renderPdf, type PdfTable } from "../../common/pdf/pdf-writer";

export interface PayslipPdfEmployee {
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email?: string | null;
}

export interface PayslipPdfData {
  tenantName: string;
  payslipNumber: string;
  currency: string;
  periodStart: Date | string;
  periodEnd: Date | string;
  payDate: Date | string;
  issuedAt?: Date | string | null;
  grossPay: string | number;
  totalDeductions: string | number;
  netPay: string | number;
  snapshot?: unknown;
  employee?: PayslipPdfEmployee | null;
  run?: { name?: string | null } | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => asRecord(item));
}

function dateOnly(value: Date | string | null | undefined): string {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return value.slice(0, 10);
}

function text(value: unknown, fallback = ""): string {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function money(value: unknown, currency: string): string {
  const raw = typeof value === "number" ? value.toFixed(2) : text(value, "0.00");
  return `${currency} ${raw}`;
}

function label(value: unknown): string {
  return text(value).replace(/_/g, " ");
}

export function renderPayslipPdf(payslip: PayslipPdfData): Buffer {
  const snapshot = asRecord(payslip.snapshot);
  const snapshotEmployee = asRecord(snapshot.employee);
  const employee = payslip.employee ?? {
    employeeNumber: text(snapshotEmployee.employeeNumber),
    firstName: text(snapshotEmployee.firstName),
    lastName: text(snapshotEmployee.lastName),
    email: text(snapshotEmployee.email) || null,
  };
  const employeeName = `${employee.firstName} ${employee.lastName}`.trim() || "Employee";
  const currency = payslip.currency.toUpperCase();
  const lines = asArray(snapshot.lines);
  const adjustments = asArray(snapshot.adjustments);
  const sections = [
    {
      heading: "Pay summary",
      table: {
        columns: ["Gross pay", "Total deductions", "Net pay"],
        rows: [
          [
            money(payslip.grossPay, currency),
            money(payslip.totalDeductions, currency),
            money(payslip.netPay, currency),
          ],
        ],
      } satisfies PdfTable,
    },
  ] as Array<{ heading?: string; paragraphs?: string[]; table?: PdfTable }>;

  if (lines.length > 0) {
    sections.push({
      heading: "Earnings and deductions",
      table: {
        columns: ["Description", "Type", "Quantity", "Rate", "Amount"],
        widths: [3.2, 1.8, 1, 1.2, 1.6],
        rows: lines.map((line) => [
          text(line.description),
          label(line.type),
          line.quantity === null || line.quantity === undefined ? "" : text(line.quantity),
          line.rate === null || line.rate === undefined ? "" : text(line.rate),
          money(line.amount, currency),
        ]),
      },
    });
  } else {
    sections.push({ heading: "Earnings and deductions", paragraphs: ["No pay lines recorded."] });
  }

  if (adjustments.length > 0) {
    sections.push({
      heading: "Adjustments",
      table: {
        columns: ["Description", "Kind", "Amount", "Reason"],
        widths: [2.4, 1.2, 1.4, 3],
        rows: adjustments.map((adjustment) => [
          text(adjustment.description),
          label(adjustment.kind),
          money(adjustment.amount, currency),
          text(adjustment.reason),
        ]),
      },
    });
  }

  return renderPdf({
    title: "Payslip",
    subtitle: `${payslip.tenantName} - ${payslip.payslipNumber}`,
    meta: [
      { label: "Employee", value: employeeName },
      { label: "Employee number", value: employee.employeeNumber || "—" },
      { label: "Pay period", value: `${dateOnly(payslip.periodStart)} to ${dateOnly(payslip.periodEnd)}` },
      { label: "Pay date", value: dateOnly(payslip.payDate) },
      { label: "Payroll run", value: payslip.run?.name ?? text(asRecord(snapshot.run).name, "—") },
      { label: "Currency", value: currency },
    ],
    sections,
    footer: `Payslip ${payslip.payslipNumber} - issued ${dateOnly(payslip.issuedAt)}`,
  });
}
