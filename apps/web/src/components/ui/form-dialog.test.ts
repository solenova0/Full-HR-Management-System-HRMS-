import { describe, expect, it } from "vitest";
import { buildFormValues, extractFormPayload, type FieldDef } from "./form-dialog";

const fields: FieldDef[] = [
  { name: "title", label: "Title", type: "text" },
  { name: "salary", label: "Salary", type: "number" },
  { name: "startDate", label: "Start date", type: "date" },
  { name: "interviewAt", label: "Interview at", type: "datetime-local" },
  { name: "isActive", label: "Active", type: "checkbox" },
  { name: "notes", label: "Notes", type: "textarea" },
];

describe("form dialog helpers", () => {
  it("builds values for every declared field with sane defaults", () => {
    const values = buildFormValues(fields, {
      title: "Engineer",
      salary: 100000,
      startDate: "2026-03-01T00:00:00.000Z",
      interviewAt: "2026-03-02T10:30:00.000Z",
      isActive: 1,
      ignored: "extra",
      notes: null,
    });
    expect(values).toMatchObject({
      title: "Engineer",
      salary: "100000",
      startDate: "2026-03-01",
      isActive: true,
      notes: "",
    });
    expect(values.interviewAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(values).not.toHaveProperty("ignored");
    expect(buildFormValues(fields, null)).toMatchObject({ title: "", isActive: false });
  });

  it("extracts only declared fields, trims text and drops empty values", () => {
    const payload = extractFormPayload(fields, {
      title: "  Engineer  ",
      salary: "100000",
      startDate: "2026-03-01",
      interviewAt: "2026-03-02T10:30",
      isActive: false,
      notes: "",
      ignored: "drop me",
    });
    expect(payload).toEqual({
      title: "Engineer",
      salary: "100000",
      startDate: "2026-03-01",
      interviewAt: new Date("2026-03-02T10:30:00").toISOString(),
      isActive: false,
    });
  });

  it("omits checkbox fields only when explicitly absent and keeps false", () => {
    const payload = extractFormPayload(fields, { isActive: true });
    expect(payload).toEqual({ isActive: true });
    expect(extractFormPayload(fields, { isActive: 0 })).toEqual({ isActive: false });
    expect(extractFormPayload(fields, {})).toEqual({ isActive: false });
  });
});
