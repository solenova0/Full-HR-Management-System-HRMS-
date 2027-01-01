"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  changePasswordSchema,
  createRoleSchema,
  createSubscriptionInvoiceSchema,
  inviteMemberSchema,
  settingsUpdateSchema,
  updateMemberSchema,
  updateProfileSchema,
  updateRoleSchema,
  updateSubscriptionSchema,
} from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useDebouncedValue, usePagination } from "@/lib/hooks";
import { formatCurrency, formatDate, formatDateTime, fullName } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input, Select } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const DATA_SCOPES = ["SELF", "TEAM", "DEPARTMENT", "LOCATION", "TENANT"];
const FEATURE_FLAGS = [
  "payroll",
  "recruitment",
  "reports",
  "attendance",
  "leave",
  "training",
  "performance",
  "documents",
  "notifications",
  "sso",
  "api",
  "audit_export",
  "requireMfa",
];

export default function SettingsPage() {
  const { can } = useSession();

  return (
    <>
      <PageHeader title="Settings" description="Workspace, profile, access and billing configuration" />
      <Tabs defaultValue="profile">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          {can("settings:read") ? <TabsTrigger value="workspace">Workspace</TabsTrigger> : null}
          {can("user:manage") || can("invitation:manage") ? <TabsTrigger value="members">Members</TabsTrigger> : null}
          <TabsTrigger value="roles">Roles</TabsTrigger>
          {can("billing:read") ? <TabsTrigger value="billing">Billing</TabsTrigger> : null}
          {can("audit:read") ? <TabsTrigger value="audit">Audit logs</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="profile">
          <ProfileTab />
        </TabsContent>
        <TabsContent value="security">
          <SecurityTab />
        </TabsContent>
        {can("settings:read") ? (
          <TabsContent value="workspace">
            <WorkspaceTab />
          </TabsContent>
        ) : null}
        {can("user:manage") || can("invitation:manage") ? (
          <TabsContent value="members">
            <MembersTab />
          </TabsContent>
        ) : null}
        <TabsContent value="roles">
          <RolesTab />
        </TabsContent>
        {can("billing:read") ? (
          <TabsContent value="billing">
            <BillingTab />
          </TabsContent>
        ) : null}
        {can("audit:read") ? (
          <TabsContent value="audit">
            <AuditTab />
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}

function ProfileTab() {
  const { session, refreshProfile } = useSession();
  const user = session?.user;
  const [firstName, setFirstName] = React.useState("");
  const [lastName, setLastName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [locale, setLocale] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!user) return;
    setFirstName(user.firstName ?? "");
    setLastName(user.lastName ?? "");
    setPhone(user.phone ?? "");
    setLocale(user.locale ?? "");
  }, [user]);

  const submit = async () => {
    const parsed = updateProfileSchema.safeParse({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phone.trim() || null,
      locale: locale.trim() || undefined,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.patch("/auth/me", parsed.data);
      await refreshProfile();
      toast.success("Profile updated");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Your profile</CardTitle>
        <CardDescription>
          {user?.email} · {session?.tenant?.name}
        </CardDescription>
      </CardHeader>
      <CardContent className="max-w-xl space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">First name</label>
            <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Last name</label>
            <Input value={lastName} onChange={(event) => setLastName(event.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Phone</label>
            <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Locale</label>
            <Input value={locale} onChange={(event) => setLocale(event.target.value)} placeholder="en-US" />
          </div>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <Button onClick={() => void submit()} disabled={saving}>
          {saving ? "Saving…" : "Save profile"}
        </Button>
      </CardContent>
    </Card>
  );
}

function SecurityTab() {
  const [currentPassword, setCurrentPassword] = React.useState("");
  const [newPassword, setNewPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  const submit = async () => {
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.post("/auth/change-password", parsed.data);
      setCurrentPassword("");
      setNewPassword("");
      toast.success("Password changed — other sessions were signed out");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>Changing your password signs out all other sessions.</CardDescription>
        </CardHeader>
        <CardContent className="max-w-md space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Current password</label>
            <Input
              type="password"
              value={currentPassword}
              autoComplete="current-password"
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">New password</label>
            <Input
              type="password"
              value={newPassword}
              autoComplete="new-password"
              onChange={(event) => setNewPassword(event.target.value)}
            />
            <p className="mt-1 text-xs text-muted-foreground">
              At least 10 characters with upper and lower case letters, a number and a symbol.
            </p>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button onClick={() => void submit()} disabled={saving}>
            {saving ? "Updating…" : "Change password"}
          </Button>
        </CardContent>
      </Card>
      <MfaSection />
      <SessionsSection />
    </div>
  );
}

function SessionsSection() {
  const queryClient = useQueryClient();
  const [revokeId, setRevokeId] = React.useState<string | null>(null);
  const [revokeAllOpen, setRevokeAllOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const sessions = useQuery({
    queryKey: ["auth", "sessions"],
    queryFn: () =>
      api.one<
        {
          id: string;
          ipAddress: string | null;
          userAgent: string | null;
          createdAt: string;
          expiresAt: string;
          current: boolean;
        }[]
      >("/auth/sessions"),
  });

  const revoke = async () => {
    if (!revokeId) return;
    setBusy(true);
    try {
      await api.delete(`/auth/sessions/${revokeId}`);
      toast.success("Session revoked");
      setRevokeId(null);
      await queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const revokeAll = async () => {
    setBusy(true);
    try {
      await api.delete("/auth/sessions");
      toast.success("Other sessions signed out");
      setRevokeAllOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["auth", "sessions"] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const rows = sessions.data ?? [];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Active sessions</CardTitle>
        <CardDescription>Review where your account is signed in and revoke sessions you no longer use.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {sessions.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading sessions…</p>
        ) : sessions.isError ? (
          <ErrorState message={errorMessage(sessions.error)} onRetry={() => sessions.refetch()} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No active sessions found.</p>
        ) : (
          rows.map((item) => (
            <div key={item.id} className="flex flex-col gap-3 rounded-md border p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-1 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-medium">{item.userAgent || "Unknown device"}</p>
                  {item.current ? <Badge variant="success">Current session</Badge> : null}
                </div>
                <p className="text-xs text-muted-foreground">
                  {item.ipAddress || "Unknown IP"} · signed in {formatDateTime(item.createdAt)} · expires {formatDateTime(item.expiresAt)}
                </p>
              </div>
              {!item.current ? (
                <Button variant="outline" size="sm" onClick={() => setRevokeId(item.id)}>
                  Revoke
                </Button>
              ) : null}
            </div>
          ))
        )}
        {rows.some((item) => !item.current) ? (
          <div className="flex justify-end">
            <Button variant="outline" size="sm" onClick={() => setRevokeAllOpen(true)}>
              Sign out other sessions
            </Button>
          </div>
        ) : null}
      </CardContent>
      <ConfirmDialog
        open={revokeAllOpen}
        onOpenChange={setRevokeAllOpen}
        title="Sign out other sessions"
        description="Every other device will be signed out immediately and their refresh tokens will no longer work."
        confirmLabel={busy ? "Signing out…" : "Sign out other sessions"}
        destructive
        onConfirm={revokeAll}
      />
      <ConfirmDialog
        open={Boolean(revokeId)}
        onOpenChange={(open) => {
          if (!open) setRevokeId(null);
        }}
        title="Revoke session"
        description="This device will be signed out immediately and its refresh token will no longer work."
        confirmLabel={busy ? "Revoking…" : "Revoke session"}
        destructive
        onConfirm={revoke}
      />
    </Card>
  );
}

function MfaSection() {
  const { refreshProfile } = useSession();
  const queryClient = useQueryClient();
  const statusQuery = useQuery({
    queryKey: ["auth", "mfa", "status"],
    queryFn: () =>
      api.one<{
        enabled: boolean;
        pending: boolean;
        enabledAt: string | null;
        recoveryCodesRemaining: number;
        tenantRequired: boolean;
      }>("/auth/mfa/status"),
  });
  const [enrollment, setEnrollment] = React.useState<{
    secret: string;
    otpauthUrl: string;
    issuer: string;
    expiresAt: string;
  } | null>(null);
  const [confirmCode, setConfirmCode] = React.useState("");
  const [recoveryCodes, setRecoveryCodes] = React.useState<string[] | null>(null);
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["auth", "mfa", "status"] });
    await refreshProfile();
  };

  const startEnrollment = async () => {
    setBusy(true);
    setError(null);
    setRecoveryCodes(null);
    try {
      const result = await api.post<{
        data: { secret: string; otpauthUrl: string; issuer: string; expiresAt: string };
      }>("/auth/mfa/enroll", {});
      setEnrollment(result.data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmEnrollment = async () => {
    if (!/^\d{6}$/.test(confirmCode.trim())) {
      setError("Enter the 6-digit code from your authenticator app");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.post<{ data: { enabled: true; recoveryCodes: string[] } }>("/auth/mfa/confirm", {
        code: confirmCode.trim(),
      });
      setRecoveryCodes(result.data.recoveryCodes);
      setEnrollment(null);
      setConfirmCode("");
      await invalidate();
      toast.success("Two-factor authentication enabled");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const disableMfa = async () => {
    if (!password || !code.trim()) {
      setError("Enter your password and an authenticator or recovery code");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.post("/auth/mfa/disable", { password, code: code.trim() });
      setPassword("");
      setCode("");
      setRecoveryCodes(null);
      await invalidate();
      toast.success("Two-factor authentication disabled");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const regenerateCodes = async () => {
    if (!password || !code.trim()) {
      setError("Enter your password and an authenticator or recovery code");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await api.post<{ data: { recoveryCodes: string[] } }>(
        "/auth/mfa/recovery-codes/regenerate",
        { password, code: code.trim() },
      );
      setRecoveryCodes(result.data.recoveryCodes);
      setPassword("");
      setCode("");
      await invalidate();
      toast.success("Recovery codes regenerated");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const status = statusQuery.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Two-factor authentication
          {status ? <StatusBadge status={status.enabled ? "ACTIVE" : "DISABLED"} /> : null}
        </CardTitle>
        <CardDescription>
          Protect your account with a time-based authenticator app and one-time recovery codes.
        </CardDescription>
      </CardHeader>
      <CardContent className="max-w-xl space-y-4">
        {statusQuery.isError ? (
          <ErrorState message={errorMessage(statusQuery.error)} onRetry={() => statusQuery.refetch()} />
        ) : null}
        {status ? (
          <p className="text-sm text-muted-foreground">
            {status.enabled
              ? `Enabled${status.enabledAt ? ` on ${formatDate(status.enabledAt)}` : ""} · ${status.recoveryCodesRemaining} recovery code${status.recoveryCodesRemaining === 1 ? "" : "s"} remaining`
              : "Not enabled. Add an authenticator app for an extra sign-in step."}
            {status.tenantRequired ? " This workspace requires two-factor authentication." : ""}
          </p>
        ) : null}
        {recoveryCodes ? (
          <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm">
            <p className="mb-2 font-medium">Save these recovery codes now. They will not be shown again.</p>
            <div className="grid grid-cols-2 gap-1 font-mono text-xs sm:grid-cols-4">
              {recoveryCodes.map((value) => (
                <span key={value}>{value}</span>
              ))}
            </div>
          </div>
        ) : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {!status?.enabled && !enrollment ? (
          <Button onClick={() => void startEnrollment()} disabled={busy || statusQuery.isLoading}>
            {busy ? "Preparing…" : "Enable two-factor authentication"}
          </Button>
        ) : null}
        {enrollment ? (
          <div className="space-y-3 rounded-md border p-3 text-sm">
            <p className="font-medium">1. Add this account to your authenticator app</p>
            <p className="text-muted-foreground">
              Enter the setup key manually or open the provisioning URI in an authenticator that supports it.
            </p>
            <div className="space-y-2">
              <div>
                <span className="text-xs font-medium text-muted-foreground">Setup key</span>
                <p className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">{enrollment.secret}</p>
              </div>
              <div>
                <span className="text-xs font-medium text-muted-foreground">Provisioning URI</span>
                <p className="break-all rounded bg-muted px-2 py-1 font-mono text-xs">{enrollment.otpauthUrl}</p>
              </div>
            </div>
            <p className="font-medium">2. Enter the 6-digit code from the app</p>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={confirmCode}
                onChange={(event) => setConfirmCode(event.target.value)}
                placeholder="123456"
                inputMode="numeric"
                autoComplete="one-time-code"
                className="max-w-[180px]"
              />
              <Button onClick={() => void confirmEnrollment()} disabled={busy}>
                {busy ? "Confirming…" : "Confirm and enable"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setEnrollment(null);
                  setConfirmCode("");
                  setError(null);
                }}
                disabled={busy}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
        {status?.enabled ? (
          <div className="space-y-3 border-t pt-4">
            <p className="text-sm font-medium">Manage two-factor authentication</p>
            <p className="text-xs text-muted-foreground">
              Confirm with your password and a current authenticator code (or a recovery code).
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Current password"
                autoComplete="current-password"
              />
              <Input
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="Authentication or recovery code"
                autoComplete="one-time-code"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => void regenerateCodes()} disabled={busy}>
                Regenerate recovery codes
              </Button>
              {!status?.tenantRequired ? (
                <Button variant="destructive" onClick={() => void disableMfa()} disabled={busy}>
                  Disable two-factor authentication
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function WorkspaceTab() {
  const { can } = useSession();
  const canManage = can("settings:manage");
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["settings", "workspace"],
    queryFn: () =>
      api.one<{
        companyName: string;
        slug: string;
        status: string;
        timezone: string;
        currency: string;
        locale: string;
        weekStartDay: number;
        fiscalYearStartMonth: number;
        dateFormat: string;
        features: Record<string, boolean>;
        branding: { primaryColor?: string; logoUrl?: string | null };
      }>("/settings"),
  });

  const [form, setForm] = React.useState({
    companyName: "",
    timezone: "",
    currency: "",
    locale: "",
    weekStartDay: "1",
    fiscalYearStartMonth: "1",
    dateFormat: "YYYY-MM-DD",
    primaryColor: "",
    logoUrl: "",
    features: {} as Record<string, boolean>,
  });
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    const data = query.data;
    if (!data) return;
    setForm({
      companyName: data.companyName ?? "",
      timezone: data.timezone ?? "",
      currency: data.currency ?? "",
      locale: data.locale ?? "",
      weekStartDay: String(data.weekStartDay ?? 1),
      fiscalYearStartMonth: String(data.fiscalYearStartMonth ?? 1),
      dateFormat: data.dateFormat ?? "YYYY-MM-DD",
      primaryColor: data.branding?.primaryColor ?? "",
      logoUrl: data.branding?.logoUrl ?? "",
      features: { ...(data.features ?? {}) },
    });
  }, [query.data]);

  const featureKeys = React.useMemo(() => {
    const keys = new Set(FEATURE_FLAGS);
    for (const key of Object.keys(form.features)) keys.add(key);
    return [...keys];
  }, [form.features]);

  const submit = async () => {
    const parsed = settingsUpdateSchema.safeParse({
      companyName: form.companyName.trim(),
      timezone: form.timezone.trim(),
      currency: form.currency.trim().toUpperCase(),
      locale: form.locale.trim(),
      weekStartDay: form.weekStartDay,
      fiscalYearStartMonth: form.fiscalYearStartMonth,
      dateFormat: form.dateFormat.trim(),
      features: form.features,
      branding: {
        primaryColor: form.primaryColor.trim() || undefined,
        logoUrl: form.logoUrl.trim() || null,
      },
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.patch("/settings", parsed.data);
      toast.success("Workspace settings saved");
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (query.isError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Workspace settings</CardTitle>
        <CardDescription>
          {query.data ? `${query.data.companyName} (${query.data.slug}) · ${query.data.status}` : "Loading…"}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm font-medium">Company name</label>
            <Input
              value={form.companyName}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, companyName: event.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Timezone</label>
            <Input
              value={form.timezone}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, timezone: event.target.value })}
              placeholder="UTC"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Currency</label>
            <Input
              value={form.currency}
              disabled={!canManage}
              maxLength={3}
              onChange={(event) => setForm({ ...form, currency: event.target.value.toUpperCase() })}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Locale</label>
            <Input
              value={form.locale}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, locale: event.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Week starts on</label>
            <Select
              value={form.weekStartDay}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, weekStartDay: event.target.value })}
            >
              {["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day, index) => (
                <option key={day} value={String(index)}>
                  {day}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Fiscal year starts (month)</label>
            <Input
              type="number"
              min={1}
              max={12}
              value={form.fiscalYearStartMonth}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, fiscalYearStartMonth: event.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Date format</label>
            <Select
              value={form.dateFormat}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, dateFormat: event.target.value })}
            >
              {["YYYY-MM-DD", "DD/MM/YYYY", "MM/DD/YYYY", "DD MMM YYYY"].map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Brand primary color</label>
            <Input
              value={form.primaryColor}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, primaryColor: event.target.value })}
              placeholder="#2563eb"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-sm font-medium">Logo URL</label>
            <Input
              value={form.logoUrl}
              disabled={!canManage}
              onChange={(event) => setForm({ ...form, logoUrl: event.target.value })}
              placeholder="https://example.com/logo.png"
            />
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">Feature flags</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {featureKeys.map((key) => (
              <label key={key} className="flex items-center gap-2 text-sm">
                <Checkbox
                  checked={Boolean(form.features[key])}
                  disabled={!canManage}
                  onChange={(event) =>
                    setForm({ ...form, features: { ...form.features, [key]: event.target.checked } })
                  }
                />
                {key}
              </label>
            ))}
          </div>
        </div>

        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        {canManage ? (
          <Button onClick={() => void submit()} disabled={saving || query.isLoading}>
            {saving ? "Saving…" : "Save settings"}
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

interface RoleBrief {
  id: string;
  name: string;
  slug: string;
  dataScope?: string;
  isSystem?: boolean;
  description?: string | null;
  permissionIds?: string[];
}

function useRoles() {
  return useQuery({
    queryKey: ["access", "roles"],
    queryFn: () => api.one<RoleBrief[]>("/roles"),
  });
}

function MembersTab() {
  const { can } = useSession();
  const canManageMembers = can("user:manage");
  const canManageInvites = can("invitation:manage");
  const queryClient = useQueryClient();
  const [editMember, setEditMember] = React.useState<Record<string, any> | null>(null);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [revokeRow, setRevokeRow] = React.useState<Record<string, any> | null>(null);
  const [inviteLink, setInviteLink] = React.useState<string | null>(null);

  const rolesQuery = useRoles();
  const roles = React.useMemo(() => rolesQuery.data ?? [], [rolesQuery.data]);
  const membersQuery = useQuery({
    queryKey: ["access", "members"],
    queryFn: () => api.one<Record<string, any>[]>("/members"),
    enabled: canManageMembers,
  });
  const invitationsQuery = useQuery({
    queryKey: ["access", "invitations"],
    queryFn: () => api.one<Record<string, any>[]>("/invitations"),
    enabled: canManageInvites,
  });

  const inviteFields: FieldDef[] = React.useMemo(
    () => [
      { name: "email", label: "Email", type: "email", required: true, full: true },
      { name: "firstName", label: "First name" },
      { name: "lastName", label: "Last name" },
      {
        name: "roleId",
        label: "Role",
        type: "select",
        required: true,
        options: roles.filter((role) => role.slug !== "owner").map((role) => ({ value: role.id, label: role.name })),
      },
    ],
    [roles],
  );

  const memberColumns: Column<Record<string, any>>[] = [
    {
      key: "user",
      label: "Member",
      render: (row) => (
        <div>
          <p className="font-medium">{row.user ? fullName(row.user) : "—"}</p>
          <p className="text-xs text-muted-foreground">{row.user?.email ?? ""}</p>
        </div>
      ),
    },
    {
      key: "roles",
      label: "Roles",
      render: (row) => (
        <div className="flex flex-wrap gap-1">
          {(row.roles ?? []).map((role: RoleBrief) => (
            <StatusBadge key={role.id} status={role.name} />
          ))}
        </div>
      ),
    },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "createdAt", label: "Joined", render: (row) => formatDate(row.createdAt) },
  ];
  if (canManageMembers) {
    memberColumns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right",
      render: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setEditMember(row)}>
          <Pencil className="h-3.5 w-3.5" />
          Edit
        </Button>
      ),
    });
  }

  const invitationColumns: Column<Record<string, any>>[] = [
    {
      key: "email",
      label: "Invitation",
      render: (row) => (
        <div>
          <p className="font-medium">{row.email}</p>
          <p className="text-xs text-muted-foreground">
            {[row.firstName, row.lastName].filter(Boolean).join(" ") || "—"}
          </p>
        </div>
      ),
    },
    { key: "role", label: "Role", render: (row) => row.role?.name ?? "—" },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "expiresAt", label: "Expires", render: (row) => formatDateTime(row.expiresAt) },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right",
      render: (row) =>
        row.status === "PENDING" ? (
          <Button variant="ghost" size="sm" onClick={() => setRevokeRow(row)}>
            Revoke
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-4">
      {canManageMembers ? (
        <Card>
          <CardHeader>
            <CardTitle>Members</CardTitle>
            <CardDescription>Users with access to this workspace</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {membersQuery.isError ? (
              <div className="p-4">
                <ErrorState message={errorMessage(membersQuery.error)} onRetry={() => membersQuery.refetch()} />
              </div>
            ) : (
              <DataTable
                columns={memberColumns}
                rows={membersQuery.data}
                loading={membersQuery.isLoading}
                emptyMessage="No members found"
              />
            )}
          </CardContent>
        </Card>
      ) : null}

      {canManageInvites ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Invitations</CardTitle>
              <CardDescription>Pending and accepted workspace invitations</CardDescription>
            </div>
            <Button size="sm" onClick={() => setInviteOpen(true)}>
              <Plus className="h-4 w-4" />
              Invite member
            </Button>
          </CardHeader>
          <CardContent className="space-y-3 p-0">
            {inviteLink ? (
              <div className="mx-4 mt-4 rounded-md border bg-muted/40 p-3 text-xs">
                <p className="font-medium">Invitation link</p>
                <p className="mt-1 break-all font-mono">{inviteLink}</p>
              </div>
            ) : null}
            {invitationsQuery.isError ? (
              <div className="p-4">
                <ErrorState message={errorMessage(invitationsQuery.error)} onRetry={() => invitationsQuery.refetch()} />
              </div>
            ) : (
              <DataTable
                columns={invitationColumns}
                rows={invitationsQuery.data}
                loading={invitationsQuery.isLoading}
                emptyMessage="No invitations yet"
              />
            )}
          </CardContent>
        </Card>
      ) : null}

      <FormDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        title="Invite member"
        fields={inviteFields}
        schema={inviteMemberSchema}
        submitLabel="Send invitation"
        onSubmit={async (values) => {
          const result = await api.post<{ data: { inviteLink?: string; email: string } }>("/invitations", values);
          setInviteLink(result.data.inviteLink ?? null);
          toast.success(`Invitation created for ${result.data.email}`);
          await queryClient.invalidateQueries({ queryKey: ["access", "invitations"] });
          setInviteOpen(false);
        }}
      />

      <MemberDialog
        member={editMember}
        roles={roles}
        onClose={() => setEditMember(null)}
        onSaved={async () => {
          setEditMember(null);
          await queryClient.invalidateQueries({ queryKey: ["access", "members"] });
        }}
      />

      <ConfirmDialog
        open={Boolean(revokeRow)}
        onOpenChange={(open) => {
          if (!open) setRevokeRow(null);
        }}
        title="Revoke invitation"
        description={revokeRow ? `Revoke invitation for ${revokeRow.email}?` : ""}
        confirmLabel="Revoke"
        destructive
        onConfirm={async () => {
          if (!revokeRow) return;
          await api.delete(`/invitations/${revokeRow.id}`);
          toast.success("Invitation revoked");
          await queryClient.invalidateQueries({ queryKey: ["access", "invitations"] });
        }}
      />
    </div>
  );
}

function MemberDialog({
  member,
  roles,
  onClose,
  onSaved,
}: {
  member: Record<string, any> | null;
  roles: RoleBrief[];
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [status, setStatus] = React.useState("ACTIVE");
  const [roleIds, setRoleIds] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!member) return;
    setStatus(member.status ?? "ACTIVE");
    setRoleIds((member.roles ?? []).map((role: RoleBrief) => role.id));
    setError(null);
  }, [member]);

  const toggleRole = (roleId: string, checked: boolean) => {
    setRoleIds((current) => (checked ? [...new Set([...current, roleId])] : current.filter((id) => id !== roleId)));
  };

  const submit = async () => {
    if (!member) return;
    const parsed = updateMemberSchema.safeParse({ status, roleIds });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Select at least one role");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await api.patch(`/members/${member.id}`, parsed.data);
      toast.success("Member updated");
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={Boolean(member)} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit member</DialogTitle>
          <DialogDescription>{member?.user?.email}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Status</label>
            <Select value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
            </Select>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Roles</p>
            <div className="space-y-2">
              {roles.map((role) => (
                <label key={role.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={roleIds.includes(role.id)}
                    onChange={(event) => toggleRole(role.id, event.target.checked)}
                  />
                  <span>{role.name}</span>
                  <span className="text-xs text-muted-foreground">({role.dataScope})</span>
                </label>
              ))}
            </div>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={saving}>
            <Check className="h-4 w-4" />
            {saving ? "Saving…" : "Save member"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface PermissionRow {
  id: string;
  key: string;
  module: string;
  action: string;
  description: string;
}

function RolesTab() {
  const { can } = useSession();
  const canManage = can("role:manage");
  const queryClient = useQueryClient();
  const rolesQuery = useRoles();
  const permissionsQuery = useQuery({
    queryKey: ["access", "permissions"],
    queryFn: () => api.one<PermissionRow[]>("/permissions"),
  });
  const [dialogRole, setDialogRole] = React.useState<RoleBrief | null | undefined>(undefined);
  const [deleteRole, setDeleteRole] = React.useState<RoleBrief | null>(null);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["access", "roles"] });

  const columns: Column<RoleBrief>[] = [
    {
      key: "name",
      label: "Role",
      render: (row) => (
        <div>
          <p className="font-medium">{row.name}</p>
          <p className="text-xs text-muted-foreground">{row.slug}</p>
        </div>
      ),
    },
    { key: "dataScope", label: "Data scope" },
    {
      key: "type",
      label: "Type",
      render: (row) => <StatusBadge status={row.isSystem ? "SYSTEM" : "CUSTOM"} />,
    },
    {
      key: "permissions",
      label: "Permissions",
      render: (row) => <span>{row.permissionIds?.length ?? 0} granted</span>,
    },
    { key: "description", label: "Description", render: (row) => row.description || "—" },
  ];
  if (canManage) {
    columns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) =>
        row.isSystem ? (
          <span className="text-xs text-muted-foreground">Read-only</span>
        ) : (
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="sm" onClick={() => setDialogRole(row)}>
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDeleteRole(row)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Roles & permissions</CardTitle>
          <CardDescription>System roles are immutable; create custom roles for your workspace</CardDescription>
        </div>
        {canManage ? (
          <Button size="sm" onClick={() => setDialogRole(null)}>
            <Plus className="h-4 w-4" />
            New role
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        {rolesQuery.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(rolesQuery.error)} onRetry={() => rolesQuery.refetch()} />
          </div>
        ) : (
          <DataTable columns={columns} rows={rolesQuery.data} loading={rolesQuery.isLoading} emptyMessage="No roles found" />
        )}
      </CardContent>

      {canManage ? (
        <>
          <RoleDialog
            role={dialogRole ?? null}
            open={dialogRole !== undefined}
            permissions={permissionsQuery.data ?? []}
            onClose={() => setDialogRole(undefined)}
            onSaved={async () => {
              setDialogRole(undefined);
              await invalidate();
            }}
          />
          <ConfirmDialog
            open={Boolean(deleteRole)}
            onOpenChange={(open) => {
              if (!open) setDeleteRole(null);
            }}
            title="Delete role"
            description={deleteRole ? `Delete role "${deleteRole.name}"? It must not be assigned to any member.` : ""}
            confirmLabel="Delete"
            destructive
            onConfirm={async () => {
              if (!deleteRole) return;
              await api.delete(`/roles/${deleteRole.id}`);
              toast.success("Role deleted");
              await invalidate();
            }}
          />
        </>
      ) : null}
    </Card>
  );
}

function RoleDialog({
  open,
  role,
  permissions,
  onClose,
  onSaved,
}: {
  open: boolean;
  role: RoleBrief | null;
  permissions: PermissionRow[];
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [dataScope, setDataScope] = React.useState("SELF");
  const [selectedKeys, setSelectedKeys] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName(role?.name ?? "");
    setSlug(role?.slug ?? "");
    setDescription(role?.description ?? "");
    setDataScope(role?.dataScope ?? "SELF");
    const idToKey = new Map(permissions.map((permission) => [permission.id, permission.key]));
    const keys = (role?.permissionIds ?? [])
      .map((value) => idToKey.get(value) ?? (permissions.some((permission) => permission.key === value) ? value : null))
      .filter((value): value is string => Boolean(value));
    setSelectedKeys(keys);
    setError(null);
  }, [open, role, permissions]);

  const grouped = React.useMemo(() => {
    const map = new Map<string, PermissionRow[]>();
    for (const permission of permissions) {
      const list = map.get(permission.module) ?? [];
      list.push(permission);
      map.set(permission.module, list);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [permissions]);

  const toggle = (key: string, checked: boolean) => {
    setSelectedKeys((current) =>
      checked ? [...new Set([...current, key])] : current.filter((item) => item !== key),
    );
  };

  const submit = async () => {
    const payload = {
      name: name.trim(),
      slug: slug.trim(),
      description: description.trim() || undefined,
      dataScope,
      permissionIds: selectedKeys,
    };
    const schema = role ? updateRoleSchema : createRoleSchema;
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check the form");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (role) await api.patch(`/roles/${role.id}`, parsed.data);
      else await api.post("/roles", parsed.data);
      toast.success(role ? "Role updated" : "Role created");
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{role ? "Edit role" : "New custom role"}</DialogTitle>
          <DialogDescription>Assign permissions and a data scope for this role.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Name</label>
              <Input value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Slug</label>
              <Input
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                placeholder="team_lead"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Data scope</label>
              <Select value={dataScope} onChange={(event) => setDataScope(event.target.value)}>
                {DATA_SCOPES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Description</label>
              <Input value={description} onChange={(event) => setDescription(event.target.value)} />
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Permissions ({selectedKeys.length} selected)</p>
            {permissions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No permissions available.</p>
            ) : (
              <div className="space-y-3">
                {grouped.map(([module, rows]) => (
                  <div key={module}>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {module}
                    </p>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {rows.map((permission) => (
                        <label key={permission.id} className="flex items-start gap-2 text-sm">
                          <Checkbox
                            checked={selectedKeys.includes(permission.key)}
                            onChange={(event) => toggle(permission.key, event.target.checked)}
                          />
                          <span>
                            <span className="font-mono text-xs">{permission.key}</span>
                            {permission.description ? (
                              <span className="block text-xs text-muted-foreground">{permission.description}</span>
                            ) : null}
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={saving}>
            <ShieldCheck className="h-4 w-4" />
            {saving ? "Saving…" : role ? "Save role" : "Create role"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BillingTab() {
  const { can } = useSession();
  const canManage = can("billing:manage");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [changeOpen, setChangeOpen] = React.useState(false);
  const [invoiceOpen, setInvoiceOpen] = React.useState(false);
  const [payRow, setPayRow] = React.useState<Record<string, any> | null>(null);
  const [voidRow, setVoidRow] = React.useState<Record<string, any> | null>(null);

  const subscriptionQuery = useQuery({
    queryKey: ["billing", "subscription"],
    queryFn: () =>
      api.one<{
        subscription: Record<string, any> | null;
        plan: Record<string, any> | null;
        usage: { activeMemberships: number; activeEmployees: number };
      }>("/billing/subscription"),
  });
  const plansQuery = useQuery({
    queryKey: ["billing", "plans"],
    queryFn: () => api.one<Record<string, any>[]>("/billing/plans"),
  });
  const invoiceParams = { page, pageSize: 20, status: status || undefined };
  const invoicesQuery = useQuery({
    queryKey: ["billing", "invoices", invoiceParams],
    queryFn: () => api.list<Record<string, any>>("/billing/invoices", invoiceParams),
  });

  const plans = React.useMemo(() => plansQuery.data ?? [], [plansQuery.data]);
  const bundle = subscriptionQuery.data;
  const subscription = bundle?.subscription ?? null;
  const plan = bundle?.plan ?? null;

  const changeFields: FieldDef[] = React.useMemo(
    () => [
      {
        name: "planId",
        label: "Plan",
        type: "select",
        required: true,
        options: plans
          .filter((item) => item.isActive || item.id === subscription?.planId)
          .map((item) => ({
            value: item.id,
            label: `${item.name} (${item.code}) — ${formatCurrency(item.priceMonthly, "USD")}/mo`,
          })),
      },
      { name: "seats", label: "Seats", type: "number", required: true, min: 1 },
      {
        name: "billingCycle",
        label: "Billing cycle",
        type: "select",
        required: true,
        options: [
          { value: "MONTHLY", label: "Monthly" },
          { value: "ANNUAL", label: "Annual" },
        ],
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: true,
        options: [
          { value: "TRIAL", label: "Trial" },
          { value: "ACTIVE", label: "Active" },
          { value: "PAST_DUE", label: "Past due" },
          { value: "CANCELLED", label: "Cancelled" },
        ],
      },
    ],
    [plans, subscription],
  );

  const invoiceFields: FieldDef[] = React.useMemo(
    () => [{ name: "dueDate", label: "Due date", type: "date" }],
    [],
  );

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["billing"] });
  };

  const invoiceColumns: Column<Record<string, any>>[] = [
    { key: "number", label: "Invoice", render: (row) => <span className="font-medium">{row.number}</span> },
    { key: "amount", label: "Amount", render: (row) => formatCurrency(row.amount, row.currency) },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "dueDate", label: "Due", render: (row) => formatDate(row.dueDate) },
    { key: "paidAt", label: "Paid", render: (row) => (row.paidAt ? formatDate(row.paidAt) : "—") },
  ];
  if (canManage) {
    invoiceColumns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-1">
          {!["PAID", "VOID"].includes(row.status) ? (
            <Button variant="ghost" size="sm" onClick={() => setPayRow(row)}>
              Mark paid
            </Button>
          ) : null}
          {!["PAID", "VOID"].includes(row.status) ? (
            <Button variant="ghost" size="sm" onClick={() => setVoidRow(row)}>
              Void
            </Button>
          ) : null}
        </div>
      ),
    });
  }

  if (subscriptionQuery.isError) {
    return <ErrorState message={errorMessage(subscriptionQuery.error)} onRetry={() => subscriptionQuery.refetch()} />;
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Subscription</CardTitle>
            <CardDescription>Current plan, seats and workspace usage</CardDescription>
          </div>
          {canManage ? (
            <Button size="sm" onClick={() => setChangeOpen(true)} disabled={plans.length === 0}>
              Change plan
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          {subscriptionQuery.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading subscription…</p>
          ) : subscription && plan ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <p className="text-xs text-muted-foreground">Plan</p>
                <p className="font-medium">
                  {plan.name} <span className="text-xs text-muted-foreground">({plan.code})</span>
                </p>
                <p className="text-xs text-muted-foreground">{formatCurrency(plan.priceMonthly, "USD")}/month</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Status</p>
                <StatusBadge status={subscription.status} />
                <p className="mt-1 text-xs text-muted-foreground">
                  {subscription.billingCycle} · renews {formatDate(subscription.currentPeriodEnd)}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Usage</p>
                <p className="text-sm">
                  {subscription.seatsUsed ?? bundle?.usage.activeMemberships} / {subscription.seats} seats
                </p>
                <p className="text-sm">
                  {bundle?.usage.activeEmployees ?? 0} / {plan.employeeLimit} employees
                </p>
                <p className="text-xs text-muted-foreground">{plan.storageLimitMb} MB storage</p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No active subscription. Choose a plan to get started.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Invoices</CardTitle>
            <CardDescription>Subscription billing history</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className="w-40"
            >
              <option value="">All statuses</option>
              {["DRAFT", "OPEN", "PAID", "VOID", "PAST_DUE"].map((value) => (
                <option key={value} value={value}>
                  {value.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
            {canManage ? (
              <Button size="sm" onClick={() => setInvoiceOpen(true)} disabled={!subscription}>
                <Plus className="h-4 w-4" />
                Generate invoice
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {invoicesQuery.isError ? (
            <div className="p-4">
              <ErrorState message={errorMessage(invoicesQuery.error)} onRetry={() => invoicesQuery.refetch()} />
            </div>
          ) : (
            <>
              <DataTable
                columns={invoiceColumns}
                rows={invoicesQuery.data?.data}
                loading={invoicesQuery.isLoading}
                emptyMessage="No invoices yet"
              />
              <Pagination meta={invoicesQuery.data?.meta} page={page} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <FormDialog
        open={changeOpen}
        onOpenChange={setChangeOpen}
        title="Change subscription"
        fields={changeFields}
        schema={updateSubscriptionSchema}
        initialValues={{
          planId: subscription?.planId ?? plans[0]?.id ?? "",
          seats: String(subscription?.seats ?? 25),
          billingCycle: subscription?.billingCycle ?? "MONTHLY",
          status: subscription?.status ?? "ACTIVE",
        }}
        submitLabel="Update subscription"
        onSubmit={async (values) => {
          await api.put("/billing/subscription", values);
          toast.success("Subscription updated");
          await invalidate();
        }}
      />

      <FormDialog
        open={invoiceOpen}
        onOpenChange={setInvoiceOpen}
        title="Generate invoice"
        fields={invoiceFields}
        schema={createSubscriptionInvoiceSchema}
        submitLabel="Generate invoice"
        onSubmit={async (values) => {
          await api.post("/billing/invoices", values);
          toast.success("Invoice generated");
          await invalidate();
        }}
      />

      <ConfirmDialog
        open={Boolean(payRow)}
        onOpenChange={(open) => {
          if (!open) setPayRow(null);
        }}
        title="Mark invoice paid"
        description={payRow ? `Mark invoice ${payRow.number} (${formatCurrency(payRow.amount, payRow.currency)}) as paid?` : ""}
        confirmLabel="Mark paid"
        onConfirm={async () => {
          if (!payRow) return;
          await api.post(`/billing/invoices/${payRow.id}/pay`);
          toast.success("Invoice marked paid");
          await invalidate();
        }}
      />

      <ConfirmDialog
        open={Boolean(voidRow)}
        onOpenChange={(open) => {
          if (!open) setVoidRow(null);
        }}
        title="Void invoice"
        description={voidRow ? `Void invoice ${voidRow.number}?` : ""}
        confirmLabel="Void invoice"
        destructive
        onConfirm={async () => {
          if (!voidRow) return;
          await api.post(`/billing/invoices/${voidRow.id}/void`);
          toast.success("Invoice voided");
          await invalidate();
        }}
      />
    </div>
  );
}

function AuditTab() {
  const { page, setPage } = usePagination(20);
  const [searchInput, setSearchInput] = React.useState("");
  const search = useDebouncedValue(searchInput.trim());
  const [action, setAction] = React.useState("");
  const [entityType, setEntityType] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [verifying, setVerifying] = React.useState(false);
  const [verifyResult, setVerifyResult] = React.useState<{
    valid: boolean;
    checked: number;
    total: number;
    brokenAt: string | null;
    reason: string | null;
  } | null>(null);

  React.useEffect(() => {
    setPage(1);
  }, [search, action, entityType, from, to, setPage]);

  const params = {
    page,
    pageSize: 20,
    search: search || undefined,
    action: action.trim() || undefined,
    entityType: entityType.trim() || undefined,
    from: from || undefined,
    to: to || undefined,
  };
  const query = useQuery({
    queryKey: ["audit-logs", params],
    queryFn: () => api.list<Record<string, any>>("/audit-logs", params),
  });

  const verify = async () => {
    setVerifying(true);
    try {
      const result = await api.one<{ valid: boolean; checked: number; total: number; brokenAt: string | null; reason: string | null }>(
        "/audit-logs/verify",
      );
      setVerifyResult(result);
      if (result.valid) toast.success(`Audit chain intact (${result.checked} entries verified)`);
      else toast.error(`Audit chain broken at ${result.brokenAt}: ${result.reason}`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setVerifying(false);
    }
  };

  const columns: Column<Record<string, any>>[] = [
    { key: "createdAt", label: "When", render: (row) => formatDateTime(row.createdAt) },
    { key: "action", label: "Action", render: (row) => <span className="font-mono text-xs">{row.action}</span> },
    {
      key: "entity",
      label: "Entity",
      render: (row) => (
        <div>
          <p>{row.entityType}</p>
          <p className="text-xs text-muted-foreground">{row.entityId ?? "—"}</p>
        </div>
      ),
    },
    {
      key: "actor",
      label: "Actor",
      render: (row) =>
        row.actorUser ? `${fullName(row.actorUser)} (${row.actorUser.email})` : row.actorUserId ?? "System",
    },
    { key: "ipAddress", label: "IP", render: (row) => row.ipAddress ?? "—" },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right",
      render: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setDetailId(row.id)}>
          View
        </Button>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Audit logs</CardTitle>
          <CardDescription>Tamper-evident activity trail for this workspace</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={() => void verify()} disabled={verifying}>
          <ShieldCheck className="h-4 w-4" />
          {verifying ? "Verifying…" : "Verify hash chain"}
        </Button>
      </CardHeader>
      <CardContent className="space-y-3 p-0">
        {verifyResult ? (
          <div className="mx-4 mt-4 rounded-md border p-3 text-sm">
            {verifyResult.valid ? (
              <p className="text-emerald-600 dark:text-emerald-400">
                Audit hash chain verified: {verifyResult.checked} of {verifyResult.total} entries valid.
              </p>
            ) : (
              <p className="text-destructive">
                Chain broken at {verifyResult.brokenAt} ({verifyResult.reason}) after {verifyResult.checked} of{" "}
                {verifyResult.total} entries.
              </p>
            )}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2 px-4 pt-4">
          <Input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search action or entity"
            className="max-w-xs"
          />
          <Input
            value={action}
            onChange={(event) => setAction(event.target.value)}
            placeholder="Action contains"
            className="w-44"
          />
          <Input
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
            placeholder="Entity type"
            className="w-36"
          />
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="w-40" />
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="w-40" />
        </div>
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No audit entries" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <AuditDetailDialog id={detailId} onClose={() => setDetailId(null)} />
    </Card>
  );
}

function AuditDetailDialog({ id, onClose }: { id: string | null; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["audit-logs", "detail", id],
    queryFn: () => api.one<Record<string, any>>(`/audit-logs/${id}`),
    enabled: Boolean(id),
  });
  const row = query.data;

  const json = (value: unknown) => {
    if (value === null || value === undefined) return "—";
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  };

  return (
    <Dialog open={Boolean(id)} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Audit entry</DialogTitle>
          <DialogDescription>{row ? `${row.action} · ${formatDateTime(row.createdAt)}` : "Loading…"}</DialogDescription>
        </DialogHeader>
        {query.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : row ? (
          <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <p className="text-xs text-muted-foreground">Entity</p>
                <p>
                  {row.entityType} · {row.entityId ?? "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Actor</p>
                <p>{row.actorUser ? `${fullName(row.actorUser)} (${row.actorUser.email})` : row.actorUserId ?? "System"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Request ID</p>
                <p className="font-mono text-xs">{row.requestId ?? "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">IP address</p>
                <p>{row.ipAddress ?? "—"}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground">User agent</p>
                <p className="break-all text-xs">{row.userAgent ?? "—"}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs text-muted-foreground">Hash chain</p>
                <p className="break-all font-mono text-xs">{row.hash}</p>
                <p className="break-all font-mono text-xs text-muted-foreground">
                  prev: {row.previousHash ?? "genesis"}
                </p>
              </div>
            </div>
            {(["before", "after", "metadata"] as const).map((key) =>
              row[key] != null ? (
                <div key={key}>
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{key}</p>
                  <pre className="max-h-48 overflow-auto rounded-md border bg-muted/40 p-3 text-xs">{json(row[key])}</pre>
                </div>
              ) : null,
            )}
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
