import { localDateDaysAgo, localDateOnly, localDateString, safeTimeZone } from "./timezone";

describe("timezone helpers", () => {
  it("resolves calendar dates in the tenant timezone", () => {
    const instant = new Date("2026-12-27T02:30:00.000Z");
    expect(localDateString(instant, "UTC")).toBe("2026-12-27");
    expect(localDateString(instant, "America/Los_Angeles")).toBe("2026-12-26");
    expect(localDateString(instant, "Asia/Tokyo")).toBe("2026-12-27");
  });

  it("returns previous local dates", () => {
    const instant = new Date("2026-12-27T02:30:00.000Z");
    expect(localDateDaysAgo(instant, "America/Los_Angeles", 1)).toEqual(new Date(Date.UTC(2026, 11, 25)));
    expect(localDateOnly(instant, "UTC")).toEqual(new Date(Date.UTC(2026, 11, 27)));
  });

  it("falls back to UTC for invalid timezones", () => {
    expect(safeTimeZone("Not/AZone")).toBe("UTC");
    expect(safeTimeZone(null)).toBe("UTC");
  });
});
