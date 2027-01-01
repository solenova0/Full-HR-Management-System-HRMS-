import { crc32, createZip } from "./zip-writer";

describe("zip writer", () => {
  it("matches the standard CRC32 test vector", () => {
    expect(crc32("123456789")).toBe(0xcbf43926);
    expect(crc32(Buffer.from("hello"))).toBe(0x3610a686);
  });

  it("creates a stored ZIP archive with local headers, central directory and EOCD", () => {
    const archive = createZip([
      { name: "a.txt", data: "hello" },
      { name: "nested/b.json", data: Buffer.from("{}") },
    ]);
    expect(archive.readUInt32LE(0)).toBe(0x04034b50);
    expect(archive.includes(Buffer.from("a.txt"))).toBe(true);
    expect(archive.includes(Buffer.from("nested/b.json"))).toBe(true);
    expect(archive.includes(Buffer.from("hello"))).toBe(true);
    const endOffset = archive.length - 22;
    expect(archive.readUInt32LE(endOffset)).toBe(0x06054b50);
    expect(archive.readUInt16LE(endOffset + 8)).toBe(2);
    expect(archive.readUInt16LE(endOffset + 10)).toBe(2);
    const centralOffset = archive.readUInt32LE(endOffset + 16);
    expect(archive.readUInt32LE(centralOffset)).toBe(0x02014b50);
  });

  it("returns an empty but valid archive for zero entries", () => {
    const archive = createZip([]);
    expect(archive.length).toBe(22);
    expect(archive.readUInt32LE(0)).toBe(0x06054b50);
    expect(archive.readUInt16LE(8)).toBe(0);
  });
});
