import { ANY_PERMISSIONS_KEY, PERMISSIONS_KEY } from "../decorators";
import { AttendanceController } from "../../modules/attendance/attendance.controller";
import { LeaveController } from "../../modules/leave/leave.controller";

function metadata(target: object, key: string): { required?: string[]; any?: string[] } {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  const handler = descriptor?.value;
  return {
    required: handler ? Reflect.getMetadata(PERMISSIONS_KEY, handler) : undefined,
    any: handler ? Reflect.getMetadata(ANY_PERMISSIONS_KEY, handler) : undefined,
  };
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
});
