import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { Readable } from "node:stream";

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: string;
  private readonly localDir: string;
  private s3: S3Client | null = null;
  private bucket: string;

  constructor(private readonly config: ConfigService) {
    this.driver = this.config.get<string>("STORAGE_DRIVER") ?? "local";
    this.localDir = resolve(this.config.get<string>("STORAGE_DIR") ?? join(process.cwd(), ".data", "documents"));
    this.bucket = this.config.get<string>("S3_BUCKET") ?? "hrms-documents";
    if (this.driver === "s3") {
      this.s3 = new S3Client({
        region: this.config.get<string>("S3_REGION") ?? "us-east-1",
        endpoint: this.config.get<string>("S3_ENDPOINT"),
        forcePathStyle: this.config.get<string>("S3_FORCE_PATH_STYLE") !== "false",
        credentials: {
          accessKeyId: this.config.get<string>("S3_ACCESS_KEY") ?? "",
          secretAccessKey: this.config.get<string>("S3_SECRET_KEY") ?? "",
        },
      });
    }
  }

  async onModuleInit(): Promise<void> {
    if (this.driver === "local") {
      await mkdir(this.localDir, { recursive: true });
    }
  }

  private safeLocalPath(key: string): string {
    const path = resolve(this.localDir, key);
    if (!path.startsWith(`${this.localDir}/`)) throw new Error("Invalid storage key");
    return path;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    if (this.s3) {
      await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
      return;
    }
    const path = this.safeLocalPath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }

  async get(key: string): Promise<Readable> {
    if (this.s3) {
      const result = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!result.Body) throw new Error("Stored object has no body");
      return result.Body as Readable;
    }
    return createReadStream(this.safeLocalPath(key));
  }

  async delete(key: string): Promise<void> {
    if (this.s3) {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
      return;
    }
    try {
      await unlink(this.safeLocalPath(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }

  isLocal(): boolean {
    return this.driver !== "s3";
  }
}
