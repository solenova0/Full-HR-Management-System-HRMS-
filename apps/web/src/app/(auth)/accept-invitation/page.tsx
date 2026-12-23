"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { acceptInvitationSchema } from "@hrms/contracts";
import { api, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import type { AuthSessionData } from "@/lib/auth/types";
import { useQueryParam } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormRow } from "@/components/ui/misc";

export default function AcceptInvitationPage() {
  const router = useRouter();
  const { establish } = useSession();
  const tokenParam = useQueryParam("token");
  const [values, setValues] = React.useState({ token: "", firstName: "", lastName: "", password: "" });
  const [confirm, setConfirm] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (tokenParam) setValues((prev) => ({ ...prev, token: tokenParam }));
  }, [tokenParam]);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setErrors({});
    if (values.password !== confirm) {
      setErrors({ confirm: "Passwords do not match" });
      return;
    }
    const parsed = acceptInvitationSchema.safeParse(values);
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
      const res = await api.post<{ data: AuthSessionData }>("/invitations/accept", parsed.data);
      establish(res.data);
      toast.success("Welcome aboard!");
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
        <CardTitle className="text-xl">Accept your invitation</CardTitle>
        <CardDescription>Complete your details to join your company workspace.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormRow label="Invitation token" htmlFor="token" error={errors.token}>
            <Input
              id="token"
              value={values.token}
              onChange={(event) => setValues((prev) => ({ ...prev, token: event.target.value }))}
              placeholder="Paste your invitation token"
              required
            />
          </FormRow>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormRow label="First name" htmlFor="firstName" error={errors.firstName}>
              <Input
                id="firstName"
                value={values.firstName}
                onChange={(event) => setValues((prev) => ({ ...prev, firstName: event.target.value }))}
                autoComplete="given-name"
                required
              />
            </FormRow>
            <FormRow label="Last name" htmlFor="lastName" error={errors.lastName}>
              <Input
                id="lastName"
                value={values.lastName}
                onChange={(event) => setValues((prev) => ({ ...prev, lastName: event.target.value }))}
                autoComplete="family-name"
                required
              />
            </FormRow>
          </div>
          <FormRow label="Password" htmlFor="password" error={errors.password} help="At least 12 characters with upper, lower and a digit.">
            <Input
              id="password"
              type="password"
              value={values.password}
              onChange={(event) => setValues((prev) => ({ ...prev, password: event.target.value }))}
              autoComplete="new-password"
              required
            />
          </FormRow>
          <FormRow label="Confirm password" htmlFor="confirm" error={errors.confirm}>
            <Input
              id="confirm"
              type="password"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="new-password"
              required
            />
          </FormRow>
          {formError ? (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          ) : null}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? "Joining…" : "Accept invitation"}
          </Button>
          <p className="text-center text-sm text-muted-foreground">
            <Link href="/login" className="font-medium text-primary hover:underline">
              Back to sign in
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
