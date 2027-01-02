import type { AuthUser } from "../../common/decorators";
import { OrganizationService } from "./organization.service";

const user: AuthUser = {
  userId: "11111111-1111-4111-8111-111111111111",
  tenantId: "22222222-2222-4222-8222-222222222222",
  membershipId: "33333333-3333-4333-8333-333333333333",
  sessionId: "44444444-4444-4444-8444-444444444444",
  email: "hr@example.com",
  firstName: "Hana",
  lastName: "Reyes",
  roles: [],
  permissions: ["organization:manage"],
  dataScope: "TENANT",
  employeeId: null,
};

const position = {
  id: "pos-1",
  tenantId: user.tenantId,
  title: "Engineer",
  code: "ENG",
  departmentId: "dept-1",
  grade: "L4",
  description: null,
};
const schedule = {
  id: "schedule-1",
  tenantId: user.tenantId,
  name: "Standard",
  code: "STD",
  timezone: "UTC",
  weeklyHours: 40,
  isDefault: false,
};
const scheduleDay = {
  id: "day-1",
  tenantId: user.tenantId,
  scheduleId: schedule.id,
  dayOfWeek: 1,
  isWorkingDay: true,
  startTime: "09:00",
  endTime: "17:00",
  breakMinutes: 60,
};
const holiday = {
  id: "holiday-1",
  tenantId: user.tenantId,
  name: "New Year",
  date: new Date("2027-01-01T00:00:00.000Z"),
  locationId: null,
  recurring: true,
};

function makeHarness(options: {
  position?: unknown;
  positionDuplicate?: unknown;
  schedule?: unknown;
  scheduleDuplicate?: unknown;
  holiday?: unknown;
  location?: unknown;
  days?: unknown[];
  scheduleEmployeeCount?: number;
} = {}) {
  const tx = {
    position: {
      findMany: jest.fn().mockResolvedValue([position]),
      count: jest.fn().mockResolvedValue(1),
      findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id?: string; tenantId_code?: unknown } }) => {
        if (where.tenantId_code) return options.positionDuplicate ?? null;
        if (where.id === position.id) return options.position === undefined ? position : options.position;
        return null;
      }),
      create: jest.fn().mockResolvedValue(position),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...position, ...data })),
      delete: jest.fn().mockResolvedValue(position),
    },
    department: {
      findUnique: jest.fn().mockResolvedValue({ id: "dept-1", tenantId: user.tenantId }),
    },
    employee: { count: jest.fn().mockResolvedValue(options.scheduleEmployeeCount ?? 0) },
    workSchedule: {
      findMany: jest.fn().mockResolvedValue([schedule]),
      findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id?: string; tenantId_code?: unknown } }) => {
        if (where.tenantId_code) return options.scheduleDuplicate ?? null;
        if (where.id === schedule.id) return options.schedule === undefined ? schedule : options.schedule;
        return null;
      }),
      create: jest.fn().mockResolvedValue(schedule),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...schedule, ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      delete: jest.fn().mockResolvedValue(schedule),
    },
    workScheduleDay: {
      findMany: jest.fn().mockResolvedValue(options.days ?? [scheduleDay]),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    holiday: {
      findMany: jest.fn().mockResolvedValue([holiday]),
      count: jest.fn().mockResolvedValue(1),
      findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id: string } }) => {
        if (where.id !== holiday.id) return null;
        return options.holiday === undefined ? holiday : options.holiday;
      }),
      create: jest.fn().mockResolvedValue(holiday),
      update: jest.fn().mockImplementation(async ({ data }) => ({ ...holiday, ...data })),
      delete: jest.fn().mockResolvedValue(holiday),
    },
    location: {
      findUnique: jest.fn().mockImplementation(async ({ where }: { where: { id: string } }) => {
        if (where.id === "loc-missing") return null;
        if (where.id === "loc-other") return { id: "loc-other", tenantId: "other" };
        return { id: where.id, tenantId: user.tenantId };
      }),
    },
  };
  const tenantPrisma = { run: jest.fn((_tenantId: string, callback: (client: typeof tx) => unknown) => callback(tx)) };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new OrganizationService(tenantPrisma as never, audit as never);
  return { service, tx, audit };
}

const week = [
  { dayOfWeek: 1, isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 },
  { dayOfWeek: 2, isWorkingDay: true, startTime: "09:00", endTime: "17:00", breakMinutes: 60 },
];

