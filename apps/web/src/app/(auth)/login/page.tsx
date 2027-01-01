"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { loginSchema } from "@hrms/contracts";
import { api, ApiError, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import {
  MFA_ENROLLMENT_STORAGE_KEY,
  TENANT_SELECTION_STORAGE_KEY,
  type AuthSessionData,
  type MfaChallengeData,
  type MfaEnrollmentChallengeData,
  type MfaEnrollmentSetup,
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
  const [enrollmentToken, setEnrollmentToken] = React.useState<string | null>(null);
  const [enrollment, setEnrollment] = React.useState<MfaEnrollmentSetup | null>(null);
  const [enrollmentCode, setEnrollmentCode] = React.useState("");
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [pendingAuth, setPendingAuth] = React.useState<AuthSessionData | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  const beginRequiredEnrollment = React.useCallback(async (token: string) => {
    setFormError(null);
    setErrors({});
    setEnrollmentToken(token);
    setBusy(true);
    try {
      const res = await api.post<{ data: MfaEnrollmentSetup }>("/auth/mfa/enrollment/begin", {
        enrollmentToken: token,
      });
      setEnrollment(res.data);
    } catch (error) {
      setEnrollmentToken(null);
      setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }, []);

  React.useEffect(() => {
    const storedToken = sessionStorage.getItem(MFA_ENROLLMENT_STORAGE_KEY);
    if (!storedToken) return;
    sessionStorage.removeItem(MFA_ENROLLMENT_STORAGE_KEY);
    void beginRequiredEnrollment(storedToken);
  }, [beginRequiredEnrollment]);

  const startEnrollment = (data: MfaEnrollmentChallengeData) => {
    setMfaToken(null);
    setMfaCode("");
    void beginRequiredEnrollment(data.enrollmentToken);
  };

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
      const res = await api.post<{
        data: AuthSessionData | TenantSelectionData | MfaChallengeData | MfaEnrollmentChallengeData;
      }>("/auth/login", parsed.data);
      const data = res.data;
      if ("requiresMfa" in data) {
        setMfaToken(data.mfaToken);
        setMfaCode("");
        return;
      }
      if ("requiresMfaEnrollment" in data) {
        startEnrollment(data);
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

  const submitEnrollment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!enrollmentToken) return;
    setFormError(null);
    setErrors({});
    if (!/^\d{6}$/.test(enrollmentCode.trim())) {
      setErrors({ enrollmentCode: "Enter the 6-digit authenticator code" });
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ data: AuthSessionData & { recoveryCodes: string[] } }>(
        "/auth/mfa/enrollment/confirm",
        { enrollmentToken, code: enrollmentCode.trim() },
      );
      const { recoveryCodes: codes, ...auth } = res.data;
      setRecoveryCodes(codes);
      setPendingAuth(auth);
      setEnrollment(null);
    } catch (error) {
      const mapped = fieldErrors(error);
      setErrors(mapped);
      if (error instanceof ApiError && error.code === "INVALID_MFA_ENROLLMENT_TOKEN") {
        setEnrollmentToken(null);
        setEnrollment(null);
      }
      if (Object.keys(mapped).length === 0) setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const resetEnrollment = () => {
    setEnrollmentToken(null);
    setEnrollment(null);
    setEnrollmentCode("");
    setRecoveryCodes(null);
    setPendingAuth(null);
    setFormError(null);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">
          {recoveryCodes
            ? "Save your recovery codes"
            : enrollmentToken
              ? "Set up two-factor authentication"
              : mfaToken
                ? "Two-factor authentication"
                : "Sign in to your workspace"}
        </CardTitle>
        <CardDescription>
          {recoveryCodes
            ? "This workspace requires two-factor authentication. Store these one-time codes securely."
            : enrollmentToken
              ? "Your workspace requires two-factor authentication. Add this account to an authenticator app to continue."
              : mfaToken
                ? "Enter the 6-digit code from your authenticator app or one of your recovery codes."
                : "Enter your credentials to access your company HRMS."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {recoveryCodes && pendingAuth ? (
          <div className="space-y-4">
            <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
              <p className="mb-2 font-medium">These codes will not be shown again.</p>
              <div className="grid grid-cols-2 gap-1 font-mono text-xs sm:grid-cols-4">
                {recoveryCodes.map((value) => (
                  <span key={value}>{value}</span>
                ))}
              </div>
            </div>
            <Button
              type="button"
              className="w-full"
              onClick={() => {
                completeAuth(pendingAuth);
                resetEnrollment();
              }}
            >
              Continue to workspace
            </Button>
          </div>
        ) : enrollmentToken ? (
          <form onSubmit={submitEnrollment} className="space-y-4" noValidate>
            {enrollment ? (
              <div className="space-y-2 rounded-md border p-3 text-sm">
                <p className="font-medium">1. Add this account to your authenticator app</p>
                <div>
                  <span className="text-xs font-medium text-muted-foreground">Setup key</span>
                  <p className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">{enrollment.secret}</p>
                </div>
                <div>
                  <span className="text-xs font-medium text-muted-foreground">Provisioning URI</span>
                  <p className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">{enrollment.otpauthUrl}</p>
                </div>
                <p className="font-medium">2. Enter the 6-digit code from the app</p>
              </div>
            ) : null}
            <FormRow label="Authenticator code" htmlFor="enrollmentCode" error={errors.enrollmentCode}>
              <Input
                id="enrollmentCode"
                value={enrollmentCode}
                onChange={(event) => setEnrollmentCode(event.target.value)}
                placeholder="123456"
                inputMode="numeric"
                autoComplete="one-time-code"
                disabled={!enrollment}
                required
              />
            </FormRow>
            {formError ? (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {formError}
              </div>
            ) : null}
            <Button type="submit" className="w-full" disabled={busy || !enrollment}>
              {busy ? "Working…" : "Enable MFA and sign in"}
            </Button>
            <Button type="button" variant="outline" className="w-full" disabled={busy} onClick={resetEnrollment}>
              Back to sign in
            </Button>
          </form>
        ) : mfaToken ? (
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
