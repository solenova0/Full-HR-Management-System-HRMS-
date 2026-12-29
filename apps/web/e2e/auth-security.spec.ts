import { expect, test } from "@playwright/test";

test.describe("login security UX", () => {
  test("offers resend verification for an unverified account", async ({ page }) => {
    await page.goto("/login");
    const origin = new URL(page.url()).origin;

    await page.route("**/auth/login", async (route) => {
      const request = route.request();
      const corsHeaders = {
        "access-control-allow-origin": request.headers()["origin"] ?? origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": "content-type,x-csrf-token",
        "access-control-allow-methods": "POST,OPTIONS",
      };
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }
      await route.fulfill({
        status: 403,
        headers: { ...corsHeaders, "content-type": "application/problem+json" },
        body: JSON.stringify({
          type: "https://hrms.local/problems/email-not-verified",
          title: "Forbidden",
          status: 403,
          detail: "Verify your email address before signing in",
          code: "EMAIL_NOT_VERIFIED",
        }),
      });
    });

    let resendCalled = false;
    await page.route("**/auth/resend-verification", async (route) => {
      const request = route.request();
      const corsHeaders = {
        "access-control-allow-origin": request.headers()["origin"] ?? origin,
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": "content-type,x-csrf-token",
        "access-control-allow-methods": "POST,OPTIONS",
      };
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }
      resendCalled = true;
      await route.fulfill({
        status: 200,
        headers: { ...corsHeaders, "content-type": "application/json" },
        body: JSON.stringify({ data: { sent: true } }),
      });
    });

    await page.locator("#email").fill("unverified@demo.hrms.local");
    await page.locator("#password").fill("StrongPass123!");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText("Verify your email address before signing in")).toBeVisible();
    await page.getByRole("button", { name: "Resend verification email" }).click();
    await expect(page.getByText("If that account needs verification, a new link has been sent.")).toBeVisible();
    expect(resendCalled).toBe(true);
  });
});
