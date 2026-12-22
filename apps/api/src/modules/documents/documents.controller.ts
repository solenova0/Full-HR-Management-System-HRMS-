import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from "@nestjs/swagger";
import { memoryStorage } from "multer";
import type { Response } from "express";
import { MAX_UPLOAD_BYTES } from "@hrms/config";
import { CurrentUser, RequirePermissions, type AuthUser } from "../../common/decorators";
import { DocumentListQueryDto, UpdateDocumentDto } from "../../common/dto";
import { DocumentsService } from "./documents.service";

@ApiTags("Documents")
@ApiBearerAuth()
@Controller("documents")
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @RequirePermissions("document:read")
  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: DocumentListQueryDto) {
    return this.documents.list(user, query);
  }

  @RequirePermissions("document:manage")
  @Post()
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({
    schema: {
      type: "object",
      properties: {
        file: { type: "string", format: "binary" },
        title: { type: "string" },
        category: { type: "string" },
        visibility: { type: "string" },
        employeeId: { type: "string", format: "uuid" },
        expiresAt: { type: "string", format: "date-time" },
      },
      required: ["file", "title"],
    },
  })
  @ApiOperation({ summary: "Upload a document" })
  async upload(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: Record<string, string | undefined>,
  ) {
    return { data: await this.documents.upload(user, file, body) };
  }

  @RequirePermissions("document:read")
  @Get(":id")
  async getOne(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.documents.getById(user, id) };
  }

  @RequirePermissions("document:manage")
  @Patch(":id")
  async update(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() body: UpdateDocumentDto,
  ) {
    return { data: await this.documents.update(user, id, body) };
  }

  @RequirePermissions("document:manage")
  @Delete(":id")
  async archive(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.documents.archive(user, id) };
  }

  @RequirePermissions("document:read")
  @Get(":id/download")
  @ApiOperation({ summary: "Download a document" })
  async download(
    @CurrentUser() user: AuthUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Res() res: Response,
  ) {
    const file = await this.documents.download(user, id);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Length", String(file.body.length));
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file.body);
  }

  @RequirePermissions("document:manage")
  @Get(":id/access-logs")
  async accessLogs(@CurrentUser() user: AuthUser, @Param("id", new ParseUUIDPipe()) id: string) {
    return { data: await this.documents.accessLogs(user, id) };
  }
}
