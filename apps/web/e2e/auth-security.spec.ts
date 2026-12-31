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

test.describe("MFA sign-in UX", () => {
  test("completes sign-in after an MFA challenge", async ({ page }) => {
    await page.goto("/login");
    const origin = new URL(page.url()).origin;
    const corsHeaders = (request: { headers: () => Record<string, string> }) => ({
      "access-control-allow-origin": request.headers()["origin"] ?? origin,
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": "content-type,x-csrf-token",
      "access-control-allow-methods": "POST,OPTIONS",
    });

    await page.route("**/auth/login", async (route) => {
      const request = route.request();
      const headers = corsHeaders(request);
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers });
        return;
      }
      await route.fulfill({
        status: 200,
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ data: { requiresMfa: true, mfaToken: "mfa-challenge-token", expiresIn: 300 } }),
      });
    });

    let verifyBody: Record<string, unknown> | null = null;
    await page.route("**/auth/mfa/verify", async (route) => {
      const request = route.request();
      const headers = corsHeaders(request);
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers });
        return;
      }
      verifyBody = request.postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 200,
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({
          data: {
            accessToken: "access-token",
            expiresIn: 900,
            context: {
              user: {
                id: "11111111-1111-4111-8111-111111111111",
                email: "owner@demo.hrms.local",
                firstName: "Demo",
                lastName: "Owner",
                phone: null,
                emailVerified: true,
                mfaEnabled: true,
                locale: "en-US",
              },
              tenant: {
                id: "22222222-2222-4222-8222-222222222222",
                name: "Demo",
                slug: "demo",
                timezone: "UTC",
                currency: "USD",
                locale: "en-US",
                status: "ACTIVE",
              },
              membership: { id: "33333333-3333-4333-8333-333333333333", status: "ACTIVE", employeeId: null },
              roles: [],
              permissions: [],
            },
            employee: null,
          },
        }),
      });
    });

    await page.locator("#email").fill("owner@demo.hrms.local");
    await page.locator("#password").fill("DemoPass123!");
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(page.getByText("Two-factor authentication")).toBeVisible();
    await page.locator("#mfaCode").fill("123456");
    await page.getByRole("button", { name: "Verify code" }).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    expect(verifyBody).toMatchObject({ mfaToken: "mfa-challenge-token", code: "123456" });
  });
});
