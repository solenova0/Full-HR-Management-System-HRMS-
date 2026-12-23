"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { loginSchema } from "@hrms/contracts";
import { api, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { TENANT_SELECTION_STORAGE_KEY, type AuthSessionData, type TenantSelectionData } from "@/lib/auth/types";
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
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
  }, [status, router]);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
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
      const res = await api.post<{ data: AuthSessionData | TenantSelectionData }>("/auth/login", parsed.data);
      const data = res.data;
      if ("requiresTenantSelection" in data) {
        sessionStorage.setItem(TENANT_SELECTION_STORAGE_KEY, JSON.stringify(data));
        router.push("/select-tenant");
        return;
      }
      establish(data);
      toast.success("Signed in");
      router.replace("/dashboard");
    } catch (error) {
      const mapped = fieldErrors(error);
      setErrors(mapped);
      if (Object.keys(mapped).length === 0) setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Sign in to your workspace</CardTitle>
        <CardDescription>Enter your credentials to access your company HRMS.</CardDescription>
      </CardHeader>
      <CardContent>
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
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {formError}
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
      </CardContent>
    </Card>
  );
}
