import { expect, test } from "@playwright/test";

const DEMO_EMAIL = process.env.E2E_DEMO_EMAIL ?? "owner@demo.hrms.local";
const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? "DemoPass123!";

test("records an offboarding exit interview", async ({ page }) => {
  await page.goto("/login");
  await page.locator("#email").fill(DEMO_EMAIL);
  await page.locator("#password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");

  await page.goto("/offboarding");
  await expect(page.getByRole("heading", { name: "Offboarding", level: 1 })).toBeVisible();
  const row = page.getByRole("row", { name: /Marco/ });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Open checklist" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Exit interview", { exact: true })).toBeVisible();
  await dialog.getByLabel("Interview date").fill("2026-12-21");
  await dialog.getByLabel("Rehire eligible").selectOption("NO");
  await dialog.getByLabel("Reason for leaving").fill("E2E new opportunity");
  await dialog.getByLabel("What went well").fill("E2E collaboration");
  await dialog.getByLabel("Areas for improvement").fill("E2E documentation");
  await dialog.getByLabel("Overall feedback").fill("E2E solid contributor");
  await dialog.getByRole("button", { name: /Record exit interview|Update exit interview/ }).click();

  await expect(page.getByText("Exit interview saved")).toBeVisible();
  await expect(dialog.getByText("Recorded", { exact: true })).toBeVisible();
  await expect(dialog.getByText(/Interviewed/)).toContainText("Rehire eligible: No");
  await expect(dialog.locator("p", { hasText: /Reason for leaving:.*E2E new opportunity/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).first().click();
  await expect(row.getByText("Recorded")).toBeVisible();
});

const API_BASE_URL = process.env.E2E_API_URL ?? "http://localhost:4000/api/v1";
const FINAL_SETTLEMENT_DESCRIPTION = "E2E final settlement adjustment";

async function apiAccessToken(page: import("@playwright/test").Page): Promise<string> {
  const cookies = await page.context().cookies(API_BASE_URL);
  const csrf = cookies.find((cookie) => cookie.name === "hrms_csrf")?.value ?? "";
  const response = await page.request.post(`${API_BASE_URL}/auth/refresh`, {
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
    data: {},
  });
  const body = await response.json();
  if (!response.ok() || !body.data?.accessToken) {
    throw new Error(`POST /auth/refresh failed (${response.status()}): ${JSON.stringify(body)}`);
  }
  return body.data.accessToken as string;
}

async function apiData<T>(
  page: import("@playwright/test").Page,
  token: string,
  path: string,
  method = "GET",
  data?: Record<string, unknown>,
): Promise<T> {
  const cookies = await page.context().cookies(API_BASE_URL);
  const csrf = cookies.find((cookie) => cookie.name === "hrms_csrf")?.value ?? "";
  const response = await page.request.fetch(`${API_BASE_URL}${path}`, {
    method,
    data,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
  });
  const body = await response.json();
  if (!response.ok()) {
    throw new Error(`${method} ${path} failed (${response.status()}): ${JSON.stringify(body)}`);
  }
  return body.data as T;
}

async function ensureDraftPayrollRun(page: import("@playwright/test").Page, token: string) {
  const periods = await apiData<Record<string, any>[]>(page, token, "/payroll/periods?pageSize=100");
  let period = periods.find((item) => item.year === 2099 && item.month === 12);
  if (!period) {
    try {
      period = await apiData<Record<string, any>>(page, token, "/payroll/periods", "POST", {
        year: 2099,
        month: 12,
        startDate: "2099-12-01",
        endDate: "2099-12-31",
        payDate: "2099-12-31",
      });
    } catch {
      const refreshed = await apiData<Record<string, any>[]>(page, token, "/payroll/periods?pageSize=100");
      period = refreshed.find((item) => item.year === 2099 && item.month === 12);
    }
  }
  if (!period) throw new Error("Could not prepare an E2E payroll period");
  const runs = await apiData<Record<string, any>[]>(page, token, `/payroll/runs?periodId=${period.id}&pageSize=100`);
  const editable = runs.find((item) => ["DRAFT", "CALCULATED", "FAILED"].includes(item.status));
  if (editable) return editable;
  return apiData<Record<string, any>>(page, token, "/payroll/runs", "POST", {
    periodId: period.id,
    name: "E2E Final Settlement 2099-12",
  });
}

test("adds and removes an offboarding final settlement adjustment", async ({ page }) => {
  await page.goto("/login");
  await page.locator("#email").fill(DEMO_EMAIL);
  await page.locator("#password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");

  const token = await apiAccessToken(page);
  const run = await ensureDraftPayrollRun(page, token);
  const instances = await apiData<Record<string, any>[]>(page, token, "/offboarding/instances?search=Marco&pageSize=100");
  const marco = instances.find((item) => item.employee?.firstName === "Marco") ?? instances[0];
  if (!marco) throw new Error("Seeded Marco offboarding instance not found");
  const existing = await apiData<Record<string, any>>(page, token, `/offboarding/instances/${marco.id}/final-settlement`);
  for (const adjustment of existing.adjustments ?? []) {
    if (adjustment.description === FINAL_SETTLEMENT_DESCRIPTION) {
      await apiData(
        page,
        token,
        `/offboarding/instances/${marco.id}/final-settlement/adjustments/${adjustment.id}`,
        "DELETE",
      );
    }
  }

  await page.goto("/offboarding");
  const row = page.getByRole("row", { name: /Marco/ });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Open checklist" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Final settlement", { exact: true })).toBeVisible();
  await dialog.getByLabel("Payroll run", { exact: true }).selectOption(String(run.id));
  await dialog.getByLabel("Kind", { exact: true }).selectOption("ADDITION");
  await dialog.getByLabel("Amount", { exact: true }).fill("250.50");
  await dialog.getByLabel("Description", { exact: true }).fill(FINAL_SETTLEMENT_DESCRIPTION);
  await dialog.getByLabel("Reason", { exact: true }).fill("E2E final pay adjustment");
  await dialog.getByRole("button", { name: "Add adjustment", exact: true }).click();

  await expect(page.getByText("Final settlement adjustment added")).toBeVisible();
  await expect(dialog.getByText(FINAL_SETTLEMENT_DESCRIPTION)).toBeVisible();
  await expect(dialog.getByText(/250\.50/)).toBeVisible();

  await dialog.getByRole("button", { name: "Delete final settlement adjustment" }).click();
  await expect(page.getByText("Final settlement adjustment removed")).toBeVisible();
  await expect(dialog.getByText(FINAL_SETTLEMENT_DESCRIPTION)).toHaveCount(0);
});
