import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { ALLOWED_DOCUMENT_MIME_TYPES, MALWARE_SCAN_DETAIL_MAX_LENGTH, MAX_UPLOAD_BYTES } from "@hrms/config";
import { hasValidFileSignature } from "./file-validation";
import { AccessService } from "../../common/access.service";
import { AuditService } from "../../common/audit.service";
import { CryptoService } from "../../common/crypto.service";
import type { AuthUser } from "../../common/decorators";
import { documentCategories, documentVisibilities } from "@hrms/contracts";
import type { DocumentListQueryDto, UpdateDocumentDto } from "../../common/dto";
import { badRequest, forbidden, notFound, unprocessable } from "../../common/errors";
import { pageArgs, paginated } from "../../common/pagination";
import { TenantPrismaService } from "../../common/prisma/tenant-prisma.service";
import { StorageService } from "../../common/storage/storage.service";
import { sha256Hex } from "../../common/utils";
import { MalwareScannerService } from "./malware/malware-scanner.service";

const createDocumentFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  category: z.enum(documentCategories).optional(),
  visibility: z.enum(documentVisibilities).optional(),
  employeeId: z.uuid().optional(),
  expiresAt: z.iso.datetime({ offset: true }).optional(),
});

function isEmptyField(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}

@Injectable()
export class DocumentsService {
  constructor(
    private readonly tenantPrisma: TenantPrismaService,
    private readonly storage: StorageService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly access: AccessService,
    private readonly config: ConfigService,
    private readonly malwareScanner: MalwareScannerService,
  ) {}

  private canSeeAll(user: AuthUser): boolean {
    return user.permissions.includes("document:manage") || user.permissions.includes("document:download_any");
  }

  private async assertCanAccess(
    tx: Prisma.TransactionClient,
    user: AuthUser,
    document: {
      id: string;
      employeeId: string | null;
      visibility: string;
      uploadedByUserId: string;
      status: string;
    },
    action: "read" | "manage",
  ): Promise<void> {
    if (this.canSeeAll(user)) return;
    if (action === "manage") throw forbidden("MISSING_PERMISSION", "Document management permission required");
    if (document.uploadedByUserId === user.userId) return;
    if (document.visibility === "TENANT") return;
    if (document.employeeId === user.employeeId) return;
    if (document.visibility === "HR") {
      if (user.roles.some((role) => ["owner", "admin", "hr_manager"].includes(role.slug))) return;
      throw forbidden("DOCUMENT_FORBIDDEN", "You do not have access to this document");
    }
    if (document.visibility === "MANAGERS" && document.employeeId) {
      const visible = await this.access.visibleEmployeeIds(tx, user);
      if (visible !== null && visible.includes(document.employeeId)) return;
    }
    throw forbidden("DOCUMENT_FORBIDDEN", "You do not have access to this document");
  }

