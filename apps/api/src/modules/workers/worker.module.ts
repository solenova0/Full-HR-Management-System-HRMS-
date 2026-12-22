import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { CommonModule } from "../../common/common.module";
import { PrismaModule } from "../../common/prisma/prisma.module";
import { RedisModule } from "../../common/redis/redis.service";
import { EmailProcessorService } from "./email-processor.service";
import { EventProcessorService } from "./event-processor.service";
import { OutboxRelayService } from "./outbox-relay.service";
import { QueueProducerService } from "./queue-producer.service";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env", "../../.env"] }),
    PrismaModule,
    RedisModule,
    CommonModule,
  ],
  providers: [QueueProducerService, OutboxRelayService, EmailProcessorService, EventProcessorService],
  exports: [OutboxRelayService, QueueProducerService],
})
export class WorkerModule {}
