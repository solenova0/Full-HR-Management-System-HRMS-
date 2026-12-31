"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { loginSchema } from "@hrms/contracts";
import { api, ApiError, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import {
  TENANT_SELECTION_STORAGE_KEY,
  type AuthSessionData,
  type MfaChallengeData,
  type TenantSelectionData,
} from "@/lib/auth/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormRow } from "@/components/ui/misc";

export default function LoginPage() {
  const router = useRouter();
  const { establish, status } = useSession();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [tenantSlug, setTenantSlug] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [mfaToken, setMfaToken] = React.useState<string | null>(null);
  const [mfaCode, setMfaCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  const completeAuth = (data: AuthSessionData | TenantSelectionData) => {
    if ("requiresTenantSelection" in data) {
      sessionStorage.setItem(TENANT_SELECTION_STORAGE_KEY, JSON.stringify(data));
      router.push("/select-tenant");
      return;
    }
    establish(data);
    toast.success("Signed in");
    router.replace("/dashboard");
  };

  const submitMfa = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!mfaToken) return;
    setFormError(null);
    setErrors({});
    if (mfaCode.trim().length < 6) {
      setErrors({ mfaCode: "Enter the 6-digit authenticator code or a recovery code" });
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ data: AuthSessionData | TenantSelectionData }>("/auth/mfa/verify", {
        mfaToken,
        code: mfaCode.trim(),
      });
      completeAuth(res.data);
    } catch (error) {
      const mapped = fieldErrors(error);
      setErrors(mapped);
      if (error instanceof ApiError && error.code === "INVALID_MFA_TOKEN") {
        setMfaToken(null);
        setMfaCode("");
      }
      if (Object.keys(mapped).length === 0) setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setNeedsVerification(false);
    setErrors({});
    const parsed = loginSchema.safeParse({
      email,
      password,
      ...(tenantSlug.trim() ? { tenantSlug: tenantSlug.trim().toLowerCase() } : {}),
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path.join(".") || "_root";
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ data: AuthSessionData | TenantSelectionData | MfaChallengeData }>(
        "/auth/login",
        parsed.data,
      );
      const data = res.data;
      if ("requiresMfa" in data) {
        setMfaToken(data.mfaToken);
        setMfaCode("");
        return;
      }
      completeAuth(data);
    } catch (error) {
      const mapped = fieldErrors(error);
      setErrors(mapped);
      setNeedsVerification(error instanceof ApiError && error.code === "EMAIL_NOT_VERIFIED");
      if (Object.keys(mapped).length === 0) setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const onResendVerification = async () => {
    if (!email.trim()) {
      setErrors((current) => ({ ...current, email: "Enter your work email first" }));
      return;
    }
    setResending(true);
    try {
      const res = await api.post<{ data: { sent: true; verificationToken?: string } }>("/auth/resend-verification", {
        email: email.trim(),
      });
      if (res.data.verificationToken) {
        toast.success("Verification link sent");
        router.push(`/verify-email?token=${encodeURIComponent(res.data.verificationToken)}`);
      } else {
        toast.success("If that account needs verification, a new link has been sent.");
      }
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setResending(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">
          {mfaToken ? "Two-factor authentication" : "Sign in to your workspace"}
        </CardTitle>
        <CardDescription>
          {mfaToken
            ? "Enter the 6-digit code from your authenticator app or one of your recovery codes."
            : "Enter your credentials to access your company HRMS."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {mfaToken ? (
          <form onSubmit={submitMfa} className="space-y-4" noValidate>
            <FormRow label="Authentication or recovery code" htmlFor="mfaCode" error={errors.mfaCode}>
              <Input
                id="mfaCode"
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value)}
                placeholder="123456"
                autoComplete="one-time-code"
                autoFocus
                required
              />
            </FormRow>
            {formError ? (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {formError}
              </div>
            ) : null}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Verifying…" : "Verify code"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={busy}
              onClick={() => {
                setMfaToken(null);
                setMfaCode("");
                setFormError(null);
              }}
            >
              Back to sign in
            </Button>
          </form>
        ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormRow label="Work email" htmlFor="email" error={errors.email}>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@company.com"
              required
            />
          </FormRow>
          <FormRow label="Password" htmlFor="password" error={errors.password}>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••••••"
              required
            />
          </FormRow>
          <FormRow label="Company slug (optional)" htmlFor="tenantSlug" error={errors.tenantSlug} help="Only needed if your email belongs to multiple companies.">
            <Input
              id="tenantSlug"
              value={tenantSlug}
              onChange={(event) => setTenantSlug(event.target.value)}
              placeholder="acme-inc"
              autoComplete="organization"
            />
          </FormRow>
          {formError ? (
            <div role="alert" className="space-y-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              <p>{formError}</p>
              {needsVerification ? (
                <div className="flex flex-wrap items-center gap-3">
                  <Button type="button" variant="outline" size="sm" onClick={onResendVerification} disabled={resending || busy}>
                    {resending ? "Sending…" : "Resend verification email"}
                  </Button>
                  <Link href="/verify-email" className="font-medium hover:underline">
                    Enter a verification token
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}
          <div className="flex items-center justify-between text-sm">
            <Link href="/forgot-password" className="font-medium text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            New company?{" "}
            <Link href="/register" className="font-medium text-primary hover:underline">
              Create an account
            </Link>
          </p>
        </form>
        )}
      </CardContent>
    </Card>
  );
}
