"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  attendanceAdjustmentSchema,
  attendanceCheckInSchema,
  attendanceCheckOutSchema,
} from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useDebouncedValue, usePagination } from "@/lib/hooks";
import { useEmployeeOptions } from "@/lib/reference";
import { formatDate, formatDateTime, fullName, todayIso } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ErrorState, PageHeader, Spinner } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function AttendancePage() {
  const { can, canAny } = useSession();
  const canRead = canAny("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage");

  return (
    <>
      <PageHeader title="Attendance" description="Clock in and out, review timesheets and adjustments" />
      <Tabs defaultValue="today">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="today">Today</TabsTrigger>
          {canRead ? <TabsTrigger value="sessions">Sessions</TabsTrigger> : null}
          {canRead ? <TabsTrigger value="summaries">Summaries</TabsTrigger> : null}
          <TabsTrigger value="adjustments">Adjustments</TabsTrigger>
        </TabsList>
        <TabsContent value="today">
          <TodayTab />
        </TabsContent>
        {canRead ? (
          <>
            <TabsContent value="sessions">
              <SessionsTab />
            </TabsContent>
            <TabsContent value="summaries">
              <SummariesTab />
            </TabsContent>
          </>
        ) : null}
        <TabsContent value="adjustments">
          <AdjustmentsTab canApprove={can("attendance:approve")} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function TodayTab() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["attendance-today"],
    queryFn: () => api.one<{ activeSession: Record<string, any> | null; summary: Record<string, any> | null }>("/attendance/today"),
  });
  const [checkInOpen, setCheckInOpen] = React.useState(false);
  const [checkOutOpen, setCheckOutOpen] = React.useState(false);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["attendance-today"] });
    await queryClient.invalidateQueries({ queryKey: ["attendance-sessions"] });
    await queryClient.invalidateQueries({ queryKey: ["attendance-summaries"] });
  };

  if (query.isLoading) return <Spinner className="mt-6" />;
  if (query.isError) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;

  const today = query.data;
  const active = today?.activeSession;
  const summary = today?.summary;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Clock</CardTitle>
          <CardDescription>Record your working day</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {active ? (
            <>
              <div className="rounded-md border p-4">
                <p className="text-sm text-muted-foreground">Currently checked in</p>
                <p className="mt-1 text-2xl font-semibold">{formatDateTime(active.checkInAt)}</p>
                <p className="mt-1 text-sm text-muted-foreground">Source: {String(active.source).replace(/_/g, " ")}</p>
              </div>
              <Button onClick={() => setCheckOutOpen(true)}>Check out</Button>
            </>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">You are not currently checked in.</p>
              <Button onClick={() => setCheckInOpen(true)}>Check in</Button>
            </>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Today&apos;s summary</CardTitle>
          <CardDescription>Your latest recorded attendance day</CardDescription>
        </CardHeader>
        <CardContent>
          {summary ? (
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Status</dt>
                <dd className="mt-1">
                  <StatusBadge status={summary.status} />
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Date</dt>
                <dd className="mt-1 text-sm">{formatDate(summary.date)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Scheduled</dt>
                <dd className="mt-1 text-sm">{summary.scheduledMinutes ?? 0} min</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Worked</dt>
                <dd className="mt-1 text-sm">{summary.workedMinutes ?? 0} min</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Overtime</dt>
                <dd className="mt-1 text-sm">{summary.overtimeMinutes ?? 0} min</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No attendance recorded for today.</p>
          )}
        </CardContent>
      </Card>

      <FormDialog
        open={checkInOpen}
        onOpenChange={setCheckInOpen}
        title="Check in"
        fields={[{ name: "notes", label: "Notes", type: "textarea" }]}
        schema={attendanceCheckInSchema}
        initialValues={{ source: "WEB" }}
        submitLabel="Check in"
        onSubmit={async (values) => {
          await api.post("/attendance/check-in", values);
          toast.success("Checked in");
          await invalidate();
        }}
      />
      <FormDialog
        open={checkOutOpen}
        onOpenChange={setCheckOutOpen}
        title="Check out"
        fields={[{ name: "notes", label: "Notes", type: "textarea" }]}
        schema={attendanceCheckOutSchema}
        submitLabel="Check out"
        onSubmit={async (values) => {
          await api.post("/attendance/check-out", values);
          toast.success("Checked out");
          await invalidate();
        }}
      />
    </div>
  );
}

function SessionsTab() {
  const { canAny } = useSession();
  const { page, setPage, search, setSearch } = usePagination(20);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [status, setStatus] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const employees = useEmployeeOptions(canAny("attendance:read_all", "attendance:manage"));
  const employeeName = React.useMemo(
    () => new Map(employees.map((option) => [option.value, option.label])),
    [employees],
  );

  const params = {
    page,
    pageSize: 20,
    search: debouncedSearch || undefined,
    status: status || undefined,
    from: from || undefined,
    to: to || undefined,
  };

  const query = useQuery({
    queryKey: ["attendance-sessions", params],
    queryFn: () => api.list<Record<string, any>>("/attendance", params),
  });

  const columns: Column<Record<string, any>>[] = [
    {
      key: "employee",
      label: "Employee",
      render: (row) =>
        row.employee ? (
          <div>
            <p className="font-medium">{fullName(row.employee)}</p>
            <p className="text-xs text-muted-foreground">{row.employee.employeeNumber}</p>
          </div>
        ) : (
          employeeName.get(row.employeeId) ?? "—"
        ),
    },
    { key: "checkInAt", label: "Check in", render: (row) => formatDateTime(row.checkInAt) },
    { key: "checkOutAt", label: "Check out", render: (row) => (row.checkOutAt ? formatDateTime(row.checkOutAt) : "—") },
    { key: "workedMinutes", label: "Worked", render: (row) => (row.workedMinutes != null ? `${row.workedMinutes} min` : "—") },
    { key: "overtimeMinutes", label: "Overtime", render: (row) => `${row.overtimeMinutes ?? 0} min` },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "source", label: "Source", render: (row) => String(row.source).replace(/_/g, " ") },
  ];

  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
          <Input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search employee…"
            className="lg:w-64"
          />
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="lg:w-40"
          >
            <option value="">All statuses</option>
            {["ACTIVE", "COMPLETED", "ADJUSTED"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          <Input
            type="date"
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setPage(1);
            }}
            className="lg:w-40"
          />
          <Input
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
            className="lg:w-40"
          />
        </div>
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No attendance sessions" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function SummariesTab() {
  const { canAny } = useSession();
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const pagination = usePagination(20);
  const employees = useEmployeeOptions(canAny("attendance:read_all", "attendance:manage"));
  const employeeName = React.useMemo(
    () => new Map(employees.map((option) => [option.value, option.label])),
    [employees],
  );

  const query = useQuery({
    queryKey: ["attendance-summaries", { page: pagination.page, from, to }],
    queryFn: () =>
      api.list<Record<string, any>>("/attendance/summaries", {
        page: pagination.page,
        pageSize: 20,
        from: from || undefined,
        to: to || undefined,
      }),
  });

  const columns: Column<Record<string, any>>[] = [
    { key: "date", label: "Date", render: (row) => formatDate(row.date) },
    { key: "employee", label: "Employee", render: (row) => employeeName.get(row.employeeId) ?? "—" },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "scheduledMinutes", label: "Scheduled", render: (row) => `${row.scheduledMinutes ?? 0} min` },
    { key: "workedMinutes", label: "Worked", render: (row) => `${row.workedMinutes ?? 0} min` },
    { key: "overtimeMinutes", label: "Overtime", render: (row) => `${row.overtimeMinutes ?? 0} min` },
  ];

  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex flex-wrap gap-3 border-b p-4">
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="w-40" aria-label="From date" />
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="w-40" aria-label="To date" />
        </div>
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No attendance summaries" />
            <Pagination meta={query.data?.meta} page={pagination.page} onPageChange={pagination.setPage} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function AdjustmentsTab({ canApprove }: { canApprove: boolean }) {
  const queryClient = useQueryClient();
  const pagination = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [requestOpen, setRequestOpen] = React.useState(false);
  const [decision, setDecision] = React.useState<{ row: Record<string, any>; decision: "APPROVED" | "REJECTED" } | null>(null);
  const employees = useEmployeeOptions();
  const employeeName = React.useMemo(
    () => new Map(employees.map((option) => [option.value, option.label])),
    [employees],
  );

  const query = useQuery({
    queryKey: ["attendance-adjustments", { page: pagination.page, status }],
    queryFn: () =>
      api.list<Record<string, any>>("/attendance/adjustments", {
        page: pagination.page,
        pageSize: 20,
        status: status || undefined,
      }),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["attendance-adjustments"] });
    await queryClient.invalidateQueries({ queryKey: ["attendance-summaries"] });
    await queryClient.invalidateQueries({ queryKey: ["attendance-today"] });
  };

  const requestFields: FieldDef[] = React.useMemo(
    () => [
      { name: "employeeId", label: "Employee", type: "select", options: employees, help: "Leave blank to request for yourself." },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "requestedCheckInAt", label: "Requested check-in", type: "datetime-local", required: true },
      { name: "requestedCheckOutAt", label: "Requested check-out", type: "datetime-local", required: true },
      { name: "reason", label: "Reason", type: "textarea", required: true },
    ],
    [employees],
  );

  const columns: Column<Record<string, any>>[] = [
    { key: "date", label: "Date", render: (row) => formatDate(row.date) },
    { key: "employee", label: "Employee", render: (row) => employeeName.get(row.employeeId) ?? "—" },
    { key: "requestedCheckInAt", label: "Check in", render: (row) => formatDateTime(row.requestedCheckInAt) },
    { key: "requestedCheckOutAt", label: "Check out", render: (row) => formatDateTime(row.requestedCheckOutAt) },
    { key: "reason", label: "Reason", render: (row) => <span className="line-clamp-2">{row.reason}</span> },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
  ];

  if (canApprove) {
    columns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) =>
        row.status === "PENDING" ? (
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="sm" onClick={() => setDecision({ row, decision: "APPROVED" })}>
              Approve
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDecision({ row, decision: "REJECTED" })}>
              Reject
            </Button>
          </div>
        ) : null,
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Adjustment requests</CardTitle>
          <CardDescription>Correct a missed or incorrect attendance record</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              pagination.setPage(1);
            }}
            className="w-40"
          >
            <option value="">All statuses</option>
            {["PENDING", "APPROVED", "REJECTED"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          <Button size="sm" onClick={() => setRequestOpen(true)}>
            Request adjustment
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No adjustment requests" />
            <Pagination meta={query.data?.meta} page={pagination.page} onPageChange={pagination.setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        title="Request attendance adjustment"
        fields={requestFields}
        initialValues={{ date: todayIso() }}
        schema={attendanceAdjustmentSchema}
        wide
        submitLabel="Submit request"
        onSubmit={async (values) => {
          await api.post("/attendance/adjustments", values);
          toast.success("Adjustment requested");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(decision)}
        onOpenChange={(open) => {
          if (!open) setDecision(null);
        }}
        title={decision?.decision === "APPROVED" ? "Approve adjustment" : "Reject adjustment"}
        fields={[{ name: "note", label: "Note", type: "textarea" }]}
        submitLabel={decision?.decision === "APPROVED" ? "Approve" : "Reject"}
        onSubmit={async (values) => {
          if (!decision) return;
          await api.post(`/attendance/adjustments/${decision.row.id}/decision`, {
            ...values,
            decision: decision.decision,
          });
          toast.success(`Adjustment ${decision.decision.toLowerCase()}`);
          await invalidate();
        }}
      />
    </Card>
  );
}
