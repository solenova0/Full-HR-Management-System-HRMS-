import {
  addDays,
  canonicalize,
  daysBetweenInclusive,
  eachDate,
  formatDateOnly,
  parseDateOnly,
  parseJsonSafe,
  redactSensitive,
  round2,
  sha256Hex,
  toCsv,
} from "./utils";

describe("common utils", () => {
  it("hashes strings deterministically with sha256", () => {
    expect(sha256Hex("hello")).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
    expect(sha256Hex("hello")).toBe(sha256Hex("hello"));
    expect(sha256Hex("hello")).not.toBe(sha256Hex("world"));
  });

  it("canonicalizes objects with sorted keys and stable undefined handling", () => {
    expect(canonicalize({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
    expect(canonicalize({ a: 1, b: undefined })).toBe('{"a":1}');
    expect(canonicalize([{ z: 1, a: 2 }])).toBe('[{"a":2,"z":1}]');
    expect(canonicalize(new Date("2026-01-02T03:04:05.000Z"))).toBe(
      '"2026-01-02T03:04:05.000Z"',
    );
  });

  it("redacts sensitive keys recursively without mutating input", () => {
    const input = {
      email: "user@example.test",
      password: "secret",
      nested: {
        tokenHash: "abc",
        keep: 1,
        list: [{ accountNumber: "123", ok: true }],
      },
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    };
    const output = redactSensitive(input);
    expect(output).toEqual({
      email: "user@example.test",
      nested: { keep: 1, list: [{ ok: true }] },
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });
    expect(input.password).toBe("secret");
  });

  it("handles date-only helpers", () => {
    const start = parseDateOnly("2026-03-01");
    expect(formatDateOnly(start)).toBe("2026-03-01");
    expect(formatDateOnly(addDays(start, 10))).toBe("2026-03-11");
    expect(daysBetweenInclusive(start, parseDateOnly("2026-03-04"))).toBe(4);
    expect(eachDate(start, parseDateOnly("2026-03-03")).map(formatDateOnly)).toEqual([
      "2026-03-01",
      "2026-03-02",
      "2026-03-03",
    ]);
  });

  it("serializes rows to CSV and escapes special characters", () => {
    expect(toCsv([])).toBe("");
    const csv = toCsv([
      { name: "Alice", note: "hello, world" },
      { name: 'Bob "B"', note: "line1\nline2" },
    ]);
    expect(csv).toBe(
      'name,note\nAlice,"hello, world"\n"Bob ""B""","line1\nline2"',
    );
  });

  it("rounds to two decimals and parses JSON safely", () => {
    expect(round2(1.005)).toBeCloseTo(1.01, 5);
    expect(round2(2.34567)).toBe(2.35);
    expect(parseJsonSafe<{ a: number }>('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonSafe("{bad")).toBeNull();
    expect(parseJsonSafe(undefined)).toBeNull();
  });
});
