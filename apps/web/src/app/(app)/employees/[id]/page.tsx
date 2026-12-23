"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import {
  bankAccountSchema,
  changeEmploymentSchema,
  emergencyContactSchema,
  terminateEmployeeSchema,
  updateEmployeeSchema,
} from "@hrms/contracts";
import { api, downloadFile, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import {
  useDepartmentsOptions,
  useEmployeeOptions,
  useLocationsOptions,
  usePositionsOptions,
  useSchedulesOptions,
} from "@/lib/reference";
import { formatCurrency, formatDate, formatDateTime, fullName, todayIso } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState, FormRow, PageHeader, Spinner } from "@/components/ui/misc";

const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY"].map((value) => ({
  value,
  label: value.replace(/_/g, " "),
}));
const STATUSES = ["DRAFT", "ACTIVE", "PROBATION", "ON_LEAVE", "SUSPENDED"].map((value) => ({
  value,
  label: value.replace(/_/g, " "),
}));

function DetailItem({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{value ?? "—"}</dd>
    </div>
  );
}

export default function EmployeeDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const { can, canAny } = useSession();
  const departments = useDepartmentsOptions();
  const positions = usePositionsOptions();
  const locations = useLocationsOptions();
  const schedules = useSchedulesOptions();
  const managers = useEmployeeOptions();

  const [editOpen, setEditOpen] = React.useState(false);
  const [terminateOpen, setTerminateOpen] = React.useState(false);
  const [archiveOpen, setArchiveOpen] = React.useState(false);
  const [contactOpen, setContactOpen] = React.useState(false);
  const [bankOpen, setBankOpen] = React.useState(false);
  const [changeOpen, setChangeOpen] = React.useState(false);

  const query = useQuery({
    queryKey: ["employee", id],
    queryFn: () => api.one<Record<string, any>>(`/employees/${id}`),
    enabled: can("employee:read"),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["employee", id] });
    await queryClient.invalidateQueries({ queryKey: ["employees"] });
    await queryClient.invalidateQueries({ queryKey: ["ref", "employees"] });
  };

  const employee = query.data;

  const editFields: FieldDef[] = React.useMemo(
    () => [
      { name: "firstName", label: "First name", required: true },
      { name: "lastName", label: "Last name", required: true },
      { name: "email", label: "Work email", type: "email" },
      { name: "personalEmail", label: "Personal email", type: "email" },
      { name: "phone", label: "Phone" },
      { name: "employeeNumber", label: "Employee number" },
      { name: "employmentType", label: "Employment type", type: "select", options: EMPLOYMENT_TYPES },
      { name: "status", label: "Status", type: "select", options: STATUSES },
      { name: "hireDate", label: "Hire date", type: "date" },
      { name: "probationEndDate", label: "Probation end date", type: "date" },
      { name: "departmentId", label: "Department", type: "select", options: departments },
      { name: "positionId", label: "Position", type: "select", options: positions },
      { name: "locationId", label: "Location", type: "select", options: locations },
      { name: "managerEmployeeId", label: "Manager", type: "select", options: managers.filter((option) => option.value !== id) },
      { name: "workScheduleId", label: "Work schedule", type: "select", options: schedules },
      { name: "dateOfBirth", label: "Date of birth", type: "date" },
      { name: "gender", label: "Gender" },
      { name: "nationalId", label: "National ID" },
      { name: "addressLine1", label: "Address line 1" },
      { name: "addressLine2", label: "Address line 2" },
      { name: "city", label: "City" },
      { name: "state", label: "State / region" },
      { name: "postalCode", label: "Postal code" },
      { name: "country", label: "Country" },
    ],
    [departments, positions, locations, managers, schedules, id],
  );

  const changeFields: FieldDef[] = React.useMemo(
    () => [
      { name: "effectiveDate", label: "Effective date", type: "date", required: true },
      {
        name: "changeType",
        label: "Change type",
        type: "select",
        required: true,
        options: ["HIRE", "PROMOTION", "TRANSFER", "SALARY_CHANGE", "POSITION_CHANGE", "MANAGER_CHANGE", "STATUS_CHANGE", "TERMINATION"].map((value) => ({
          value,
          label: value.replace(/_/g, " "),
        })),
      },
      { name: "departmentId", label: "New department", type: "select", options: departments },
      { name: "positionId", label: "New position", type: "select", options: positions },
      { name: "locationId", label: "New location", type: "select", options: locations },
      { name: "managerEmployeeId", label: "New manager", type: "select", options: managers.filter((option) => option.value !== id) },
      { name: "note", label: "Note", type: "textarea" },
    ],
    [departments, positions, locations, managers, id],
  );

  const contactFields: FieldDef[] = [
    { name: "name", label: "Full name", required: true },
    { name: "relationship", label: "Relationship", required: true },
    { name: "phone", label: "Phone", required: true },
    { name: "email", label: "Email", type: "email" },
    { name: "isPrimary", label: "Primary contact", type: "checkbox", full: true },
  ];

  const bankFields: FieldDef[] = [
    { name: "bankName", label: "Bank name", required: true },
    { name: "accountName", label: "Account name", required: true },
    { name: "accountNumber", label: "Account number", required: true },
    { name: "routingNumber", label: "Routing number" },
    { name: "iban", label: "IBAN" },
    { name: "currency", label: "Currency", required: true },
    { name: "isPrimary", label: "Primary account", type: "checkbox", full: true },
  ];

  if (!can("employee:read")) {
    return (
      <>
        <PageHeader title="Employee" />
        <ErrorState message="You do not have permission to view this employee." />
      </>
    );
  }

  if (query.isLoading) return <Spinner className="mx-auto mt-10" />;
  if (query.isError || !employee) {
    return (
      <>
        <PageHeader title="Employee" />
        <ErrorState message={query.isError ? errorMessage(query.error) : "Employee not found"} onRetry={() => query.refetch()} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={fullName(employee)}
        description={`${employee.employeeNumber} · ${employee.position?.title ?? "No position"} · ${employee.department?.name ?? "No department"}`}
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link href="/employees">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Link>
            </Button>
            {can("employee:update") ? (
              <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
                Edit
              </Button>
            ) : null}
            {can("employee:archive") ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setTerminateOpen(true)}>
                  Terminate
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setArchiveOpen(true)}>
                  Archive
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <Tabs defaultValue="overview">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="employment">Employment</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          <TabsTrigger value="leave">Leave</TabsTrigger>
          <TabsTrigger value="payroll">Payroll</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Profile</CardTitle>
                <CardDescription>Personal and job information</CardDescription>
              </div>
              <StatusBadge status={employee.status} />
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <DetailItem label="Full name" value={fullName(employee)} />
                <DetailItem label="Work email" value={employee.email ?? "—"} />
                <DetailItem label="Personal email" value={employee.personalEmail ?? "—"} />
                <DetailItem label="Phone" value={employee.phone ?? "—"} />
                <DetailItem label="Employment type" value={String(employee.employmentType).replace(/_/g, " ")} />
                <DetailItem label="Hire date" value={formatDate(employee.hireDate)} />
                <DetailItem label="Probation end" value={formatDate(employee.probationEndDate)} />
                <DetailItem label="Department" value={employee.department?.name ?? "—"} />
                <DetailItem label="Position" value={employee.position?.title ?? "—"} />
                <DetailItem label="Location" value={employee.location?.name ?? "—"} />
                <DetailItem label="Manager" value={employee.manager ? fullName(employee.manager) : "—"} />
                <DetailItem label="Date of birth" value={formatDate(employee.dateOfBirth)} />
                <DetailItem label="Gender" value={employee.gender ?? "—"} />
                <DetailItem label="National ID" value={employee.nationalId ?? "—"} />
                <DetailItem
                  label="Address"
                  value={[employee.addressLine1, employee.addressLine2, employee.city, employee.state, employee.postalCode, employee.country]
                    .filter(Boolean)
                    .join(", ") || "—"}
                />
              </dl>
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Emergency contacts</CardTitle>
                  <CardDescription>Who to reach in an emergency</CardDescription>
                </div>
                {can("employee:update") ? (
                  <Button size="sm" variant="outline" onClick={() => setContactOpen(true)}>
                    Add contact
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                {(employee.emergencyContacts ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No emergency contacts recorded.</p>
                ) : (
                  employee.emergencyContacts.map((contact: Record<string, any>) => (
                    <div key={contact.id} className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
                      <div>
                        <p className="font-medium">
                          {contact.name} {contact.isPrimary ? <Badge variant="secondary">Primary</Badge> : null}
                        </p>
                        <p className="text-muted-foreground">
                          {contact.relationship} · {contact.phone}
                          {contact.email ? ` · ${contact.email}` : ""}
                        </p>
                      </div>
                      {can("employee:update") ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            try {
                              await api.delete(`/employees/${id}/emergency-contacts/${contact.id}`);
                              toast.success("Contact removed");
                              await invalidate();
                            } catch (error) {
                              toast.error(errorMessage(error));
                            }
                          }}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Bank accounts</CardTitle>
                  <CardDescription>Payroll payout details (masked)</CardDescription>
                </div>
                {can("employee:update") ? (
                  <Button size="sm" variant="outline" onClick={() => setBankOpen(true)}>
                    Add account
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                {(employee.bankAccounts ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No bank accounts recorded.</p>
                ) : (
                  employee.bankAccounts.map((account: Record<string, any>) => (
                    <div key={account.id} className="flex items-start justify-between gap-3 rounded-md border p-3 text-sm">
                      <div>
                        <p className="font-medium">
                          {account.bankName} {account.isPrimary ? <Badge variant="secondary">Primary</Badge> : null}
                        </p>
                        <p className="text-muted-foreground">
                          {account.accountName} · ••••{account.accountNumberLast4} · {account.currency}
                        </p>
                      </div>
                      {can("employee:update") ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            try {
                              await api.delete(`/employees/${id}/bank-accounts/${account.id}`);
                              toast.success("Bank account removed");
                              await invalidate();
                            } catch (error) {
                              toast.error(errorMessage(error));
                            }
                          }}
                        >
                          Remove
                        </Button>
                      ) : null}
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="employment" className="space-y-6">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Employment history</CardTitle>
                <CardDescription>Recorded job and status changes</CardDescription>
              </div>
              {can("employee:update") ? (
                <Button size="sm" variant="outline" onClick={() => setChangeOpen(true)}>
                  Record change
                </Button>
              ) : null}
            </CardHeader>
            <CardContent className="p-0">
              <DataTable
                columns={[
                  { key: "effectiveDate", label: "Effective", render: (row) => formatDate(row.effectiveDate) },
                  { key: "changeType", label: "Change", render: (row) => String(row.changeType).replace(/_/g, " ") },
                  { key: "note", label: "Note", render: (row) => row.note ?? "—" },
                  { key: "createdAt", label: "Recorded", render: (row) => formatDateTime(row.createdAt) },
                ]}
                rows={employee.employmentHistory}
                emptyMessage="No employment history yet"
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="documents">
          <EmployeeDocuments employeeId={id} canDownload={can("document:read")} />
        </TabsContent>
        <TabsContent value="attendance">
          <EmployeeAttendance employeeId={id} enabled={canAny("attendance:read_self", "attendance:read_team", "attendance:read_all", "attendance:manage")} />
        </TabsContent>
        <TabsContent value="leave">
          <EmployeeLeave employeeId={id} enabled={canAny("leave:read_self", "leave:read_team", "leave:read_all", "leave:manage")} />
        </TabsContent>
        <TabsContent value="payroll">
          <EmployeePayroll employeeId={id} enabled={canAny("payroll:read_all", "payroll:read_self", "payroll:manage")} />
        </TabsContent>
      </Tabs>

      {can("employee:update") ? (
        <>
          <FormDialog
            open={editOpen}
            onOpenChange={setEditOpen}
            title="Edit employee"
            fields={editFields}
            initialValues={employee}
            schema={updateEmployeeSchema}
            wide
            onSubmit={async (values) => {
              await api.patch(`/employees/${id}`, values);
              toast.success("Employee updated");
              await invalidate();
            }}
          />
          <FormDialog
            open={contactOpen}
            onOpenChange={setContactOpen}
            title="Add emergency contact"
            fields={contactFields}
            schema={emergencyContactSchema}
            onSubmit={async (values) => {
              await api.post(`/employees/${id}/emergency-contacts`, values);
              toast.success("Emergency contact added");
              await invalidate();
            }}
          />
          <FormDialog
            open={bankOpen}
            onOpenChange={setBankOpen}
            title="Add bank account"
            fields={bankFields}
            initialValues={{ currency: "USD", isPrimary: true }}
            schema={bankAccountSchema}
            onSubmit={async (values) => {
              await api.post(`/employees/${id}/bank-accounts`, values);
              toast.success("Bank account added");
              await invalidate();
            }}
          />
          <FormDialog
            open={changeOpen}
            onOpenChange={setChangeOpen}
            title="Record employment change"
            fields={changeFields}
            initialValues={{ effectiveDate: todayIso() }}
            schema={changeEmploymentSchema}
            onSubmit={async (values) => {
              await api.post(`/employees/${id}/change-employment`, values);
              toast.success("Employment change recorded");
              await invalidate();
            }}
          />
        </>
      ) : null}

      {can("employee:archive") ? (
        <>
          <FormDialog
            open={terminateOpen}
            onOpenChange={setTerminateOpen}
            title="Terminate employee"
            description="Termination ends employment and records the reason."
            fields={[
              { name: "terminationDate", label: "Termination date", type: "date", required: true },
              {
                name: "terminationType",
                label: "Termination type",
                type: "select",
                required: true,
                options: ["RESIGNATION", "DISMISSAL", "END_OF_CONTRACT", "RETIREMENT", "OTHER"].map((value) => ({
                  value,
                  label: value.replace(/_/g, " "),
                })),
              },
              { name: "reason", label: "Reason", type: "textarea", required: true },
            ]}
            initialValues={{ terminationDate: todayIso(), terminationType: "RESIGNATION" }}
            schema={terminateEmployeeSchema}
            submitLabel="Terminate"
            onSubmit={async (values) => {
              await api.post(`/employees/${id}/terminate`, values);
              toast.success("Employee terminated");
              await invalidate();
            }}
          />
          <ConfirmDialog
            open={archiveOpen}
            onOpenChange={setArchiveOpen}
            title="Archive employee?"
            description="Archived employees are removed from active lists and cannot sign in."
            confirmLabel="Archive"
            destructive
            onConfirm={async () => {
              await api.delete(`/employees/${id}`);
              toast.success("Employee archived");
              router.push("/employees");
            }}
          />
        </>
      ) : null}
    </>
  );
}

function EmployeeDocuments({ employeeId, canDownload }: { employeeId: string; canDownload: boolean }) {
  const query = useQuery({
    queryKey: ["employee", employeeId, "documents"],
    queryFn: () => api.list<Record<string, any>>("/documents", { employeeId, pageSize: 50 }),
    enabled: canDownload,
  });
  const columns: Column<Record<string, any>>[] = [
    { key: "title", label: "Title" },
    { key: "category", label: "Category" },
    { key: "visibility", label: "Visibility" },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "createdAt", label: "Uploaded", render: (row) => formatDateTime(row.createdAt) },
    {
      key: "_actions",
      label: "",
      className: "text-right",
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void downloadFile(`/documents/${row.id}/download`, row.fileName).catch((error) => toast.error(errorMessage(error)))}
        >
          Download
        </Button>
      ),
    },
  ];
  if (!canDownload) return <ErrorState message="You do not have permission to view documents." />;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Documents</CardTitle>
          <CardDescription>Files linked to this employee</CardDescription>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href="/documents">Manage documents</Link>
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No documents for this employee" />
      </CardContent>
    </Card>
  );
}

function EmployeeAttendance({ employeeId, enabled }: { employeeId: string; enabled: boolean }) {
  const query = useQuery({
    queryKey: ["employee", employeeId, "attendance"],
    queryFn: () => api.list<Record<string, any>>("/attendance/summaries", { employeeId, pageSize: 50 }),
    enabled,
  });
  if (!enabled) return <ErrorState message="You do not have permission to view attendance." />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Attendance summaries</CardTitle>
        <CardDescription>Daily attendance records</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable
          columns={[
            { key: "date", label: "Date", render: (row) => formatDate(row.date) },
            { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
            { key: "scheduledMinutes", label: "Scheduled", render: (row) => `${row.scheduledMinutes ?? 0} min` },
            { key: "workedMinutes", label: "Worked", render: (row) => `${row.workedMinutes ?? 0} min` },
            { key: "overtimeMinutes", label: "Overtime", render: (row) => `${row.overtimeMinutes ?? 0} min` },
          ]}
          rows={query.data?.data}
          loading={query.isLoading}
          emptyMessage="No attendance records"
        />
      </CardContent>
    </Card>
  );
}

function EmployeeLeave({ employeeId, enabled }: { employeeId: string; enabled: boolean }) {
  const query = useQuery({
    queryKey: ["employee", employeeId, "leave"],
    queryFn: () => api.list<Record<string, any>>("/leave/requests", { employeeId, pageSize: 50 }),
    enabled,
  });
  if (!enabled) return <ErrorState message="You do not have permission to view leave requests." />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Leave requests</CardTitle>
        <CardDescription>Absence history for this employee</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <DataTable
          columns={[
            { key: "leaveType", label: "Type", render: (row) => row.leaveType?.name ?? "—" },
            { key: "startDate", label: "From", render: (row) => formatDate(row.startDate) },
            { key: "endDate", label: "To", render: (row) => formatDate(row.endDate) },
            { key: "totalDays", label: "Days", render: (row) => row.totalDays ?? "—" },
            { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
            { key: "reason", label: "Reason", render: (row) => <span className="line-clamp-2">{row.reason}</span> },
          ]}
          rows={query.data?.data}
          loading={query.isLoading}
          emptyMessage="No leave requests"
        />
      </CardContent>
    </Card>
  );
}

function EmployeePayroll({ employeeId, enabled }: { employeeId: string; enabled: boolean }) {
  const assignments = useQuery({
    queryKey: ["employee", employeeId, "assignments"],
    queryFn: () => api.list<Record<string, any>>("/payroll/assignments", { employeeId, pageSize: 50 }),
    enabled,
  });
  const payslips = useQuery({
    queryKey: ["employee", employeeId, "payslips"],
    queryFn: () => api.list<Record<string, any>>("/payroll/payslips", { employeeId, pageSize: 50 }),
    enabled,
  });
  if (!enabled) return <ErrorState message="You do not have permission to view payroll." />;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Salary assignments</CardTitle>
          <CardDescription>Compensation structures assigned to this employee</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            columns={[
              { key: "structure", label: "Structure", render: (row) => row.structure?.name ?? "—" },
              { key: "baseSalary", label: "Base salary", render: (row) => formatCurrency(row.baseSalary, row.currency) },
              { key: "currency", label: "Currency" },
              { key: "effectiveFrom", label: "From", render: (row) => formatDate(row.effectiveFrom) },
              { key: "effectiveTo", label: "To", render: (row) => formatDate(row.effectiveTo) },
              { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
            ]}
            rows={assignments.data?.data}
            loading={assignments.isLoading}
            emptyMessage="No salary assignments"
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Payslips</CardTitle>
          <CardDescription>Issued payslips</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <DataTable
            columns={[
              { key: "payslipNumber", label: "Payslip" },
              { key: "periodStart", label: "Period start", render: (row) => formatDate(row.periodStart) },
              { key: "periodEnd", label: "Period end", render: (row) => formatDate(row.periodEnd) },
              { key: "grossPay", label: "Gross", render: (row) => formatCurrency(row.grossPay, row.currency) },
              { key: "totalDeductions", label: "Deductions", render: (row) => formatCurrency(row.totalDeductions, row.currency) },
              { key: "netPay", label: "Net", render: (row) => formatCurrency(row.netPay, row.currency) },
              { key: "issuedAt", label: "Issued", render: (row) => formatDate(row.issuedAt) },
            ]}
            rows={payslips.data?.data}
            loading={payslips.isLoading}
            emptyMessage="No payslips issued"
          />
        </CardContent>
      </Card>
    </div>
  );
}
