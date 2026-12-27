import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { ZodValidationPipe } from "nestjs-zod";
import { CommonModule } from "./common/common.module";
import { ProblemDetailsFilter } from "./common/filters/problem-details.filter";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { PermissionGuard } from "./common/guards/permission.guard";
import { RateLimitGuard } from "./common/guards/rate-limit.guard";
import { PrismaModule } from "./common/prisma/prisma.module";
import { RedisModule } from "./common/redis/redis.service";
import { ReferenceDataService } from "./common/reference-data.service";
import { AccessModule } from "./modules/access/access.module";
import { AttendanceModule } from "./modules/attendance/attendance.module";
import { AuditModule } from "./modules/audit/audit.module";
import { DocumentsModule } from "./modules/documents/documents.module";
import { EmployeesModule } from "./modules/employees/employees.module";
import { AuthModule } from "./modules/auth/auth.module";
import { HealthModule } from "./modules/health/health.module";
import { LeaveModule } from "./modules/leave/leave.module";
import { MetricsInterceptor } from "./modules/metrics/metrics.interceptor";
import { MetricsModule } from "./modules/metrics/metrics.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { OffboardingModule } from "./modules/offboarding/offboarding.module";
import { OnboardingModule } from "./modules/onboarding/onboarding.module";
import { OrganizationModule } from "./modules/organization/organization.module";
import { PayrollModule } from "./modules/payroll/payroll.module";
import { PerformanceModule } from "./modules/performance/performance.module";
import { RecruitmentModule } from "./modules/recruitment/recruitment.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { SettingsModule } from "./modules/settings/settings.module";
import { SubscriptionsModule } from "./modules/subscriptions/subscriptions.module";
import { TrainingModule } from "./modules/training/training.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: [".env", "../../.env"] }),
    PrismaModule,
    RedisModule,
    CommonModule,
    AuthModule,
    AccessModule,
    HealthModule,
    OrganizationModule,
    EmployeesModule,
    DocumentsModule,
    AttendanceModule,
    LeaveModule,
    PayrollModule,
    RecruitmentModule,
    OnboardingModule,
    OffboardingModule,
    PerformanceModule,
    TrainingModule,
    NotificationsModule,
    SettingsModule,
    SubscriptionsModule,
    ReportsModule,
    AuditModule,
    MetricsModule,
  ],
  providers: [
    ReferenceDataService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionGuard },
    { provide: APP_GUARD, useClass: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
    { provide: APP_PIPE, useFactory: () => new ZodValidationPipe() },
    { provide: APP_FILTER, useClass: ProblemDetailsFilter },
  ],
})
export class AppModule {}
