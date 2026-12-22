import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AuthUser } from "./decorators";
import { forbidden } from "./errors";

@Injectable()
export class AccessService {
  async visibleEmployeeIds(tx: Prisma.TransactionClient, user: AuthUser): Promise<string[] | null> {
    if (user.dataScope === "TENANT") return null;
    if (!user.employeeId) return [];
    if (user.dataScope === "SELF") return [user.employeeId];

    const employees = await tx.employee.findMany({
      where: { tenantId: user.tenantId, deletedAt: null },
      select: { id: true, managerEmployeeId: true, departmentId: true, locationId: true },
    });

    if (user.dataScope === "TEAM") {
      const children = new Map<string, string[]>();
      for (const employee of employees) {
        if (employee.managerEmployeeId) {
          const list = children.get(employee.managerEmployeeId) ?? [];
          list.push(employee.id);
          children.set(employee.managerEmployeeId, list);
        }
      }
      const visible = new Set<string>([user.employeeId]);
      const queue = [user.employeeId];
      while (queue.length > 0) {
        const current = queue.shift();
        if (!current) continue;
        for (const child of children.get(current) ?? []) {
          if (!visible.has(child)) {
            visible.add(child);
            queue.push(child);
          }
        }
      }
      return [...visible];
    }

    const self = employees.find((employee) => employee.id === user.employeeId);
    if (!self) return [user.employeeId];

    if (user.dataScope === "DEPARTMENT") {
      const departments = await tx.department.findMany({
        where: { tenantId: user.tenantId },
        select: { id: true, parentId: true },
      });
      const children = new Map<string, string[]>();
      for (const department of departments) {
        if (department.parentId) {
          const list = children.get(department.parentId) ?? [];
          list.push(department.id);
          children.set(department.parentId, list);
        }
      }
      const visibleDepartments = new Set<string>();
      if (self.departmentId) {
        const queue = [self.departmentId];
        while (queue.length > 0) {
          const current = queue.shift();
          if (!current || visibleDepartments.has(current)) continue;
          visibleDepartments.add(current);
          for (const child of children.get(current) ?? []) queue.push(child);
        }
      }
      return employees
        .filter((employee) => employee.departmentId && visibleDepartments.has(employee.departmentId))
        .map((employee) => employee.id);
    }

    if (user.dataScope === "LOCATION") {
      if (!self.locationId) return [user.employeeId];
      return employees.filter((employee) => employee.locationId === self.locationId).map((employee) => employee.id);
    }

    return [user.employeeId];
  }

  async assertVisible(tx: Prisma.TransactionClient, user: AuthUser, employeeId: string): Promise<void> {
    const ids = await this.visibleEmployeeIds(tx, user);
    if (ids !== null && !ids.includes(employeeId)) {
      throw forbidden("EMPLOYEE_OUT_OF_SCOPE", "This employee is outside your permitted data scope");
    }
  }

  async visibleEmployeeFilter(
    tx: Prisma.TransactionClient,
    user: AuthUser,
  ): Promise<{ id?: { in: string[] } }> {
    const ids = await this.visibleEmployeeIds(tx, user);
    return ids === null ? {} : { id: { in: ids } };
  }
}
