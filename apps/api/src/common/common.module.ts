import { Global, Module } from "@nestjs/common";
import { AccessService } from "./access.service";
import { AuditService } from "./audit.service";
import { CryptoService } from "./crypto.service";
import { MailService } from "./mail.service";
import { NumberSequenceService } from "./number-sequence.service";
import { OutboxService } from "./outbox.service";
import { StorageService } from "./storage/storage.service";

@Global()
@Module({
  providers: [
    AccessService,
    AuditService,
    CryptoService,
    MailService,
    NumberSequenceService,
    OutboxService,
    StorageService,
  ],
  exports: [
    AccessService,
    AuditService,
    CryptoService,
    MailService,
    NumberSequenceService,
    OutboxService,
    StorageService,
  ],
})
export class CommonModule {}
