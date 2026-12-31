import { Readable } from "node:stream";
import type { ConfigService } from "@nestjs/config";
import type { AccessService } from "../../common/access.service";
import type { AuditService } from "../../common/audit.service";
import type { CryptoService } from "../../common/crypto.service";
import type { AuthUser } from "../../common/decorators";
import type { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import type { StorageService } from "../../common/storage/storage.service";
import { DocumentsService } from "./documents.service";
import type { MalwareScannerService } from "./malware/malware-scanner.service";
import type { MalwareScanResult } from "./malware/heuristic-scanner";

const TENANT_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const DOC_ID = "11111111-1111-4111-8111-111111111111";

const user = {
  userId: USER_ID,
  tenantId: TENANT_ID,
  permissions: ["document:manage", "document:read", "document:download_any"],
  roles: [],
} as unknown as AuthUser;

const pdfFile = (content = "%PDF-1.7\n") =>
  ({
    originalname: "test.pdf",
    mimetype: "application/pdf",
    size: Buffer.byteLength(content),
    buffer: Buffer.from(content),
  }) as Express.Multer.File;

function setup(scanResult: MalwareScanResult, failClosed = true) {
  const created: Record<string, any>[] = [];
  const audits: Record<string, any>[] = [];
  const tx = {
    employee: { findUnique: jest.fn() },
    document: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(async ({ data }: { data: Record<string, any> }) => {
        created.push(data);
        return { ...data, version: 1, createdAt: new Date(), updatedAt: new Date() };
      }),
    },
    documentAccessLog: { create: jest.fn() },
  };
  const tenantPrisma = {
    run: jest.fn(async (_tenantId: string, callback: (client: typeof tx) => Promise<unknown>) => callback(tx)),
  };
  const storage = { put: jest.fn(), get: jest.fn(), delete: jest.fn() };
  const crypto = { newId: jest.fn(() => DOC_ID) };
  const audit = {
    record: jest.fn(async (_tx: unknown, entry: Record<string, any>) => {
      audits.push(entry);
    }),
  };
  const access = { visibleEmployeeIds: jest.fn() };
  const config = { get: jest.fn(() => undefined) };
  const malwareScanner = { scan: jest.fn(async () => scanResult), failClosed };
  const service = new DocumentsService(
    tenantPrisma as unknown as TenantPrismaService,
    storage as unknown as StorageService,
    crypto as unknown as CryptoService,
    audit as unknown as AuditService,
    access as unknown as AccessService,
    config as unknown as ConfigService,
    malwareScanner as unknown as MalwareScannerService,
  );
  return { service, tx, created, audits, storage, tenantPrisma, malwareScanner };
}

describe("DocumentsService malware scanning", () => {
  it("stores clean uploads with clean scan metadata", async () => {
    const { service, created, audits, storage } = setup({ status: "CLEAN" });
    const result = await service.upload(user, pdfFile(), { title: "Contract" });

    expect(storage.put).toHaveBeenCalledWith(
      `${TENANT_ID}/${DOC_ID}/v1-test.pdf`,
      expect.any(Buffer),
      "application/pdf",
    );
    expect(created[0]).toMatchObject({
      status: "ACTIVE",
      scanStatus: "CLEAN",
      scanDetail: null,
      scannedAt: expect.any(Date),
    });
    expect(audits[0].action).toBe("document.uploaded");
    expect(audits[0].after).toMatchObject({ status: "ACTIVE", scanStatus: "CLEAN" });
    expect(result).toMatchObject({ status: "ACTIVE", scanStatus: "CLEAN" });
    expect(result).not.toHaveProperty("storageKey");
  });

  it("stores infected uploads under the quarantine prefix and audits quarantine", async () => {
    const { service, created, audits, storage } = setup({
      status: "INFECTED",
      detail: "EICAR test signature detected",
    });
    const result = await service.upload(user, pdfFile(), { title: "Suspicious" });

    expect(storage.put).toHaveBeenCalledWith(
      `${TENANT_ID}/quarantine/${DOC_ID}/v1-test.pdf`,
      expect.any(Buffer),
      "application/pdf",
    );
    expect(created[0]).toMatchObject({
      status: "QUARANTINED",
      scanStatus: "INFECTED",
      scanDetail: "EICAR test signature detected",
      scannedAt: expect.any(Date),
    });
    expect(audits[0].action).toBe("document.quarantined");
    expect(audits[0].after).toMatchObject({ status: "QUARANTINED", scanStatus: "INFECTED" });
    expect(result).toMatchObject({ status: "QUARANTINED", scanStatus: "INFECTED" });
  });

  it("rejects failed scans when fail-closed mode is enabled", async () => {
    const { service, storage, tenantPrisma } = setup({ status: "FAILED", detail: "daemon down" }, true);
    await expect(service.upload(user, pdfFile(), { title: "Unscannable" })).rejects.toMatchObject({
      status: 422,
    });
    expect(storage.put).not.toHaveBeenCalled();
    expect(tenantPrisma.run).not.toHaveBeenCalled();
  });

  it("allows failed scans to proceed as ACTIVE when fail-open mode is enabled", async () => {
    const { service, created, audits, storage } = setup({ status: "FAILED", detail: "daemon down" }, false);
    const result = await service.upload(user, pdfFile(), { title: "Fail open" });

    expect(storage.put).toHaveBeenCalledWith(
      `${TENANT_ID}/${DOC_ID}/v1-test.pdf`,
      expect.any(Buffer),
      "application/pdf",
    );
    expect(created[0]).toMatchObject({ status: "ACTIVE", scanStatus: "FAILED", scanDetail: "daemon down" });
    expect(audits[0].action).toBe("document.uploaded");
    expect(result).toMatchObject({ scanStatus: "FAILED" });
  });

  it("blocks downloads of quarantined documents without writing an access log", async () => {
    const { service, tx, storage } = setup({ status: "CLEAN" });
    tx.document.findUnique.mockResolvedValue({
      id: DOC_ID,
      tenantId: TENANT_ID,
      employeeId: null,
      visibility: "TENANT",
      uploadedByUserId: "44444444-4444-4444-8444-444444444444",
      status: "QUARANTINED",
      storageKey: "quarantine-key",
      fileName: "bad.pdf",
      mimeType: "application/pdf",
    });
    await expect(service.download(user, DOC_ID)).rejects.toMatchObject({ status: 403 });
    expect(tx.documentAccessLog.create).not.toHaveBeenCalled();
    expect(storage.get).not.toHaveBeenCalled();
  });

  it("downloads clean documents and records the access log", async () => {
    const { service, tx, storage } = setup({ status: "CLEAN" });
    tx.document.findUnique.mockResolvedValue({
      id: DOC_ID,
      tenantId: TENANT_ID,
      employeeId: null,
      visibility: "TENANT",
      uploadedByUserId: "44444444-4444-4444-8444-444444444444",
      status: "ACTIVE",
      storageKey: "clean-key",
      fileName: "ok.pdf",
      mimeType: "application/pdf",
    });
    storage.get.mockResolvedValue(Readable.from([Buffer.from("%PDF-1.7")]));
    const result = await service.download(user, DOC_ID);
    expect(tx.documentAccessLog.create).toHaveBeenCalledWith({
      data: { tenantId: TENANT_ID, documentId: DOC_ID, userId: USER_ID, action: "DOWNLOAD" },
    });
    expect(result.body.toString()).toBe("%PDF-1.7");
  });
});
