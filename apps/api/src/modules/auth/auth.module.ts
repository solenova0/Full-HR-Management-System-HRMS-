import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { BootstrapService } from "./bootstrap.service";
import { MfaService } from "./mfa.service";
import { SessionService } from "./session.service";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";

@Module({
  imports: [
    SubscriptionsModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>("JWT_ACCESS_SECRET"),
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, SessionService, BootstrapService, MfaService],
  exports: [AuthService, SessionService, BootstrapService, MfaService],
})
export class AuthModule {}
