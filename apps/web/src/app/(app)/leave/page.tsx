"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  createLeavePolicySchema,
  createLeaveRequestSchema,
  createLeaveTypeSchema,
  leaveDecisionSchema,
  updateLeavePolicySchema,
  updateLeaveTypeSchema,
} from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useDebouncedValue, usePagination } from "@/lib/hooks";
import { useLeaveTypesOptions, useLocationsOptions, useEmployeeOptions } from "@/lib/reference";
import { formatDate, formatDateTime, fullName, todayIso } from "@/lib/utils";
import { CrudSection } from "@/components/crud-section";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const EMPLOYMENT_TYPE_OPTIONS = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY"].map((value) => ({
  value,
  label: value.replace(/_/g, " "),
}));

export default function LeavePage() {
  const { can, canAny, session } = useSession();
  const canRead = canAny(
    "leave:read_self",
    "leave:read_team",
    "leave:read_all",
    "leave:manage",
    "leave:approve",
    "leave:request",
  );
  const selfEmployeeId = session?.employee?.id ?? session?.membership?.employeeId ?? null;

  if (!canRead) {
    return (
      <>
        <PageHeader title="Leave" />
        <ErrorState message="You do not have permission to view leave information." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Leave" description="Balances, requests and approval workflow" />
      <Tabs defaultValue="balances">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="balances">Balances</TabsTrigger>
          <TabsTrigger value="requests">Requests</TabsTrigger>
          {can("leave:manage") ? <TabsTrigger value="config">Configuration</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="balances">
          <BalancesTab selfEmployeeId={selfEmployeeId} />
        </TabsContent>
        <TabsContent value="requests">
          <RequestsTab selfEmployeeId={selfEmployeeId} />
        </TabsContent>
        {can("leave:manage") ? (
          <TabsContent value="config">
            <LeaveConfig />
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}

function BalancesTab({ selfEmployeeId }: { selfEmployeeId: string | null }) {
  const { can } = useSession();
  const canPickEmployee = can("leave:read_all") || can("leave:manage");
  const employees = useEmployeeOptions(canPickEmployee);
  const [year, setYear] = React.useState(String(new Date().getFullYear()));
  const [employeeId, setEmployeeId] = React.useState("");

  const query = useQuery({
    queryKey: ["leave-balances", { year, employeeId }],
    queryFn: async () =>
      (
        await api.get<{ data: Record<string, any>[] }>("/leave/balances", {
          year: year || undefined,
          employeeId: employeeId || undefined,
        })
      ).data,
  });

  const columns: Column<Record<string, any>>[] = [
    {
      key: "leaveType",
      label: "Leave type",
      render: (row) => (
        <span className="inline-flex items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: row.leaveType?.color ?? "#2563eb" }}
          />
          <span className="font-medium">{row.leaveType?.name ?? "—"}</span>
        </span>
      ),
    },
    { key: "entitledDays", label: "Entitled", render: (row) => row.entitledDays ?? "0" },
    { key: "accruedDays", label: "Accrued", render: (row) => row.accruedDays ?? "0" },
    { key: "carryOverDays", label: "Carried over", render: (row) => row.carryOverDays ?? "0" },
    { key: "usedDays", label: "Used", render: (row) => row.usedDays ?? "0" },
    { key: "pendingDays", label: "Pending", render: (row) => row.pendingDays ?? "0" },
    { key: "availableDays", label: "Available", render: (row) => <span className="font-medium">{row.availableDays ?? "0"}</span> },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle>Leave balances</CardTitle>
          <CardDescription>
            {canPickEmployee ? "Select an employee or leave blank for your own balance." : "Your current leave balances."}
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-2">
          {canPickEmployee ? (
            <Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} className="w-56">
              <option value="">My balance</option>
              {employees.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          ) : null}
          <Input type="number" value={year} onChange={(event) => setYear(event.target.value)} className="w-28" aria-label="Year" />
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <DataTable
            columns={columns}
            rows={query.data}
            loading={query.isLoading}
            emptyMessage={selfEmployeeId ? "No leave balances for this year" : "No employee profile is linked to your account"}
          />
        )}
      </CardContent>
    </Card>
  );
}

function RequestsTab({ selfEmployeeId }: { selfEmployeeId: string | null }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const { page, setPage, search, setSearch } = usePagination(20);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [status, setStatus] = React.useState("");
  const [leaveTypeId, setLeaveTypeId] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const leaveTypes = useLeaveTypesOptions();
  const [requestOpen, setRequestOpen] = React.useState(false);
  const [decisionRow, setDecisionRow] = React.useState<Record<string, any> | null>(null);
  const [cancelRow, setCancelRow] = React.useState<Record<string, any> | null>(null);

  const params = {
    page,
    pageSize: 20,
    search: debouncedSearch || undefined,
    status: status || undefined,
    leaveTypeId: leaveTypeId || undefined,
    from: from || undefined,
    to: to || undefined,
  };

  const query = useQuery({
    queryKey: ["leave-requests", params],
    queryFn: () => api.list<Record<string, any>>("/leave/requests", params),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["leave-requests"] });
    await queryClient.invalidateQueries({ queryKey: ["leave-balances"] });
  };

  const requestFields: FieldDef[] = React.useMemo(
    () => [
      { name: "leaveTypeId", label: "Leave type", type: "select", required: true, options: leaveTypes },
      { name: "startDate", label: "Start date", type: "date", required: true },
      { name: "endDate", label: "End date", type: "date", required: true },
      { name: "reason", label: "Reason", type: "textarea", required: true },
      { name: "handoverNote", label: "Handover note", type: "textarea" },
      { name: "startHalfDay", label: "Start date is half day", type: "checkbox" },
      { name: "endHalfDay", label: "End date is half day", type: "checkbox" },
    ],
    [leaveTypes],
  );

  const decisionFields: FieldDef[] = React.useMemo(
    () => [
      {
        name: "decision",
        label: "Decision",
        type: "select",
        required: true,
        options: [
          { value: "APPROVED", label: "Approve" },
          { value: "REJECTED", label: "Reject" },
        ],
      },
      { name: "note", label: "Note", type: "textarea" },
    ],
    [],
  );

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
          "—"
        ),
    },
    {
      key: "leaveType",
      label: "Type",
      render: (row) => (
        <span className="inline-flex items-center gap-2">
          <span
            className="inline-block h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: row.leaveType?.color ?? "#2563eb" }}
          />
          {row.leaveType?.name ?? "—"}
        </span>
      ),
    },
    {
      key: "period",
      label: "Period",
      render: (row) => (
        <div>
          <p>
            {formatDate(row.startDate)} → {formatDate(row.endDate)}
          </p>
          <p className="text-xs text-muted-foreground">{row.totalDays} day(s)</p>
        </div>
      ),
    },
    { key: "reason", label: "Reason", render: (row) => <span className="line-clamp-2">{row.reason}</span> },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
  ];

  const showActions = can("leave:approve") || can("leave:manage") || can("leave:request");
  if (showActions) {
    columns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => {
        const isOwn = Boolean(selfEmployeeId) && row.employeeId === selfEmployeeId;
        const canDecide =
          can("leave:approve") && row.status === "PENDING" && (!isOwn || can("leave:manage"));
        const canCancel =
          (row.status === "PENDING" || row.status === "APPROVED") &&
          ((isOwn && can("leave:request")) || can("leave:manage"));
        if (!canDecide && !canCancel) return null;
        return (
          <div className="flex justify-end gap-1">
            {canDecide ? (
              <Button variant="ghost" size="sm" onClick={() => setDecisionRow(row)}>
                Decide
              </Button>
            ) : null}
            {canCancel ? (
              <Button variant="ghost" size="sm" onClick={() => setCancelRow(row)}>
                Cancel
              </Button>
            ) : null}
          </div>
        );
      },
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <CardTitle>Leave requests</CardTitle>
          <CardDescription>Submit and track time-off requests</CardDescription>
        </div>
        {can("leave:request") ? (
          <Button size="sm" onClick={() => setRequestOpen(true)}>
            Request leave
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search reason…"
            className="lg:w-56"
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
            {["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          <Select
            value={leaveTypeId}
            onChange={(event) => {
              setLeaveTypeId(event.target.value);
              setPage(1);
            }}
            className="lg:w-44"
          >
            <option value="">All types</option>
            {leaveTypes.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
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
            aria-label="From date"
          />
          <Input
            type="date"
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setPage(1);
            }}
            className="lg:w-40"
            aria-label="To date"
          />
        </div>
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No leave requests" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        title="Request leave"
        fields={requestFields}
        schema={createLeaveRequestSchema}
        initialValues={{ startDate: todayIso(), endDate: todayIso() }}
        wide
        submitLabel="Submit request"
        onSubmit={async (values) => {
          await api.post("/leave/requests", values);
          toast.success("Leave request submitted");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(decisionRow)}
        onOpenChange={(open) => {
          if (!open) setDecisionRow(null);
        }}
        title="Decide leave request"
        description={
          decisionRow
            ? `${decisionRow.employee ? fullName(decisionRow.employee) : "Employee"} · ${decisionRow.totalDays} day(s)`
            : undefined
        }
        fields={decisionFields}
        schema={leaveDecisionSchema}
        initialValues={{ decision: "APPROVED" }}
        submitLabel="Submit decision"
        onSubmit={async (values) => {
          if (!decisionRow) return;
          await api.post(`/leave/requests/${decisionRow.id}/decision`, values);
          toast.success(`Leave request ${values.decision === "APPROVED" ? "approved" : "rejected"}`);
          await invalidate();
        }}
      />

      <ConfirmDialog
        open={Boolean(cancelRow)}
        onOpenChange={(open) => {
          if (!open) setCancelRow(null);
        }}
        title="Cancel leave request?"
        description="The request will be cancelled and any reserved balance released."
        confirmLabel="Cancel request"
        destructive
        onConfirm={async () => {
          if (!cancelRow) return;
          await api.post(`/leave/requests/${cancelRow.id}/cancel`);
          toast.success("Leave request cancelled");
          await invalidate();
        }}
      />
    </Card>
  );
}

function LeaveConfig() {
  const queryClient = useQueryClient();
  const leaveTypes = useLeaveTypesOptions();
  const locations = useLocationsOptions();
  const typeName = React.useMemo(
    () => new Map(leaveTypes.map((option) => [option.value, option.label])),
    [leaveTypes],
  );
  const locationName = React.useMemo(
    () => new Map(locations.map((option) => [option.value, option.label])),
    [locations],
  );

  const onChanged = () => {
    void queryClient.invalidateQueries({ queryKey: ["ref", "leave-types"] });
    void queryClient.invalidateQueries({ queryKey: ["ref", "leave-policies"] });
  };

  const typeFields: FieldDef[] = React.useMemo(
    () => [
      { name: "name", label: "Name", required: true },
      { name: "code", label: "Code", required: true },
      { name: "color", label: "Colour", required: true, help: "Hex colour, e.g. #2563eb", placeholder: "#2563eb" },
      { name: "requiresDocumentAfterDays", label: "Requires document after (days)", type: "number", min: 0 },
      { name: "description", label: "Description", type: "textarea" },
      { name: "requiresApproval", label: "Requires approval", type: "checkbox" },
      { name: "allowHalfDay", label: "Allows half days", type: "checkbox" },
    ],
    [],
  );

  const policyFields: FieldDef[] = React.useMemo(
    () => [
      { name: "leaveTypeId", label: "Leave type", type: "select", required: true, options: leaveTypes },
      { name: "locationId", label: "Location", type: "select", options: locations, help: "Blank applies to all locations." },
      { name: "employmentType", label: "Employment type", type: "select", options: EMPLOYMENT_TYPE_OPTIONS, help: "Blank applies to all." },
      {
        name: "accrualMethod",
        label: "Accrual method",
        type: "select",
        required: true,
        options: [
          { value: "MONTHLY_ACCRUAL", label: "Monthly accrual" },
          { value: "ANNUAL_GRANT", label: "Annual grant" },
          { value: "PER_HOUR_WORKED", label: "Per hour worked" },
        ],
      },
      {
        name: "accrualFrequency",
        label: "Accrual frequency",
        type: "select",
        required: true,
        options: [
          { value: "MONTHLY", label: "Monthly" },
          { value: "ANNUAL", label: "Annual" },
          { value: "PER_PAY_PERIOD", label: "Per pay period" },
        ],
      },
      { name: "accrualRateDays", label: "Accrual rate (days)", type: "number", step: "0.01", min: 0 },
      { name: "entitlementDays", label: "Entitlement (days)", type: "number", step: "0.01", min: 0 },
      { name: "maxCarryOverDays", label: "Max carry over (days)", type: "number", step: "0.01", min: 0 },
      { name: "carryOverExpiryMonths", label: "Carry over expiry (months)", type: "number", min: 0 },
      { name: "effectiveFrom", label: "Effective from", type: "date", required: true },
      { name: "effectiveTo", label: "Effective to", type: "date" },
      { name: "probationEligible", label: "Probation employees eligible", type: "checkbox" },
      { name: "negativeBalanceAllowed", label: "Allow negative balance", type: "checkbox" },
    ],
    [leaveTypes, locations],
  );

  return (
    <div className="space-y-6">
      <CrudSection<Record<string, any>>
        title="Leave types"
        description="Categories of absence employees can request"
        endpoint="/leave/types"
        queryKey="leave-types"
        paginated={false}
        fields={typeFields}
        createSchema={createLeaveTypeSchema}
        updateSchema={updateLeaveTypeSchema}
        createPermission="leave:manage"
        updatePermission="leave:manage"
        deletePermission="leave:manage"
        addLabel="Add leave type"
        createTitle="Add leave type"
        editTitle="Edit leave type"
        defaultValues={{ color: "#2563eb", requiresApproval: true, allowHalfDay: true, requiresDocumentAfterDays: 0 }}
        showSearch={false}
        formWide
        onChanged={onChanged}
        columns={[
          {
            key: "name",
            label: "Name",
            render: (row) => (
              <span className="inline-flex items-center gap-2">
                <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: row.color }} />
                <span className="font-medium">{row.name}</span>
              </span>
            ),
          },
          { key: "code", label: "Code" },
          {
            key: "flags",
            label: "Rules",
            render: (row) => (
              <div className="flex flex-wrap gap-1">
                {row.requiresApproval ? <Badge variant="secondary">Approval</Badge> : <Badge variant="outline">No approval</Badge>}
                {row.allowHalfDay ? <Badge variant="outline">Half day</Badge> : null}
                {row.requiresDocumentAfterDays > 0 ? (
                  <Badge variant="outline">Doc after {row.requiresDocumentAfterDays}d</Badge>
                ) : null}
                {row.isActive === false ? <Badge variant="outline">Inactive</Badge> : null}
              </div>
            ),
          },
          { key: "description", label: "Description", render: (row) => row.description || "—" },
        ]}
      />

      <CrudSection<Record<string, any>>
        title="Leave policies"
        description="Entitlement, accrual and carry-over rules"
        endpoint="/leave/policies"
        queryKey="leave-policies"
        paginated={false}
        fields={policyFields}
        createSchema={createLeavePolicySchema}
        updateSchema={updateLeavePolicySchema}
        createPermission="leave:manage"
        updatePermission="leave:manage"
        deletePermission="leave:manage"
        addLabel="Add policy"
        createTitle="Add leave policy"
        editTitle="Edit leave policy"
        defaultValues={{
          accrualMethod: "MONTHLY_ACCRUAL",
          accrualFrequency: "MONTHLY",
          accrualRateDays: "1.75",
          entitlementDays: "21",
          maxCarryOverDays: "5",
          carryOverExpiryMonths: "3",
          effectiveFrom: todayIso(),
        }}
        showSearch={false}
        formWide
        onChanged={onChanged}
        columns={[
          { key: "leaveTypeId", label: "Leave type", render: (row) => typeName.get(row.leaveTypeId) ?? "—" },
          {
            key: "appliesTo",
            label: "Applies to",
            render: (row) => (
              <span>
                {row.employmentType ? String(row.employmentType).replace(/_/g, " ") : "All employees"}
                {row.locationId ? ` · ${locationName.get(row.locationId) ?? "Location"}` : " · All locations"}
              </span>
            ),
          },
          { key: "accrualMethod", label: "Accrual", render: (row) => String(row.accrualMethod).replace(/_/g, " ") },
          { key: "entitlementDays", label: "Entitlement", render: (row) => `${row.entitlementDays} days` },
          { key: "maxCarryOverDays", label: "Carry over", render: (row) => `${row.maxCarryOverDays} days` },
          {
            key: "effective",
            label: "Effective",
            render: (row) => (
              <span>
                {formatDate(row.effectiveFrom)}
                {row.effectiveTo ? ` → ${formatDate(row.effectiveTo)}` : " → open"}
              </span>
            ),
          },
        ]}
      />
    </div>
  );
}
