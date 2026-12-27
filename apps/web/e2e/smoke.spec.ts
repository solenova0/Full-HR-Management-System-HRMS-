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
    await expect(page.getByText("Invalid email or password")).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("security headers", () => {
  test("web responses include a nonce-based CSP and security headers", async ({ request }) => {
    const response = await request.get("/login");
    expect(response.status()).toBe(200);
    const headers = response.headers();
    const csp = headers["content-security-policy"] ?? "";
    expect(csp).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["permissions-policy"]).toContain("camera=()");
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    const html = await response.text();
    const scriptTags = html.match(/<script\b[^>]*>/g) ?? [];
    expect(scriptTags.length).toBeGreaterThan(0);
    expect(scriptTags.every((tag) => tag.includes(`nonce="${nonce}"`))).toBe(true);
  });
});

test.describe("module routes", () => {
  test("owner opens every module page without API errors", async ({ page }) => {
    await page.goto("/login");
    await page.locator("#email").fill(DEMO_EMAIL);
    await page.locator("#password").fill(DEMO_PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard");

    const apiErrors: string[] = [];
    page.on("response", (response) => {
      if (response.url().includes("/api/v1/") && response.status() >= 400) {
        apiErrors.push(`${response.status()} ${response.request().method()} ${response.url()}`);
      }
    });

    const routes: [string, RegExp][] = [
      ["/dashboard", /Welcome back/],
      ["/employees", /^Employees$/],
      ["/organization", /^Organization$/],
      ["/attendance", /^Attendance$/],
      ["/leave", /^Leave$/],
      ["/payroll", /^Payroll$/],
      ["/recruitment", /^Recruitment$/],
      ["/onboarding", /^Onboarding$/],
      ["/offboarding", /^Offboarding$/],
      ["/performance", /^Performance$/],
      ["/training", /^Training$/],
      ["/documents", /^Documents$/],
      ["/notifications", /^Notifications$/],
      ["/reports", /^Reports$/],
      ["/settings", /^Settings$/],
    ];

    for (const [path, heading] of routes) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading }).first()).toBeVisible();
      await page.waitForTimeout(400);
    }

    expect(apiErrors).toEqual([]);
  });
});
