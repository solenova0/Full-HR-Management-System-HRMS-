"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, XCircle } from "lucide-react";
import { api, errorMessage } from "@/lib/api/client";
import { useQueryParam } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormRow, Spinner } from "@/components/ui/misc";

export default function VerifyEmailPage() {
  const tokenParam = useQueryParam("token");
  const [token, setToken] = React.useState("");
  const [state, setState] = React.useState<"idle" | "verifying" | "verified" | "error">("idle");
  const [error, setError] = React.useState<string | null>(null);

  const verify = React.useCallback(async (value: string) => {
    if (value.length < 20) {
      setState("error");
      setError("The verification token looks incomplete.");
      return;
    }
    setState("verifying");
    setError(null);
    try {
      await api.post("/auth/verify-email", { token: value });
      setState("verified");
    } catch (err) {
      setState("error");
      setError(errorMessage(err));
    }
  }, []);

  React.useEffect(() => {
    if (tokenParam) {
      setToken(tokenParam);
      void verify(tokenParam);
    }
  }, [tokenParam, verify]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Verify your email</CardTitle>
        <CardDescription>Confirm your email address to finish securing your account.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {state === "verifying" ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner /> Verifying your email…
          </div>
        ) : null}
        {state === "verified" ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-md border border-success/30 bg-success/5 px-3 py-2 text-sm text-success">
              <CheckCircle2 className="h-4 w-4" /> Email verified successfully.
            </div>
            <Button asChild className="w-full">
              <Link href="/login">Continue to sign in</Link>
            </Button>
          </div>
        ) : null}
        {state === "error" ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
        {state === "idle" || state === "error" ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void verify(token.trim());
            }}
            className="space-y-4"
          >
            <FormRow label="Verification token" htmlFor="token" help="Paste the token or open the link from your verification email.">
              <Input id="token" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Verification token" required />
            </FormRow>
            <Button type="submit" className="w-full">
              Verify email
            </Button>
          </form>
        ) : null}
        <p className="text-center text-sm text-muted-foreground">
          <Link href="/login" className="font-medium text-primary hover:underline">
            Back to sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
