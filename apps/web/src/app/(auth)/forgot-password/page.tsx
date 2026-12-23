"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { forgotPasswordSchema } from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormRow } from "@/components/ui/misc";

interface ForgotResponse {
  sent: boolean;
  resetToken?: string;
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState<ForgotResponse | null>(null);
  const [busy, setBusy] = React.useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email");
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ data: ForgotResponse }>("/auth/forgot-password", parsed.data);
      setSent(res.data);
      toast.success("If that account exists, a reset link has been sent.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Reset your password</CardTitle>
        <CardDescription>We will send a password reset link to your work email.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {sent ? (
          <div className="space-y-3 text-sm">
            <p className="rounded-md border border-success/30 bg-success/5 px-3 py-2 text-success">
              If an account exists for that email, a reset link is on its way.
            </p>
            {sent.resetToken ? (
              <p className="rounded-md border bg-muted px-3 py-2 text-muted-foreground">
                Development mode:{" "}
                <Link
                  href={`/reset-password?token=${encodeURIComponent(sent.resetToken)}`}
                  className="font-medium text-primary hover:underline"
                >
                  open the reset link
                </Link>
              </p>
            ) : null}
            <Button asChild variant="outline" className="w-full">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            <FormRow label="Work email" htmlFor="email" error={error ?? undefined}>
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
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? "Sending…" : "Send reset link"}
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              <Link href="/login" className="font-medium text-primary hover:underline">
                Back to sign in
              </Link>
            </p>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
