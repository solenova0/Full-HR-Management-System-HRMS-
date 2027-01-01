import { PATH_METADATA } from "@nestjs/common/constants";
import { ANY_PERMISSIONS_KEY, PERMISSIONS_KEY } from "../decorators";
import { AccessController } from "../../modules/access/access.controller";
import { AttendanceController } from "../../modules/attendance/attendance.controller";
import { DocumentsController } from "../../modules/documents/documents.controller";
import { EmployeesController } from "../../modules/employees/employees.controller";
import { LeaveController } from "../../modules/leave/leave.controller";
import { NotificationsController } from "../../modules/notifications/notifications.controller";
import { OffboardingController } from "../../modules/offboarding/offboarding.controller";
import { OnboardingController } from "../../modules/onboarding/onboarding.controller";
import { OrganizationController } from "../../modules/organization/organization.controller";
import { PayrollController } from "../../modules/payroll/payroll.controller";
import { PerformanceController } from "../../modules/performance/performance.controller";
import { RecruitmentController } from "../../modules/recruitment/recruitment.controller";
import { ReportsController } from "../../modules/reports/reports.controller";
import { SettingsController } from "../../modules/settings/settings.controller";
import { TrainingController } from "../../modules/training/training.controller";

function metadata(target: object, key: string): { required?: string[]; any?: string[] } {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  const handler = descriptor?.value;
  return {
    required: handler ? Reflect.getMetadata(PERMISSIONS_KEY, handler) : undefined,
    any: handler ? Reflect.getMetadata(ANY_PERMISSIONS_KEY, handler) : undefined,
  };
}

function routeHandlers(controller: object): string[] {
  return Object.getOwnPropertyNames(controller)
    .filter((key) => key !== "constructor")
    .filter((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(controller, key);
      return Boolean(descriptor?.value && Reflect.getMetadata(PATH_METADATA, descriptor.value));
    });
}

describe("route permission metadata", () => {
  it.each(["checkIn", "checkOut", "list", "today", "summaries", "requestAdjustment", "listAdjustments"])(
    "protects attendance.%s with an attendance permission",
    (method) => {
      const { required, any } = metadata(AttendanceController.prototype, method);
      const permissions = [...(required ?? []), ...(any ?? [])];
      expect(permissions.length).toBeGreaterThan(0);
      expect(permissions.every((permission) => permission.startsWith("attendance:"))).toBe(true);
    },
  );

  it.each(["listTypes", "listPolicies", "balances", "listRequests", "getRequest", "cancelRequest"])(
    "protects leave.%s with a leave permission",
    (method) => {
      const { required, any } = metadata(LeaveController.prototype, method);
      const permissions = [...(required ?? []), ...(any ?? [])];
      expect(permissions.length).toBeGreaterThan(0);
      expect(permissions.every((permission) => permission.startsWith("leave:"))).toBe(true);
    },
  );

  const controllers: Array<[string, object, string[]]> = [
    ["attendance", AttendanceController.prototype, []],
    ["leave", LeaveController.prototype, []],
    ["employees", EmployeesController.prototype, ["me"]],
    ["payroll", PayrollController.prototype, []],
    ["documents", DocumentsController.prototype, []],
    ["reports", ReportsController.prototype, []],
    ["notifications", NotificationsController.prototype, []],
    ["settings", SettingsController.prototype, []],
    ["organization", OrganizationController.prototype, []],
    ["recruitment", RecruitmentController.prototype, []],
    ["performance", PerformanceController.prototype, []],
    ["training", TrainingController.prototype, []],
    ["onboarding", OnboardingController.prototype, []],
    ["offboarding", OffboardingController.prototype, []],
  ];

  it.each(controllers)(
    "declares at least one permission on every %s route handler",
    (_name, prototype, exempt) => {
      const handlers = routeHandlers(prototype);
      expect(handlers.length).toBeGreaterThan(0);
      for (const method of handlers) {
        if (exempt.includes(method)) continue;
        const { required, any } = metadata(prototype, method);
        const permissions = [...(required ?? []), ...(any ?? [])];
        expect({ method, permissions }).toEqual({
          method,
          permissions: expect.arrayContaining([expect.stringMatching(/^[a-z_]+:[a-z_]+$/)]),
        });
      }
    },
  );

  it("keeps authenticated self-service employee profile free of permission metadata", () => {
    const { required, any } = metadata(EmployeesController.prototype, "me");
    expect(required).toBeUndefined();
    expect(any).toBeUndefined();
  });

  it("protects member management in access with permissions", () => {
    for (const method of ["invite", "listInvitations", "revokeInvitation", "listMembers", "updateMember"]) {
      const { required } = metadata(AccessController.prototype, method);
      expect(required?.length ?? 0).toBeGreaterThan(0);
    }
  });
});
