import { Module } from "@nestjs/common";
import { AuditController } from "./audit.controller";
import { AuditServiceQuery } from "./audit-query.service";

@Module({
  controllers: [AuditController],
  providers: [AuditServiceQuery],
  exports: [AuditServiceQuery],
})
export class AuditModule {}
