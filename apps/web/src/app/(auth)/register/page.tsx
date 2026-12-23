"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { registerCompanySchema } from "@hrms/contracts";
import { api, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import type { AuthSessionData } from "@/lib/auth/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormRow } from "@/components/ui/misc";

interface RegisterResponse extends AuthSessionData {
  verificationToken?: string;
}

export default function RegisterPage() {
  const router = useRouter();
  const { establish } = useSession();
  const [values, setValues] = React.useState({
    companyName: "",
    slug: "",
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    currency: "USD",
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const update = (key: keyof typeof values) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((prev) => ({ ...prev, [key]: event.target.value }));

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setErrors({});
    const parsed = registerCompanySchema.safeParse(values);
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
      const res = await api.post<{ data: RegisterResponse }>("/auth/register", parsed.data);
      establish(res.data);
      toast.success("Company workspace created");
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
        <CardTitle className="text-xl">Create your company workspace</CardTitle>
        <CardDescription>Set up your company and the first owner account.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormRow label="Company name" htmlFor="companyName" error={errors.companyName} className="sm:col-span-2">
              <Input id="companyName" value={values.companyName} onChange={update("companyName")} placeholder="Acme Inc." required />
            </FormRow>
            <FormRow label="Company slug" htmlFor="slug" error={errors.slug} help="Lowercase letters, numbers, hyphens.">
              <Input id="slug" value={values.slug} onChange={update("slug")} placeholder="acme-inc" required />
            </FormRow>
            <FormRow label="Currency" htmlFor="currency" error={errors.currency}>
              <Input id="currency" value={values.currency} onChange={update("currency")} maxLength={3} placeholder="USD" />
            </FormRow>
            <FormRow label="First name" htmlFor="firstName" error={errors.firstName}>
              <Input id="firstName" value={values.firstName} onChange={update("firstName")} autoComplete="given-name" required />
            </FormRow>
            <FormRow label="Last name" htmlFor="lastName" error={errors.lastName}>
              <Input id="lastName" value={values.lastName} onChange={update("lastName")} autoComplete="family-name" required />
            </FormRow>
            <FormRow label="Work email" htmlFor="email" error={errors.email} className="sm:col-span-2">
              <Input id="email" type="email" value={values.email} onChange={update("email")} autoComplete="email" required />
            </FormRow>
            <FormRow label="Password" htmlFor="password" error={errors.password} help="At least 12 characters with upper, lower and a digit." className="sm:col-span-2">
              <Input id="password" type="password" value={values.password} onChange={update("password")} autoComplete="new-password" required />
            </FormRow>
            <FormRow label="Timezone" htmlFor="timezone" error={errors.timezone} className="sm:col-span-2">
              <Input id="timezone" value={values.timezone} onChange={update("timezone")} placeholder="UTC" required />
            </FormRow>
          </div>
          {formError ? (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          ) : null}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Creating workspace…" : "Create workspace"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
