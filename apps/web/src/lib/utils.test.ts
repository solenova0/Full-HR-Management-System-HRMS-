import { describe, expect, it } from "vitest";
import {
  cn,
  daysFromNow,
  formatCurrency,
  formatNumber,
  fullName,
  humanize,
  initials,
  statusTone,
  toDateInput,
  todayIso,
} from "./utils";

describe("web utils", () => {
  it("merges class names and resolves tailwind conflicts", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
    expect(cn("flex", false && "hidden", "gap-2")).toBe("flex gap-2");
  });

  it("humanizes status values and builds names", () => {
    expect(humanize("ACTIVE")).toBe("Active");
    expect(humanize("PAST_DUE")).toBe("Past Due");
    expect(humanize(null)).toBe("—");
    expect(initials("Elena", "Petrova")).toBe("EP");
    expect(initials(null, undefined)).toBe("?");
    expect(fullName({ firstName: "Elena", lastName: "Petrova" })).toBe("Elena Petrova");
    expect(fullName({ firstName: "", lastName: null })).toBe("—");
    expect(fullName(null)).toBe("—");
  });

  it("formats currencies and numbers with graceful fallbacks", () => {
    expect(formatCurrency(1234.5, "USD")).toBe(
      new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(1234.5),
    );
    expect(formatCurrency(null)).toBe("—");
    expect(formatCurrency("not-a-number")).toBe("not-a-number");
    expect(formatCurrency(10, "INVALID")).toBe("INVALID 10.00");
    expect(formatNumber(12345)).toBe(new Intl.NumberFormat().format(12345));
    expect(formatNumber("")).toBe("—");
  });

  it("returns tone classes for statuses", () => {
    expect(statusTone("ACTIVE")).toBe("success");
    expect(statusTone("pending")).toBe("warning");
    expect(statusTone("UNKNOWN")).toBe("outline");
    expect(statusTone("CLEAN")).toBe("success");
    expect(statusTone("INFECTED")).toBe("destructive");
    expect(statusTone("QUARANTINED")).toBe("destructive");
    expect(statusTone("SKIPPED")).toBe("warning");
    expect(statusTone(null)).toBe("outline");
  });

  it("handles date input helpers", () => {
    expect(toDateInput("2026-03-01T12:00:00.000Z")).toBe("2026-03-01");
    expect(toDateInput(null)).toBe("");
    expect(toDateInput("not-a-date")).toBe("");
    expect(todayIso()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(daysFromNow(0)).toBe(todayIso());
    expect(daysFromNow(5) > todayIso()).toBe(true);
  });
});
