import { expect, test } from "@playwright/test";

const DEMO_EMAIL = process.env.E2E_DEMO_EMAIL ?? "owner@demo.hrms.local";
const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? "DemoPass123!";

test.describe("authenticated smoke", () => {
  test("owner signs in and navigates core modules", async ({ page }) => {
    await page.goto("/login");
    await page.locator("#email").fill(DEMO_EMAIL);
    await page.locator("#password").fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard");
    await expect(page.getByRole("heading", { name: /Welcome back/ })).toBeVisible();

    await page.getByRole("link", { name: "Employees", exact: true }).first().click();
    await page.waitForURL("**/employees");
    await expect(page.getByRole("heading", { name: "Employees", level: 1 })).toBeVisible();
    await expect(page.getByText("EMP-1001")).toBeVisible();

    await page.getByRole("link", { name: "Settings", exact: true }).first().click();
    await page.waitForURL("**/settings");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  });

  test("rejects invalid credentials with a form error", async ({ page }) => {
    await page.goto("/login");
    await page.locator("#email").fill("nobody@demo.hrms.local");
    await page.locator("#password").fill("WrongPassword123!");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
});
