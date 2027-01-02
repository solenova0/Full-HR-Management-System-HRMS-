import type { Response } from "express";
import { ApiHealthController, HealthController } from "./health.controller";

const healthy = {
  status: "ok" as const,
  database: "up" as const,
  redis: "up" as const,
  timestamp: "2027-01-02T12:00:00.000Z",
};
const degraded = {
  status: "degraded" as const,
  database: "down" as const,
  redis: "up" as const,
  timestamp: "2027-01-02T12:00:00.000Z",
};

function makeResponse() {
  return { status: jest.fn().mockReturnThis() } as unknown as Response & { status: jest.Mock };
}

describe("HealthController", () => {
  it("returns wrapped liveness data", () => {
    const controller = new HealthController({ check: jest.fn() } as never);
    const response = controller.live();
    expect(response.data.status).toBe("ok");
    expect(new Date(response.data.timestamp).toISOString()).toBe(response.data.timestamp);
  });

  it("returns wrapped dependency checks for both route prefixes", async () => {
    const health = { check: jest.fn().mockResolvedValue(healthy) };
    const controller = new HealthController(health as never);
    const apiController = new ApiHealthController(health as never);

    await expect(controller.check()).resolves.toEqual({ data: healthy });
    await expect(apiController.check()).resolves.toEqual({ data: healthy });
    expect(health.check).toHaveBeenCalledTimes(2);
  });

  it("uses 200 for ready checks when healthy", async () => {
    const controller = new HealthController({ check: jest.fn().mockResolvedValue(healthy) } as never);
    const res = makeResponse();

    const result = await controller.ready(res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(result).toEqual({ data: healthy });
  });

  it("uses 503 for ready checks when degraded", async () => {
    const controller = new ApiHealthController({ check: jest.fn().mockResolvedValue(degraded) } as never);
    const res = makeResponse();

    const result = await controller.ready(res);

    expect(res.status).toHaveBeenCalledWith(503);
    expect(result).toEqual({ data: degraded });
  });
});
