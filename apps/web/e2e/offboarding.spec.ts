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