describe("OrganizationService positions and calendars", () => {
  it("lists positions with department and search filters", async () => {
    const { service, tx } = makeHarness();
    const result = await service.listPositions(user, { departmentId: "dept-1", search: "eng", page: 1, pageSize: 5, sortOrder: "asc" });
    expect(tx.position.findMany).toHaveBeenCalledWith({
      where: {
        tenantId: user.tenantId,
        departmentId: "dept-1",
        OR: [
          { title: { contains: "eng", mode: "insensitive" } },
          { code: { contains: "eng", mode: "insensitive" } },
        ],
      },
      orderBy: { title: "asc" },
      skip: 0,
      take: 5,
    });
    expect(result.meta).toMatchObject({ page: 1, pageSize: 5, total: 1 });
  });

  it("creates and updates positions with validation and audit", async () => {
    const { service, tx, audit } = makeHarness();
    await service.createPosition(user, { title: "Engineer", code: "eng", departmentId: "dept-1" });
    expect(tx.position.create).toHaveBeenCalledWith({ data: expect.objectContaining({ code: "ENG", tenantId: user.tenantId }) });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "position.created" }));

    await service.updatePosition(user, position.id, { title: "Senior Engineer", code: "eng" });
    expect(tx.position.update).toHaveBeenCalledWith({ where: { id: position.id }, data: { title: "Senior Engineer", code: "ENG" } });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "position.updated" }));

    const duplicate = makeHarness({ positionDuplicate: position });
    await expect(duplicate.service.createPosition(user, { title: "Other", code: "eng" })).rejects.toMatchObject({
      status: 409,
      response: { code: "POSITION_CODE_TAKEN" },
    });

    const invalidDepartment = makeHarness();
    invalidDepartment.tx.department.findUnique.mockResolvedValueOnce({ id: "dept-1", tenantId: "other" });
    await expect(invalidDepartment.service.createPosition(user, { title: "X", code: "x", departmentId: "dept-1" })).rejects.toMatchObject({
      status: 400,
      response: { code: "INVALID_DEPARTMENT" },
    });
  });

  it("guards position deletion and returns not found for missing positions", async () => {
    const inUse = makeHarness();
    inUse.tx.employee.count.mockResolvedValueOnce(2);
    await expect(inUse.service.deletePosition(user, position.id)).rejects.toMatchObject({
      status: 409,
      response: { code: "POSITION_IN_USE" },
    });

    const empty = makeHarness();
    await expect(empty.service.deletePosition(user, position.id)).resolves.toEqual({ deleted: true });
    expect(empty.tx.position.delete).toHaveBeenCalledWith({ where: { id: position.id } });
    expect(empty.audit.record).toHaveBeenCalledWith(empty.tx, expect.objectContaining({ action: "position.deleted" }));

    const missing = makeHarness({ position: null });
    await expect(missing.service.updatePosition(user, position.id, { title: "X" })).rejects.toMatchObject({
      status: 404,
      response: { code: "POSITION_NOT_FOUND" },
    });
  });

  it("lists schedules with their weekly days", async () => {
    const { service, tx } = makeHarness({ days: [scheduleDay, { ...scheduleDay, id: "day-2", scheduleId: "schedule-2" }] });
    const result = await service.listSchedules(user);
    expect(tx.workSchedule.findMany).toHaveBeenCalledWith({
      where: { tenantId: user.tenantId },
      orderBy: [{ isDefault: "desc" }, { name: "asc" }],
    });
    expect(result).toEqual([expect.objectContaining({ id: schedule.id, days: [scheduleDay] })]);
  });

  it("creates schedules, rejects duplicate days/codes, and clears previous defaults", async () => {
    const { service, tx, audit } = makeHarness();
    const input = { name: "Standard", code: "std", timezone: "UTC", weeklyHours: 40, isDefault: true, days: week };

    const result = await service.createSchedule(user, input);
    expect(tx.workSchedule.updateMany).toHaveBeenCalledWith({
      where: { tenantId: user.tenantId, isDefault: true },
      data: { isDefault: false },
    });
    expect(tx.workSchedule.create).toHaveBeenCalledWith({
      data: { tenantId: user.tenantId, name: "Standard", code: "STD", timezone: "UTC", weeklyHours: 40, isDefault: true },
    });
    expect(tx.workScheduleDay.createMany).toHaveBeenCalledWith({
      data: week.map((day) => ({ ...day, tenantId: user.tenantId, scheduleId: schedule.id })),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "schedule.created" }));
    expect(result).toMatchObject({ id: schedule.id, days: [scheduleDay] });

    const duplicateDay = makeHarness();
    await expect(duplicateDay.service.createSchedule(user, { ...input, days: [week[0]!, week[0]!] })).rejects.toMatchObject({
      status: 400,
      response: { code: "DUPLICATE_DAY" },
    });

    const duplicateCode = makeHarness({ scheduleDuplicate: schedule });
    await expect(duplicateCode.service.createSchedule(user, input)).rejects.toMatchObject({
      status: 409,
      response: { code: "SCHEDULE_CODE_TAKEN" },
    });
  });

  it("updates schedules by replacing days and promoting a default", async () => {
    const { service, tx, audit } = makeHarness();
    const result = await service.updateSchedule(user, schedule.id, {
      name: "Standard Plus",
      code: "std",
      isDefault: true,
      days: week,
    });

    expect(tx.workSchedule.updateMany).toHaveBeenCalledWith({
      where: { tenantId: user.tenantId, isDefault: true, id: { not: schedule.id } },
      data: { isDefault: false },
    });
    expect(tx.workSchedule.update).toHaveBeenCalledWith({
      where: { id: schedule.id },
      data: { name: "Standard Plus", code: "STD", isDefault: true },
    });
    expect(tx.workScheduleDay.deleteMany).toHaveBeenCalledWith({ where: { scheduleId: schedule.id } });
    expect(tx.workScheduleDay.createMany).toHaveBeenCalledWith({
      data: week.map((day) => ({ ...day, tenantId: user.tenantId, scheduleId: schedule.id })),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "schedule.updated" }));
    expect(result).toMatchObject({ id: schedule.id, isDefault: true });
  });

  it("guards default and in-use schedule deletion", async () => {
    const defaultSchedule = makeHarness({ schedule: { ...schedule, isDefault: true } });
    await expect(defaultSchedule.service.deleteSchedule(user, schedule.id)).rejects.toMatchObject({
      status: 409,
      response: { code: "DEFAULT_SCHEDULE" },
    });

    const inUse = makeHarness({ scheduleEmployeeCount: 1 });
    await expect(inUse.service.deleteSchedule(user, schedule.id)).rejects.toMatchObject({
      status: 409,
      response: { code: "SCHEDULE_IN_USE" },
    });

    const unused = makeHarness();
    await expect(unused.service.deleteSchedule(user, schedule.id)).resolves.toEqual({ deleted: true });
    expect(unused.tx.workScheduleDay.deleteMany).toHaveBeenCalledWith({ where: { scheduleId: schedule.id } });
    expect(unused.tx.workSchedule.delete).toHaveBeenCalledWith({ where: { id: schedule.id } });
  });

  it("lists and manages holidays with validation and date parsing", async () => {
    const { service, tx, audit } = makeHarness();
    const listed = await service.listHolidays(user, { locationId: "loc-1", search: "new", page: 1, pageSize: 10, sortOrder: "asc" });
    expect(tx.holiday.findMany).toHaveBeenCalledWith({
      where: { tenantId: user.tenantId, locationId: "loc-1", name: { contains: "new", mode: "insensitive" } },
      orderBy: { date: "asc" },
      skip: 0,
      take: 10,
    });
    expect(listed.meta.total).toBe(1);

    await service.createHoliday(user, { name: "New Year", date: "2027-01-01", locationId: "loc-1", recurring: true });
    expect(tx.holiday.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: user.tenantId,
        date: new Date("2027-01-01T00:00:00.000Z"),
        locationId: "loc-1",
        recurring: true,
      }),
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "holiday.created" }));

    await service.updateHoliday(user, holiday.id, { name: "New Year's Day", date: "2027-01-02" });
    expect(tx.holiday.update).toHaveBeenCalledWith({
      where: { id: holiday.id },
      data: { name: "New Year's Day", date: new Date("2027-01-02T00:00:00.000Z") },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: "holiday.updated" }));

    await expect(service.deleteHoliday(user, holiday.id)).resolves.toEqual({ deleted: true });
    expect(tx.holiday.delete).toHaveBeenCalledWith({ where: { id: holiday.id } });

    const invalidLocation = makeHarness();
    await expect(
      invalidLocation.service.createHoliday(user, { name: "X", date: "2027-01-01", locationId: "loc-other", recurring: false }),
    ).rejects.toMatchObject({ status: 400, response: { code: "INVALID_LOCATION" } });

    const missing = makeHarness({ holiday: null });
    await expect(missing.service.updateHoliday(user, holiday.id, { name: "X" })).rejects.toMatchObject({
      status: 404,
      response: { code: "HOLIDAY_NOT_FOUND" },
    });
    await expect(missing.service.deleteHoliday(user, holiday.id)).rejects.toMatchObject({
      status: 404,
      response: { code: "HOLIDAY_NOT_FOUND" },
    });
  });
});
