"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import {
  MFA_ENROLLMENT_STORAGE_KEY,
  TENANT_SELECTION_STORAGE_KEY,
  type AuthSessionData,
  type MfaEnrollmentChallengeData,
  type TenantSelectionData,
} from "@/lib/auth/types";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function SelectTenantPage() {
  const router = useRouter();
  const { establish } = useSession();
  const [data, setData] = React.useState<TenantSelectionData | null>(null);
  const [loaded, setLoaded] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    try {
      const raw = sessionStorage.getItem(TENANT_SELECTION_STORAGE_KEY);
      if (raw) setData(JSON.parse(raw) as TenantSelectionData);
    } catch {
      setData(null);
    }
    setLoaded(true);
  }, []);

  const choose = async (tenantId: string) => {
    if (!data) return;
    setError(null);
    setBusyId(tenantId);
    try {
      const res = await api.post<{ data: AuthSessionData | MfaEnrollmentChallengeData }>("/auth/select-tenant", {
        tenantSelectionToken: data.tenantSelectionToken,
        tenantId,
      });
      sessionStorage.removeItem(TENANT_SELECTION_STORAGE_KEY);
      if ("requiresMfaEnrollment" in res.data) {
        sessionStorage.setItem(MFA_ENROLLMENT_STORAGE_KEY, res.data.enrollmentToken);
        toast.info("Set up two-factor authentication to continue");
        router.push("/login");
        return;
      }
      establish(res.data);
      toast.success("Workspace selected");
      router.replace("/dashboard");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Choose a workspace</CardTitle>
        <CardDescription>Your account belongs to multiple companies. Select which one to sign in to.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!loaded ? null : !data ? (
          <div className="space-y-3 text-sm text-muted-foreground">
            <p>No workspace selection is in progress.</p>
            <Button asChild variant="outline">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </div>
        ) : (
          <>
            {data.tenants.map((tenant) => (
              <Button
                key={tenant.id}
                variant="outline"
                className="h-auto w-full justify-start gap-3 py-3"
                disabled={busyId !== null}
                onClick={() => choose(tenant.id)}
              >
                <Building2 className="h-5 w-5 text-primary" />
                <span className="text-left">
                  <span className="block font-medium">{tenant.name}</span>
                  <span className="block text-xs text-muted-foreground">{tenant.slug}</span>
                </span>
                {busyId === tenant.id ? <span className="ml-auto text-xs">Signing in…</span> : null}
              </Button>
            ))}
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
            <p className="pt-2 text-center text-sm text-muted-foreground">
              <Link href="/login" className="font-medium text-primary hover:underline">
                Use a different account
              </Link>
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
