import { OnboardingService } from "./onboarding.service";

const employee = {
  id: "11111111-1111-4111-8111-111111111111",
  departmentId: "22222222-2222-4222-8222-222222222222",
  hireDate: new Date("2027-01-15T00:00:00.000Z"),
};

function makeService() {
  const tx = {
    onboardingTemplate: {
      findMany: jest.fn().mockResolvedValue([
        { id: "tpl-generic", departmentId: null },
        { id: "tpl-dept", departmentId: employee.departmentId },
      ]),
    },
    onboardingInstance: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        id: "onb-1",
        employeeId: employee.id,
        templateId: "tpl-dept",
        startDate: employee.hireDate,
        status: "PENDING",
      }),
    },
    onboardingTemplateTask: {
      findMany: jest.fn().mockResolvedValue([
        { title: "Sign contract", description: "Contract", category: "DOCUMENT", dueOffsetDays: 0, assigneeRole: "HR", sortOrder: 1 },
        { title: "Laptop", description: null, category: "EQUIPMENT", dueOffsetDays: 3, assigneeRole: "IT", sortOrder: 2 },
      ]),
    },
    onboardingTask: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const outbox = { emit: jest.fn().mockResolvedValue(undefined) };
  const service = new OnboardingService({} as never, audit as never, {} as never, outbox as never);
  return { service, tx, audit, outbox };
}

describe("OnboardingService.autoCreateInstance", () => {
  it("provisions the department template and its tasks for a new hire", async () => {
    const { service, tx, audit, outbox } = makeService();
    const result = await service.autoCreateInstance(tx as never, "tenant-1", employee, "employee.create");

    expect(tx.onboardingTemplate.findMany).toHaveBeenCalledWith({
      where: { tenantId: "tenant-1", isActive: true },
      orderBy: { createdAt: "asc" },
    });
    expect(tx.onboardingInstance.create).toHaveBeenCalledWith({
      data: {
        tenantId: "tenant-1",
        employeeId: employee.id,
        templateId: "tpl-dept",
        startDate: employee.hireDate,
        status: "PENDING",
      },
    });
    expect(tx.onboardingTask.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          onboardingId: "onb-1",
          title: "Sign contract",
          dueDate: new Date("2027-01-15T00:00:00.000Z"),
        }),
        expect.objectContaining({
          onboardingId: "onb-1",
          title: "Laptop",
          dueDate: new Date("2027-01-18T00:00:00.000Z"),
        }),
      ],
    });
    expect(result).toMatchObject({ id: "onb-1", templateId: "tpl-dept", taskCount: 2, status: "PENDING" });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: "onboarding.created",
        after: expect.objectContaining({ source: "employee.create", taskCount: 2, startDate: "2027-01-15" }),
      }),
    );
    expect(outbox.emit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ eventType: "onboarding.started", payload: expect.objectContaining({ taskCount: 2 }) }),
    );
  });

  it("falls back to a generic active template", async () => {
    const { service, tx } = makeService();
    tx.onboardingTemplate.findMany.mockResolvedValue([{ id: "tpl-generic", departmentId: null }]);
    tx.onboardingInstance.create.mockResolvedValue({
      id: "onb-2",
      employeeId: employee.id,
      templateId: "tpl-generic",
      startDate: employee.hireDate,
      status: "PENDING",
    });
    const result = await service.autoCreateInstance(tx as never, "tenant-1", employee, "recruitment.hire");
    expect(result?.templateId).toBe("tpl-generic");
    expect(tx.onboardingTemplateTask.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: "tenant-1", templateId: "tpl-generic" } }),
    );
  });

  it("skips provisioning when no active template exists", async () => {
    const { service, tx, audit } = makeService();
    tx.onboardingTemplate.findMany.mockResolvedValue([]);
    const result = await service.autoCreateInstance(tx as never, "tenant-1", employee, "employee.create");
    expect(result).toBeNull();
    expect(tx.onboardingInstance.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it("skips provisioning when the employee already has an active onboarding", async () => {
    const { service, tx } = makeService();
    tx.onboardingInstance.findFirst.mockResolvedValue({ id: "existing" });
    const result = await service.autoCreateInstance(tx as never, "tenant-1", employee, "employee.create");
    expect(result).toBeNull();
    expect(tx.onboardingInstance.create).not.toHaveBeenCalled();
  });
});