  async list(user: AuthUser, query: DocumentListQueryDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const { skip, take, page, pageSize } = pageArgs(query);
      const and: Prisma.DocumentWhereInput[] = [{ tenantId: user.tenantId, deletedAt: null }];
      if (query.employeeId) and.push({ employeeId: query.employeeId });
      if (query.category) and.push({ category: query.category as never });
      if (query.visibility) and.push({ visibility: query.visibility as never });
      if (query.status) and.push({ status: query.status as never });
      if (query.scanStatus) and.push({ scanStatus: query.scanStatus as never });
      if (query.search) {
        and.push({
          OR: [
            { title: { contains: query.search, mode: "insensitive" } },
            { fileName: { contains: query.search, mode: "insensitive" } },
          ],
        });
      }
      if (!this.canSeeAll(user)) {
        const visible = await this.access.visibleEmployeeIds(tx, user);
        const filters: Prisma.DocumentWhereInput[] = [
          { uploadedByUserId: user.userId },
          { visibility: "TENANT" },
        ];
        if (visible !== null && visible.length > 0) {
          filters.push({
            employeeId: { in: visible },
            visibility: { in: ["PRIVATE", "MANAGERS", "HR", "TENANT"] },
          });
        }
        if (user.employeeId) filters.push({ employeeId: user.employeeId });
        and.push({ OR: filters });
      }
      const where: Prisma.DocumentWhereInput = { AND: and };
      const [rows, total] = await Promise.all([
        tx.document.findMany({ where, orderBy: { createdAt: "desc" }, skip, take }),
        tx.document.count({ where }),
      ]);
      return paginated(
        rows.map((row) => ({
          id: row.id,
          employeeId: row.employeeId,
          title: row.title,
          category: row.category,
          visibility: row.visibility,
          fileName: row.fileName,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
          version: row.version,
          status: row.status,
          scanStatus: row.scanStatus,
          scanDetail: row.scanDetail,
          scannedAt: row.scannedAt,
          expiresAt: row.expiresAt,
          uploadedByUserId: row.uploadedByUserId,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        })),
        total,
        page,
        pageSize,
      );
    });
  }

  async getById(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const document = await tx.document.findUnique({ where: { id } });
      if (!document || document.tenantId !== user.tenantId || document.deletedAt) {
        throw notFound("DOCUMENT_NOT_FOUND", "Document not found");
      }
      await this.assertCanAccess(tx, user, document, "read");
      await tx.documentAccessLog.create({
        data: { tenantId: user.tenantId, documentId: document.id, userId: user.userId, action: "VIEW" },
      });
      const { storageKey: _storageKey, ...safe } = document;
      return safe;
    });
  }

  async upload(
    user: AuthUser,
    file: Express.Multer.File | undefined,
    rawFields: Record<string, unknown>,
  ) {
    if (!file) throw badRequest("FILE_REQUIRED", "A file is required");
    if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(file.mimetype as (typeof ALLOWED_DOCUMENT_MIME_TYPES)[number])) {
      throw badRequest("UNSUPPORTED_FILE_TYPE", "This file type is not allowed");
    }
    const maxBytes = Number(this.config.get<string>("MAX_UPLOAD_BYTES") ?? MAX_UPLOAD_BYTES);
    if (file.size > maxBytes) throw badRequest("FILE_TOO_LARGE", "The uploaded file exceeds the maximum size");
    if (!hasValidFileSignature(file.mimetype, file.buffer)) {
      throw badRequest("FILE_SIGNATURE_INVALID", "File content does not match the declared file type");
    }
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rawFields)) {
      if (!isEmptyField(value)) cleaned[key] = value;
    }
    const parsed = createDocumentFieldsSchema.safeParse(cleaned);
    if (!parsed.success) {
      const errors: Record<string, string[]> = {};
      for (const issue of parsed.error.issues) {
        const path = issue.path.join(".") || "_root";
        (errors[path] ??= []).push(issue.message);
      }
      throw badRequest("VALIDATION_ERROR", "Invalid document metadata", errors);
    }
    const input = parsed.data;
    const scan = await this.malwareScanner.scan(file.buffer, {
      fileName: file.originalname,
      mimeType: file.mimetype,
    });
    if (scan.status === "FAILED" && this.malwareScanner.failClosed) {
      throw unprocessable("MALWARE_SCAN_FAILED", "The uploaded file could not be scanned");
    }
    const quarantined = scan.status === "INFECTED";
    const docId = this.crypto.newId();
    const safeName = file.originalname.replace(/[^A-Za-z0-9._-]/g, "_").slice(-120) || "document";
    const storageKey = quarantined
      ? `${user.tenantId}/quarantine/${docId}/v1-${safeName}`
      : `${user.tenantId}/${docId}/v1-${safeName}`;
    const checksum = sha256Hex(file.buffer.toString("base64"));
    const scanDetail = scan.detail ? scan.detail.slice(0, MALWARE_SCAN_DETAIL_MAX_LENGTH) : null;
    const scannedAt = new Date();

    await this.storage.put(storageKey, file.buffer, file.mimetype);
    try {
      return await this.tenantPrisma.run(user.tenantId, async (tx) => {
        if (input.employeeId) {
          const employee = await tx.employee.findUnique({ where: { id: input.employeeId } });
          if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
            throw badRequest("INVALID_EMPLOYEE", "Employee not found");
          }
        }
        const document = await tx.document.create({
          data: {
            id: docId,
            tenantId: user.tenantId,
            employeeId: input.employeeId ?? null,
            title: input.title,
            category: (input.category ?? "OTHER") as never,
            visibility: (input.visibility ?? "PRIVATE") as never,
            fileName: file.originalname.slice(0, 255),
            storageKey,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            checksum,
            status: (quarantined ? "QUARANTINED" : "ACTIVE") as never,
            scanStatus: scan.status as never,
            scanDetail,
            scannedAt,
            uploadedByUserId: user.userId,
            expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
          },
        });
        await this.audit.record(tx, {
          tenantId: user.tenantId,
          action: quarantined ? "document.quarantined" : "document.uploaded",
          entityType: "Document",
          entityId: document.id,
          after: {
            title: document.title,
            category: document.category,
            visibility: document.visibility,
            employeeId: document.employeeId,
            fileName: document.fileName,
            sizeBytes: document.sizeBytes,
            checksum,
            status: document.status,
            scanStatus: document.scanStatus,
            scanDetail: document.scanDetail,
          },
        });
        const { storageKey: _storageKey, ...safe } = document;
        return safe;
      });
    } catch (error) {
      await this.storage.delete(storageKey);
      throw error;
    }
  }

  async update(user: AuthUser, id: string, input: UpdateDocumentDto) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.document.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId || existing.deletedAt) {
        throw notFound("DOCUMENT_NOT_FOUND", "Document not found");
      }
      await this.assertCanAccess(tx, user, existing, "manage");
      if (input.employeeId) {
        const employee = await tx.employee.findUnique({ where: { id: input.employeeId } });
        if (!employee || employee.tenantId !== user.tenantId || employee.deletedAt) {
          throw badRequest("INVALID_EMPLOYEE", "Employee not found");
        }
      }
      const updated = await tx.document.update({
        where: { id },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.category !== undefined ? { category: input.category as never } : {}),
          ...(input.visibility !== undefined ? { visibility: input.visibility as never } : {}),
          ...(input.employeeId !== undefined ? { employeeId: input.employeeId } : {}),
          ...(input.expiresAt !== undefined ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null } : {}),
        },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "document.updated",
        entityType: "Document",
        entityId: id,
        before: {
          title: existing.title,
          category: existing.category,
          visibility: existing.visibility,
          employeeId: existing.employeeId,
          expiresAt: existing.expiresAt,
        },
        after: {
          title: updated.title,
          category: updated.category,
          visibility: updated.visibility,
          employeeId: updated.employeeId,
          expiresAt: updated.expiresAt,
        },
      });
      const { storageKey: _storageKey, ...safe } = updated;
      return safe;
    });
  }

  async archive(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const existing = await tx.document.findUnique({ where: { id } });
      if (!existing || existing.tenantId !== user.tenantId || existing.deletedAt) {
        throw notFound("DOCUMENT_NOT_FOUND", "Document not found");
      }
      await this.assertCanAccess(tx, user, existing, "manage");
      const updated = await tx.document.update({
        where: { id },
        data: { status: "ARCHIVED", deletedAt: new Date() },
      });
      await this.audit.record(tx, {
        tenantId: user.tenantId,
        action: "document.archived",
        entityType: "Document",
        entityId: id,
        before: { title: existing.title, status: existing.status },
        after: { status: updated.status },
      });
      return { archived: true };
    });
  }

  async download(user: AuthUser, id: string) {
    const result = await this.tenantPrisma.run(user.tenantId, async (tx) => {
      const document = await tx.document.findUnique({ where: { id } });
      if (!document || document.tenantId !== user.tenantId || document.deletedAt) {
        throw notFound("DOCUMENT_NOT_FOUND", "Document not found");
      }
      await this.assertCanAccess(tx, user, document, "read");
      if (document.status === "QUARANTINED") {
        throw forbidden("DOCUMENT_QUARANTINED", "Quarantined documents cannot be downloaded");
      }
      await tx.documentAccessLog.create({
        data: { tenantId: user.tenantId, documentId: document.id, userId: user.userId, action: "DOWNLOAD" },
      });
      return document;
    });
    const stream = await this.storage.get(result.storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
    return { fileName: result.fileName, mimeType: result.mimeType, body: Buffer.concat(chunks) };
  }

  async accessLogs(user: AuthUser, id: string) {
    return this.tenantPrisma.run(user.tenantId, async (tx) => {
      const document = await tx.document.findUnique({ where: { id } });
      if (!document || document.tenantId !== user.tenantId) throw notFound("DOCUMENT_NOT_FOUND", "Document not found");
      await this.assertCanAccess(tx, user, document, "manage");
      return tx.documentAccessLog.findMany({ where: { documentId: id }, orderBy: { createdAt: "desc" }, take: 100 });
    });
  }
}
