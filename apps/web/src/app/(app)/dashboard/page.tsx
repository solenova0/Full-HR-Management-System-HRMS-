"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Briefcase, CalendarDays, Clock, FileText, Plus, Users, Wallet } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { formatDateTime, formatTime, humanize } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { ErrorState, PageHeader, Spinner } from "@/components/ui/misc";

interface DashboardData {
  asOf: string;
  scope: { dataScope: string; visibleEmployeeCount: number | null };
  headcount: number;
  pendingLeaveRequests: number;
  openRequisitions: number;
  attendanceToday: { recorded: number; present: number; absent: number };
}

interface TodayAttendance {
  activeSession: Record<string, any> | null;
  summary: Record<string, any> | null;
}

function StatCard({
  label,
  value,
  hint,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between p-5">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
          {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
        </div>
        <span className="rounded-lg bg-primary/10 p-2 text-primary">
          <Icon className="h-5 w-5" />
        </span>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const { session, can } = useSession();
  const queryClient = useQueryClient();

  const dashboard = useQuery({
    queryKey: ["reports", "dashboard"],
    queryFn: () => api.one<DashboardData>("/reports/dashboard"),
    enabled: can("report:read"),
  });

  const hasEmployee = Boolean(session?.employee);
  const today = useQuery({
    queryKey: ["attendance", "today"],
    queryFn: () => api.one<TodayAttendance>("/attendance/today"),
    enabled: hasEmployee && can("attendance:read_self"),
  });

  const checkIn = useMutation({
    mutationFn: () => api.post("/attendance/check-in", { source: "WEB" }),
    onSuccess: () => {
      toast.success("Checked in");
      void queryClient.invalidateQueries({ queryKey: ["attendance", "today"] });
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
      void queryClient.invalidateQueries({ queryKey: ["reports", "dashboard"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const checkOut = useMutation({
    mutationFn: () => api.post("/attendance/check-out", {}),
    onSuccess: () => {
      toast.success("Checked out");
      void queryClient.invalidateQueries({ queryKey: ["attendance", "today"] });
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
      void queryClient.invalidateQueries({ queryKey: ["reports", "dashboard"] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const quickActions = [
    can("employee:create") ? { label: "Add employee", href: "/employees/new", icon: Plus } : null,
    can("leave:request") ? { label: "Request leave", href: "/leave", icon: CalendarDays } : null,
    can("document:read") ? { label: "Documents", href: "/documents", icon: FileText } : null,
    can("payroll:read_self") || can("payroll:read_all") ? { label: "Payroll", href: "/payroll", icon: Wallet } : null,
  ].filter(Boolean) as { label: string; href: string; icon: React.ComponentType<{ className?: string }> }[];

  const { activeSession, summary } = today.data ?? { activeSession: null, summary: null };

  return (
    <>
      <PageHeader
        title={`Welcome back, ${session?.user.firstName ?? "there"}`}
        description={`${session?.tenant.name} · ${session?.roles.map((role) => role.name).join(", ") || "Member"}`}
        actions={
          quickActions.length > 0 ? (
            <>
              {quickActions.map((action) => (
                <Button key={action.href} asChild variant="outline" size="sm">
                  <Link href={action.href}>
                    <action.icon className="h-4 w-4" />
                    {action.label}
                  </Link>
                </Button>
              ))}
            </>
          ) : null
        }
      />

      {can("report:read") ? (
        dashboard.isError ? (
          <ErrorState message={errorMessage(dashboard.error)} onRetry={() => dashboard.refetch()} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Headcount" value={dashboard.data?.headcount ?? "—"} hint={dashboard.data ? `As of ${dashboard.data.asOf}` : undefined} icon={Users} />
            <StatCard label="Pending leave requests" value={dashboard.data?.pendingLeaveRequests ?? "—"} hint="Awaiting a decision" icon={CalendarDays} />
            <StatCard label="Open requisitions" value={dashboard.data?.openRequisitions ?? "—"} hint="Active hiring" icon={Briefcase} />
            <StatCard
              label="Present today"
              value={dashboard.data ? `${dashboard.data.attendanceToday.present} / ${dashboard.data.attendanceToday.recorded}` : "—"}
              hint={dashboard.data ? `${dashboard.data.attendanceToday.absent} absent` : undefined}
              icon={Clock}
            />
          </div>
        )
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Today&apos;s attendance</CardTitle>
            <CardDescription>Self-service check-in and check-out</CardDescription>
          </CardHeader>
          <CardContent>
            {!hasEmployee ? (
              <p className="text-sm text-muted-foreground">
                Your account is not linked to an employee profile, so self-service attendance is unavailable.
              </p>
            ) : !can("attendance:read_self") ? (
              <p className="text-sm text-muted-foreground">You do not have permission to view attendance.</p>
            ) : today.isLoading ? (
              <Spinner />
            ) : today.isError ? (
              <ErrorState message={errorMessage(today.error)} onRetry={() => today.refetch()} />
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-lg border p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Status</p>
                  <div className="mt-2">
                    {activeSession ? (
                      <Badge variant="success">Working since {formatTime(activeSession.checkInAt)}</Badge>
                    ) : summary ? (
                      <StatusBadge status={summary.status} />
                    ) : (
                      <Badge variant="outline">Not checked in</Badge>
                    )}
                  </div>
                </div>
                <div className="rounded-lg border p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Latest check-in</p>
                  <p className="mt-2 text-sm font-medium">
                    {summary?.firstCheckInAt ? formatTime(summary.firstCheckInAt) : activeSession ? formatTime(activeSession.checkInAt) : "—"}
                  </p>
                </div>
                <div className="rounded-lg border p-4">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Worked minutes</p>
                  <p className="mt-2 text-sm font-medium">{summary?.workedMinutes ?? 0}</p>
                </div>
                <div className="flex flex-wrap gap-2 sm:col-span-3">
                  {!activeSession ? (
                    <Button onClick={() => checkIn.mutate()} disabled={checkIn.isPending}>
                      {checkIn.isPending ? "Checking in…" : "Check in"}
                    </Button>
                  ) : (
                    <Button onClick={() => checkOut.mutate()} disabled={checkOut.isPending} variant="outline">
                      {checkOut.isPending ? "Checking out…" : `Check out (in since ${formatTime(activeSession.checkInAt)})`}
                    </Button>
                  )}
                  <Button asChild variant="ghost">
                    <Link href="/attendance">View attendance</Link>
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your workspace</CardTitle>
            <CardDescription>Account and tenant details</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Signed in as</p>
              <p className="font-medium">
                {session?.user.firstName} {session?.user.lastName}
              </p>
              <p className="text-muted-foreground">{session?.user.email}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Company</p>
              <p className="font-medium">{session?.tenant.name}</p>
              <p className="text-muted-foreground">
                {session?.tenant.slug} · {session?.tenant.timezone} · {session?.tenant.currency}
              </p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Roles</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {session?.roles.map((role) => (
                  <Badge key={role.id} variant="secondary">
                    {role.name} · {humanize(role.dataScope)}
                  </Badge>
                ))}
              </div>
            </div>
            {dashboard.data ? (
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Data scope</p>
                <p className="font-medium">
                  {humanize(dashboard.data.scope.dataScope)}
                  {dashboard.data.scope.visibleEmployeeCount !== null
                    ? ` · ${dashboard.data.scope.visibleEmployeeCount} visible employees`
                    : " · all employees"}
                </p>
              </div>
            ) : null}
            <p className="pt-1 text-xs text-muted-foreground">Last refreshed {formatDateTime(new Date().toISOString())}</p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
