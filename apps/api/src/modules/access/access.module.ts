import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";
import { AccessController } from "./access.controller";
import { AccessService } from "./access.service";

@Module({
  imports: [AuthModule, SubscriptionsModule],
  controllers: [AccessController],
  providers: [AccessService],
})
export class AccessModule {}
