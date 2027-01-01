import { buildXlsxWorkbook } from "./xlsx-writer";

describe("buildXlsxWorkbook", () => {
  it("creates workbook, sheets, styles and relationship XML entries", () => {
    const buffer = buildXlsxWorkbook({
      sheets: [
        {
          name: "Headcount/Q1",
          columns: ["Department", "Headcount", "Active"],
          rows: [
            ["Engineering & Ops <EU>", 12, true],
            ["Sales", 4, false],
          ],
        },
        {
          name: "Headcount/Q1",
          columns: ["Metric", "Value"],
          rows: [["total", 16]],
        },
      ],
    });
    const archive = buffer.toString("latin1");
    expect(buffer.readUInt32LE(0)).toBe(0x04034b50);
    expect(archive).toContain("[Content_Types].xml");
    expect(archive).toContain("xl/workbook.xml");
    expect(archive).toContain("xl/styles.xml");
    expect(archive).toContain("xl/worksheets/sheet1.xml");
    expect(archive).toContain("xl/worksheets/sheet2.xml");
    expect(archive).toContain('name="Headcount Q1"');
    expect(archive).toContain('name="Headcount Q1 (2)"');
    expect(archive).toContain("Engineering &amp; Ops &lt;EU&gt;");
    expect(archive).toContain('<c r="B2" t="n"><v>12</v></c>');
    expect(archive).toContain('<c r="C2" t="b"><v>1</v></c>');
    expect(archive).toContain('<c r="C3" t="b"><v>0</v></c>');
    expect(archive).toContain(' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"');
  });

  it("encodes date cells as inline ISO strings and preserves whitespace", () => {
    const buffer = buildXlsxWorkbook({
      sheets: [
        {
          name: "Data",
          columns: ["When", "Note", "Blank"],
          rows: [[new Date("2026-12-31T12:00:00.000Z"), " padded ", null]],
        },
      ],
    });
    const archive = buffer.toString("latin1");
    expect(archive).toContain("2026-12-31T12:00:00.000Z");
    expect(archive).toContain('xml:space="preserve"> padded </t>');
    expect(archive).toContain('<c r="C2"/>');
  });

  it("falls back to a default sheet when none are supplied", () => {
    const archive = buildXlsxWorkbook({ sheets: [] }).toString("latin1");
    expect(archive).toContain('name="Sheet1"');
    expect(archive).toContain("xl/worksheets/sheet1.xml");
  });

  it("strips invalid XML control characters and escapes XML entities", () => {
    const archive = buildXlsxWorkbook({
      sheets: [
        {
          name: "Escapes",
          columns: ["A&B", "\"quote\""],
          rows: [["<tag>\u0001", "it's"]],
        },
      ],
    }).toString("latin1");
    expect(archive).toContain("A&amp;B");
    expect(archive).toContain("&lt;tag&gt;");
    expect(archive).toContain("it&apos;s");
    expect(archive).toContain("<is><t>&lt;tag&gt;</t></is>");
  });
});
