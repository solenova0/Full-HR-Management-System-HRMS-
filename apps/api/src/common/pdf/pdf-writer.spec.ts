import { renderPdf } from "./pdf-writer";

function pdfText(buffer: Buffer): string {
  return buffer.toString("latin1");
}

describe("renderPdf", () => {
  it("writes a valid PDF skeleton with escaped title text", () => {
    const pdf = renderPdf({
      title: "Payslip (July) \\ test",
      subtitle: "Acme Ltd",
    });
    const text = pdfText(pdf);
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text).toContain("%%EOF");
    expect(text).toContain("/Type /Catalog");
    expect(text).toContain("Payslip \\(July\\) \\\\ test");
    expect(text).toContain("Page 1 of 1");
  });

  it("normalizes unicode punctuation and strips unsupported characters", () => {
    const pdf = renderPdf({
      title: "R\u00e9sum\u00e9 \u2014 Q1",
      sections: [{ paragraphs: ["Budget \u2192 \u20ac100"] }],
    });
    const text = pdfText(pdf);
    expect(text).toContain("R?sum? - Q1");
    expect(text).toContain("Budget -> ?100");
  });

  it("paginates long tables and repeats the header on each page", () => {
    const rows = Array.from({ length: 120 }, (_, index) => [`Row ${index + 1}`, index * 10]);
    const pdf = renderPdf({
      title: "Large report",
      sections: [
        {
          heading: "Rows",
          table: { columns: ["Label", "Value"], rows },
        },
      ],
    });
    const text = pdfText(pdf);
    expect(text).toMatch(/\/Count [2-9]/);
    expect(text).toContain("Row 1");
    expect(text).toContain("Row 120");
    expect(text.match(/Label/g)?.length ?? 0).toBeGreaterThan(1);
  });

  it("truncates long values in table cells and wraps metadata values", () => {
    const pdf = renderPdf({
      title: "Report",
      meta: [{ label: "Description", value: "A very long description ".repeat(8) }],
      sections: [
        {
          table: {
            columns: ["Name", "Status"],
            rows: [["x".repeat(120), "ACTIVE"]],
            widths: [2, 1],
          },
        },
      ],
    });
    const text = pdfText(pdf);
    expect(text).not.toContain("x".repeat(120));
    expect(text.match(/x{20}/g)?.length ?? 0).toBeGreaterThan(2);
    expect(text).toContain("very long description");
    expect(text).toContain("ACTIVE");
  });
});
