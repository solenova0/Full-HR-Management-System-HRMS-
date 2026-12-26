import { hasValidFileSignature } from "./file-validation";

describe("hasValidFileSignature", () => {
  it("accepts files whose magic bytes match the declared MIME type", () => {
    expect(hasValidFileSignature("application/pdf", Buffer.from("%PDF-1.7\n"))).toBe(true);
    expect(hasValidFileSignature("image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))).toBe(true);
    expect(hasValidFileSignature("image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(hasValidFileSignature("image/webp", Buffer.from("RIFF0000WEBP"))).toBe(true);
    expect(
      hasValidFileSignature(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00]),
      ),
    ).toBe(true);
    expect(hasValidFileSignature("text/plain", Buffer.from("hello"))).toBe(true);
    expect(hasValidFileSignature("text/csv", Buffer.from("a,b\n1,2\n"))).toBe(true);
  });

  it("rejects spoofed, truncated, unknown, and binary-disguised uploads", () => {
    expect(hasValidFileSignature("application/pdf", Buffer.from("not a pdf"))).toBe(false);
    expect(hasValidFileSignature("application/pdf", Buffer.from("%PDF"))).toBe(false);
    expect(hasValidFileSignature("image/png", Buffer.from("GIF89a"))).toBe(false);
    expect(hasValidFileSignature("image/jpeg", Buffer.alloc(0))).toBe(false);
    expect(hasValidFileSignature("image/webp", Buffer.from("RIFF0000WAVE"))).toBe(false);
    expect(
      hasValidFileSignature(
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        Buffer.from("<html>not a zip</html>"),
      ),
    ).toBe(false);
    expect(hasValidFileSignature("text/plain", Buffer.from([0x68, 0x69, 0x00]))).toBe(false);
    expect(hasValidFileSignature("application/x-executable", Buffer.from([0x7f, 0x45, 0x4c, 0x46]))).toBe(false);
  });
});
