"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createPayrollPeriodSchema,
  createPayrollRunSchema,
  createSalaryAssignmentSchema,
  createSalaryComponentSchema,
  createSalaryStructureSchema,
  payrollAdjustmentSchema,
  payrollRulesSchema,
  updateSalaryAssignmentSchema,
  updateSalaryComponentSchema,
  updateSalaryStructureSchema,
} from "@hrms/contracts";
import { api, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useDebouncedValue, usePagination } from "@/lib/hooks";
import { saveBlob } from "@/lib/download";
import { useEmployeeOptions } from "@/lib/reference";
import { formatCurrency, formatDate, formatDateTime, fullName, todayIso } from "@/lib/utils";
import { CrudSection } from "@/components/crud-section";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ErrorState, FormRow, PageHeader, Spinner } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export default function PayrollPage() {
  const { can, canAny } = useSession();
  const canView = canAny("payroll:read_self", "payroll:read_all", "payroll:manage", "payroll:approve", "payroll:finalize");
  const canAdmin = canAny("payroll:read_all", "payroll:manage", "payroll:approve", "payroll:finalize");

  if (!canView) {
    return (
      <>
        <PageHeader title="Payroll" />
        <ErrorState message="You do not have permission to view payroll." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Payroll" description="Compensation, payroll runs, payslips and rules" />
      <Tabs defaultValue="payslips">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="payslips">Payslips</TabsTrigger>
          {canAdmin ? <TabsTrigger value="compensation">Compensation</TabsTrigger> : null}
          {canAdmin ? <TabsTrigger value="periods">Periods</TabsTrigger> : null}
          {canAdmin ? <TabsTrigger value="runs">Payroll runs</TabsTrigger> : null}
          {can("payroll:read_all") ? <TabsTrigger value="rules">Rules</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="payslips">
          <PayslipsTab />
        </TabsContent>
        {canAdmin ? (
          <>
            <TabsContent value="compensation">
              <CompensationTab />
            </TabsContent>
            <TabsContent value="periods">
              <PeriodsTab />
            </TabsContent>
            <TabsContent value="runs">
              <RunsTab />
            </TabsContent>
          </>
        ) : null}
        {can("payroll:read_all") ? (
          <TabsContent value="rules">
            <RulesTab />
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  );
}

function PayslipsTab() {
  const { page, setPage, search, setSearch } = usePagination(20);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);

  const params = {
    page,
    pageSize: 20,
    search: debouncedSearch || undefined,
    from: from || undefined,
    to: to || undefined,
  };
  const query = useQuery({
    queryKey: ["payroll-payslips", params],
    queryFn: () => api.list<Record<string, any>>("/payroll/payslips", params),
  });

  const columns: Column<Record<string, any>>[] = [
    { key: "payslipNumber", label: "Payslip" },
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
    { key: "run", label: "Run", render: (row) => row.run?.name ?? "—" },
    {
      key: "period",
      label: "Period",
      render: (row) => `${formatDate(row.periodStart)} → ${formatDate(row.periodEnd)}`,
    },
    { key: "grossPay", label: "Gross", render: (row) => formatCurrency(row.grossPay, row.currency) },
    { key: "totalDeductions", label: "Deductions", render: (row) => formatCurrency(row.totalDeductions, row.currency) },
    { key: "netPay", label: "Net pay", render: (row) => <span className="font-medium">{formatCurrency(row.netPay, row.currency)}</span> },
    { key: "issuedAt", label: "Issued", render: (row) => formatDate(row.issuedAt) },
    {
      key: "_actions",
      label: "",
      className: "text-right",
      render: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setSelectedId(row.id)}>
          View
        </Button>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payslips</CardTitle>
        <CardDescription>Issued payslips with full pay breakdowns</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="flex flex-wrap gap-3 border-b p-4">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search payslip number…"
            className="w-56"
          />
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className="w-40" aria-label="From date" />
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} className="w-40" aria-label="To date" />
        </div>
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No payslips issued yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>
      <PayslipDetailDialog payslipId={selectedId} onClose={() => setSelectedId(null)} />
    </Card>
  );
}

function PayslipDetailDialog({ payslipId, onClose }: { payslipId: string | null; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["payroll-payslip", payslipId],
    queryFn: () => api.one<Record<string, any>>(`/payroll/payslips/${payslipId}`),
    enabled: Boolean(payslipId),
  });
  const payslip = query.data;
  const snapshot = payslip?.snapshot ?? {};
  const lines: Record<string, any>[] = snapshot.lines ?? [];
  const [downloading, setDownloading] = React.useState(false);

  const downloadPdf = async () => {
    if (!payslipId || !payslip) return;
    setDownloading(true);
    try {
      const blob = await api.blob(`/payroll/payslips/${payslipId}/pdf`);
      saveBlob(blob, `payslip-${payslip.payslipNumber}.pdf`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={Boolean(payslipId)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent wide>
        <DialogHeader>
          <DialogTitle>{payslip ? `Payslip ${payslip.payslipNumber}` : "Payslip"}</DialogTitle>
          <DialogDescription>
            {payslip
              ? `${payslip.employee ? fullName(payslip.employee) : "Employee"} · ${formatDate(payslip.periodStart)} → ${formatDate(payslip.periodEnd)}`
              : "Loading payslip details…"}
          </DialogDescription>
        </DialogHeader>
        {query.isLoading ? (
          <Spinner />
        ) : query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : payslip ? (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={() => void downloadPdf()} disabled={downloading}>
                {downloading ? "Preparing PDF…" : "Download PDF"}
              </Button>
            </div>
            <dl className="grid gap-3 rounded-md border p-3 sm:grid-cols-4">
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Gross pay</dt>
                <dd className="text-sm font-medium">{formatCurrency(payslip.grossPay, payslip.currency)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Deductions</dt>
                <dd className="text-sm font-medium">{formatCurrency(payslip.totalDeductions, payslip.currency)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Net pay</dt>
                <dd className="text-sm font-medium">{formatCurrency(payslip.netPay, payslip.currency)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-muted-foreground">Pay date</dt>
                <dd className="text-sm font-medium">{formatDate(payslip.payDate)}</dd>
              </div>
            </dl>
            <DataTable
              columns={[
                { key: "description", label: "Description" },
                { key: "type", label: "Type", render: (row) => String(row.type).replace(/_/g, " ") },
                {
                  key: "calculationType",
                  label: "Calculation",
                  render: (row) => (row.calculationType ? String(row.calculationType).replace(/_/g, " ") : "—"),
                },
                { key: "quantity", label: "Quantity", render: (row) => row.quantity ?? "—" },
                { key: "rate", label: "Rate", render: (row) => row.rate ?? "—" },
                {
                  key: "amount",
                  label: "Amount",
                  render: (row) => formatCurrency(row.amount, payslip.currency),
                },
              ]}
              rows={lines}
              emptyMessage="No pay lines recorded"
            />
            {Array.isArray(snapshot.adjustments) && snapshot.adjustments.length > 0 ? (
              <div>
                <h3 className="mb-2 text-sm font-medium">Adjustments</h3>
                <DataTable
                  columns={[
                    { key: "description", label: "Description" },
                    { key: "kind", label: "Kind" },
                    {
                      key: "amount",
                      label: "Amount",
                      render: (row) => formatCurrency(row.amount, payslip.currency),
                    },
                    { key: "reason", label: "Reason" },
                  ]}
                  rows={snapshot.adjustments}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function usePayrollComponents() {
  return useQuery({
    queryKey: ["payroll-components", "options"],
    queryFn: async () => (await api.list<Record<string, any>>("/payroll/components", { pageSize: 100 })).data,
  });
}

function CompensationTab() {
  const [tab, setTab] = React.useState("components");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="components">Components</TabsTrigger>
        <TabsTrigger value="structures">Structures</TabsTrigger>
        <TabsTrigger value="assignments">Assignments</TabsTrigger>
      </TabsList>
      <TabsContent value="components">
        <ComponentsSection />
      </TabsContent>
      <TabsContent value="structures">
        <StructuresSection />
      </TabsContent>
      <TabsContent value="assignments">
        <AssignmentsSection />
      </TabsContent>
    </Tabs>
  );
}

function ComponentsSection() {
  const queryClient = useQueryClient();
  const fields: FieldDef[] = React.useMemo(
    () => [
      { name: "name", label: "Name", required: true },
      { name: "code", label: "Code", required: true },
      {
        name: "type",
        label: "Type",
        type: "select",
        required: true,
        options: [
          { value: "EARNING", label: "Earning" },
          { value: "DEDUCTION", label: "Deduction" },
          { value: "EMPLOYER_CONTRIBUTION", label: "Employer contribution" },
        ],
      },
      {
        name: "calculationType",
        label: "Calculation",
        type: "select",
        required: true,
        options: [
          { value: "FIXED", label: "Fixed amount" },
          { value: "PERCENTAGE", label: "Percentage of base" },
          { value: "PER_UNIT", label: "Per unit" },
        ],
      },
      { name: "defaultAmount", label: "Default amount", required: true, placeholder: "0.00" },
      { name: "defaultPercentage", label: "Default percentage", required: true, placeholder: "0.00" },
      { name: "sortOrder", label: "Sort order", type: "number" },
      { name: "description", label: "Description", type: "textarea" },
      { name: "taxable", label: "Taxable", type: "checkbox" },
      { name: "pensionable", label: "Pensionable", type: "checkbox" },
      { name: "isActive", label: "Active", type: "checkbox" },
    ],
    [],
  );

  return (
    <CrudSection<Record<string, any>>
      title="Salary components"
      description="Reusable earnings, deductions and employer contributions"
      endpoint="/payroll/components"
      queryKey="payroll-components"
      fields={fields}
      createSchema={createSalaryComponentSchema}
      updateSchema={updateSalaryComponentSchema}
      createPermission="payroll:manage"
      updatePermission="payroll:manage"
      deletePermission="payroll:manage"
      addLabel="Add component"
      createTitle="Add salary component"
      editTitle="Edit salary component"
      searchPlaceholder="Search components"
      defaultValues={{
        type: "EARNING",
        calculationType: "FIXED",
        defaultAmount: "0",
        defaultPercentage: "0",
        sortOrder: "0",
        taxable: true,
        pensionable: false,
        isActive: true,
      }}
      formWide
      onChanged={() => {
        void queryClient.invalidateQueries({ queryKey: ["payroll-components"] });
      }}
      columns={[
        {
          key: "name",
          label: "Component",
          render: (row) => (
            <div>
              <p className="font-medium">{row.name}</p>
              <p className="text-xs text-muted-foreground">{row.code}</p>
            </div>
          ),
        },
        { key: "type", label: "Type", render: (row) => String(row.type).replace(/_/g, " ") },
        {
          key: "calculationType",
          label: "Calculation",
          render: (row) => String(row.calculationType).replace(/_/g, " "),
        },
        {
          key: "defaults",
          label: "Defaults",
          render: (row) => (
            <span>
              {row.defaultAmount && String(row.defaultAmount) !== "0" ? Number(row.defaultAmount).toFixed(2) : "—"}
              {row.defaultPercentage && String(row.defaultPercentage) !== "0" ? ` · ${row.defaultPercentage}%` : ""}
            </span>
          ),
        },
        {
          key: "flags",
          label: "Flags",
          render: (row) => (
            <div className="flex flex-wrap gap-1">
              {row.taxable ? <Badge variant="secondary">Taxable</Badge> : null}
              {row.pensionable ? <Badge variant="secondary">Pension</Badge> : null}
              {row.isActive === false ? <Badge variant="outline">Inactive</Badge> : null}
            </div>
          ),
        },
      ]}
    />
  );
}

interface StructureComponentRow {
  componentId: string;
  amountOverride: string;
  percentageOverride: string;
  sortOrder: string;
}

function StructuresSection() {
  const { can } = useSession();
  const canManage = can("payroll:manage");
  const queryClient = useQueryClient();
  const { page, setPage, search, setSearch } = usePagination(20);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [status, setStatus] = React.useState("");
  const components = usePayrollComponents();
  const componentsById = React.useMemo(
    () => new Map((components.data ?? []).map((component) => [component.id, component])),
    [components.data],
  );

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Record<string, any> | null>(null);
  const [deleteRow, setDeleteRow] = React.useState<Record<string, any> | null>(null);
  const [form, setForm] = React.useState({ name: "", code: "", description: "", status: "DRAFT" });
  const [rows, setRows] = React.useState<StructureComponentRow[]>([]);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const params = {
    page,
    pageSize: 20,
    search: debouncedSearch || undefined,
    status: status || undefined,
  };
  const query = useQuery({
    queryKey: ["payroll-structures", params],
    queryFn: () => api.list<Record<string, any>>("/payroll/structures", params),
  });

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", code: "", description: "", status: "DRAFT" });
    setRows([{ componentId: "", amountOverride: "", percentageOverride: "", sortOrder: "0" }]);
    setErrors({});
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (row: Record<string, any>) => {
    setEditing(row);
    setForm({
      name: row.name ?? "",
      code: row.code ?? "",
      description: row.description ?? "",
      status: row.status ?? "DRAFT",
    });
    setRows(
      (row.components ?? []).map((item: Record<string, any>, index: number) => ({
        componentId: item.componentId ?? "",
        amountOverride: item.amountOverride != null ? String(item.amountOverride) : "",
        percentageOverride: item.percentageOverride != null ? String(item.percentageOverride) : "",
        sortOrder: String(item.sortOrder ?? index),
      })),
    );
    setErrors({});
    setFormError(null);
    setDialogOpen(true);
  };

  const updateRow = (index: number, patch: Partial<StructureComponentRow>) => {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});
    setFormError(null);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      description: form.description.trim() || undefined,
      status: form.status,
      components: rows
        .filter((row) => row.componentId)
        .map((row, index) => ({
          componentId: row.componentId,
          amountOverride: row.amountOverride.trim() || undefined,
          percentageOverride: row.percentageOverride.trim() || undefined,
          sortOrder: row.sortOrder === "" ? index : Number(row.sortOrder),
        })),
    };
    const parsed = (editing ? updateSalaryStructureSchema : createSalaryStructureSchema).safeParse(payload);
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
      if (editing) {
        await api.patch(`/payroll/structures/${editing.id}`, parsed.data);
        toast.success("Structure updated");
      } else {
        await api.post("/payroll/structures", parsed.data);
        toast.success("Structure created");
      }
      await queryClient.invalidateQueries({ queryKey: ["payroll-structures"] });
      setDialogOpen(false);
    } catch (error) {
      const mapped = fieldErrors(error);
      setErrors(mapped);
      if (Object.keys(mapped).length === 0) setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "name",
      label: "Structure",
      render: (row) => (
        <div>
          <p className="font-medium">{row.name}</p>
          <p className="text-xs text-muted-foreground">{row.code}</p>
        </div>
      ),
    },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    {
      key: "components",
      label: "Components",
      render: (row) => {
        const list: Record<string, any>[] = row.components ?? [];
        if (list.length === 0) return "—";
        return (
          <div className="flex flex-wrap gap-1">
            {list.slice(0, 4).map((item) => (
              <Badge key={item.id ?? item.componentId} variant="outline">
                {item.component?.name ?? componentsById.get(item.componentId)?.name ?? "Component"}
              </Badge>
            ))}
            {list.length > 4 ? <Badge variant="outline">+{list.length - 4}</Badge> : null}
          </div>
        );
      },
    },
    { key: "description", label: "Description", render: (row) => row.description || "—" },
  ];
  if (canManage) {
    columns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => openEdit(row)}>
            Edit
          </Button>
          <Button variant="ghost" size="icon" aria-label="Delete structure" onClick={() => setDeleteRow(row)}>
            <Trash2 className="h-4 w-4 text-destructive" />
          </Button>
        </div>
      ),
    });
  }

  const componentErrors = Object.entries(errors).filter(([key]) => key.startsWith("components"));

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <CardTitle>Salary structures</CardTitle>
          <CardDescription>Component bundles assigned to employees</CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search structures"
            className="w-48"
          />
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="w-36"
          >
            <option value="">All statuses</option>
            {["DRAFT", "ACTIVE", "ARCHIVED"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Add structure
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="p-0">
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No salary structures yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent wide>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit salary structure" : "Add salary structure"}</DialogTitle>
            <DialogDescription>Combine components into a reusable compensation structure.</DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Name *</label>
                <Input value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} />
                {errors.name ? <p className="text-xs text-destructive">{errors.name}</p> : null}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Code *</label>
                <Input value={form.code} onChange={(event) => setForm((prev) => ({ ...prev, code: event.target.value }))} />
                {errors.code ? <p className="text-xs text-destructive">{errors.code}</p> : null}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Status</label>
                <Select
                  value={form.status}
                  onChange={(event) => setForm((prev) => ({ ...prev, status: event.target.value }))}
                >
                  {["DRAFT", "ACTIVE", "ARCHIVED"].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <label className="text-sm font-medium">Description</label>
                <Textarea
                  rows={2}
                  value={form.description}
                  onChange={(event) => setForm((prev) => ({ ...prev, description: event.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium">Components *</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setRows((prev) => [
                      ...prev,
                      { componentId: "", amountOverride: "", percentageOverride: "", sortOrder: String(prev.length) },
                    ])
                  }
                >
                  <Plus className="h-4 w-4" />
                  Add component
                </Button>
              </div>
              {rows.length === 0 ? (
                <p className="text-sm text-muted-foreground">Add at least one component.</p>
              ) : (
                rows.map((row, index) => (
                  <div key={index} className="grid grid-cols-12 items-center gap-2">
                    <div className="col-span-5">
                      <Select value={row.componentId} onChange={(event) => updateRow(index, { componentId: event.target.value })}>
                        <option value="">Select component…</option>
                        {(components.data ?? []).map((component) => (
                          <option key={component.id} value={component.id}>
                            {component.name} ({component.code})
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Input
                      className="col-span-2"
                      placeholder="Amount override"
                      value={row.amountOverride}
                      onChange={(event) => updateRow(index, { amountOverride: event.target.value })}
                    />
                    <Input
                      className="col-span-2"
                      placeholder="% override"
                      value={row.percentageOverride}
                      onChange={(event) => updateRow(index, { percentageOverride: event.target.value })}
                    />
                    <Input
                      className="col-span-2"
                      type="number"
                      placeholder="Order"
                      value={row.sortOrder}
                      onChange={(event) => updateRow(index, { sortOrder: event.target.value })}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="col-span-1"
                      aria-label="Remove component"
                      onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                ))
              )}
              {componentErrors.map(([key, message]) => (
                <p key={key} className="text-xs text-destructive">
                  {message}
                </p>
              ))}
            </div>

            {formError ? (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {formError}
              </div>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save structure"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteRow)}
        onOpenChange={(open) => {
          if (!open) setDeleteRow(null);
        }}
        title="Delete salary structure?"
        description={deleteRow ? `Delete "${deleteRow.name}"? Structures assigned to employees cannot be deleted.` : undefined}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteRow) return;
          await api.delete(`/payroll/structures/${deleteRow.id}`);
          toast.success("Structure deleted");
          await queryClient.invalidateQueries({ queryKey: ["payroll-structures"] });
          setDeleteRow(null);
        }}
      />
    </Card>
  );
}

function AssignmentsSection() {
  const queryClient = useQueryClient();
  const employees = useEmployeeOptions();
  const structuresQuery = useQuery({
    queryKey: ["payroll-structures", "options"],
    queryFn: async () => (await api.list<Record<string, any>>("/payroll/structures", { pageSize: 100 })).data,
  });
  const structureOptions = React.useMemo(
    () => (structuresQuery.data ?? []).map((row) => ({ value: row.id, label: `${row.name} (${row.code})` })),
    [structuresQuery.data],
  );
  const structureName = React.useMemo(
    () => new Map((structuresQuery.data ?? []).map((row) => [row.id, row.name])),
    [structuresQuery.data],
  );

  const fields: FieldDef[] = React.useMemo(
    () => [
      { name: "employeeId", label: "Employee", type: "select", required: true, options: employees },
      { name: "structureId", label: "Salary structure", type: "select", required: true, options: structureOptions },
      { name: "baseSalary", label: "Base salary", required: true, placeholder: "0.00" },
      { name: "currency", label: "Currency", required: true, placeholder: "USD" },
      { name: "effectiveFrom", label: "Effective from", type: "date", required: true },
      { name: "effectiveTo", label: "Effective to", type: "date" },
    ],
    [employees, structureOptions],
  );

  return (
    <CrudSection<Record<string, any>>
      title="Salary assignments"
      description="Employee compensation based on a structure"
      endpoint="/payroll/assignments"
      queryKey="payroll-assignments"
      fields={fields}
      createSchema={createSalaryAssignmentSchema}
      updateSchema={updateSalaryAssignmentSchema}
      createPermission="payroll:manage"
      updatePermission="payroll:manage"
      deletePermission="payroll:manage"
      addLabel="Assign salary"
      createTitle="Assign salary"
      editTitle="Edit salary assignment"
      deleteTitle="Cancel salary assignment?"
      deleteDescription={(row) =>
        row.employee
          ? `Cancel the active salary assignment for ${fullName(row.employee)}? This cannot be undone.`
          : "Cancel this active salary assignment? This cannot be undone."
      }
      searchPlaceholder="Search assignments"
      defaultValues={{ currency: "USD", effectiveFrom: todayIso() }}
      formWide
      canEditRow={(row) => row.status === "ACTIVE"}
      canDeleteRow={(row) => row.status === "ACTIVE"}
      transformUpdate={(values) => {
        const { employeeId: _employeeId, ...rest } = values;
        return rest;
      }}
      onChanged={() => {
        void queryClient.invalidateQueries({ queryKey: ["payroll-assignments"] });
      }}
      columns={[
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
          key: "structure",
          label: "Structure",
          render: (row) => row.structure?.name ?? structureName.get(row.structureId) ?? "—",
        },
        {
          key: "baseSalary",
          label: "Base salary",
          render: (row) => formatCurrency(row.baseSalary, row.currency),
        },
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
        { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
      ]}
    />
  );
}

function PeriodsTab() {
  const { can } = useSession();
  const canManage = can("payroll:manage");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [closeRow, setCloseRow] = React.useState<Record<string, any> | null>(null);

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["payroll-periods", params],
    queryFn: () => api.list<Record<string, any>>("/payroll/periods", params),
  });

  const now = new Date();
  const periodFields: FieldDef[] = [
    { name: "year", label: "Year", type: "number", required: true },
    {
      name: "month",
      label: "Month",
      type: "select",
      required: true,
      options: MONTH_NAMES.map((name, index) => ({ value: String(index + 1), label: name })),
    },
    { name: "startDate", label: "Start date", type: "date", required: true },
    { name: "endDate", label: "End date", type: "date", required: true },
    { name: "payDate", label: "Pay date", type: "date", required: true },
  ];

  const columns: Column<Record<string, any>>[] = [
    {
      key: "period",
      label: "Period",
      render: (row) => (
        <span className="font-medium">
          {MONTH_NAMES[(row.month ?? 1) - 1]} {row.year}
        </span>
      ),
    },
    {
      key: "range",
      label: "Date range",
      render: (row) => `${formatDate(row.startDate)} → ${formatDate(row.endDate)}`,
    },
    { key: "payDate", label: "Pay date", render: (row) => formatDate(row.payDate) },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    {
      key: "_actions",
      label: "",
      className: "text-right",
      render: (row) =>
        canManage && row.status === "OPEN" ? (
          <Button variant="ghost" size="sm" onClick={() => setCloseRow(row)}>
            Close period
          </Button>
        ) : null,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Payroll periods</CardTitle>
          <CardDescription>Monthly accounting periods for payroll runs</CardDescription>
        </div>
        {canManage ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Add period
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        <div className="flex gap-3 border-b p-4">
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="w-40"
          >
            <option value="">All statuses</option>
            {["OPEN", "CLOSED"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
        </div>
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No payroll periods yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Add payroll period"
        fields={periodFields}
        schema={createPayrollPeriodSchema}
        initialValues={{
          year: String(now.getFullYear()),
          month: String(now.getMonth() + 1),
        }}
        onSubmit={async (values) => {
          await api.post("/payroll/periods", values);
          toast.success("Payroll period created");
          await queryClient.invalidateQueries({ queryKey: ["payroll-periods"] });
        }}
      />

      <ConfirmDialog
        open={Boolean(closeRow)}
        onOpenChange={(open) => {
          if (!open) setCloseRow(null);
        }}
        title="Close payroll period?"
        description="Closed periods cannot accept new payroll runs."
        confirmLabel="Close period"
        destructive
        onConfirm={async () => {
          if (!closeRow) return;
          await api.post(`/payroll/periods/${closeRow.id}/close`);
          toast.success("Payroll period closed");
          await queryClient.invalidateQueries({ queryKey: ["payroll-periods"] });
          setCloseRow(null);
        }}
      />
    </Card>
  );
}

function RunsTab() {
  const { can } = useSession();
  const canManage = can("payroll:manage");
  const queryClient = useQueryClient();
  const { page, setPage, search, setSearch } = usePagination(20);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(null);

  const openPeriodsQuery = useQuery({
    queryKey: ["payroll-periods", "options", "OPEN"],
    queryFn: async () => (await api.list<Record<string, any>>("/payroll/periods", { pageSize: 100, status: "OPEN" })).data,
    enabled: createOpen,
  });
  const periodOptions = React.useMemo(
    () =>
      (openPeriodsQuery.data ?? []).map((row) => ({
        value: row.id,
        label: `${MONTH_NAMES[(row.month ?? 1) - 1]} ${row.year}`,
      })),
    [openPeriodsQuery.data],
  );

  const params = {
    page,
    pageSize: 20,
    search: debouncedSearch || undefined,
    status: status || undefined,
  };
  const query = useQuery({
    queryKey: ["payroll-runs", params],
    queryFn: () => api.list<Record<string, any>>("/payroll/runs", params),
  });

  const columns: Column<Record<string, any>>[] = [
    { key: "name", label: "Run", render: (row) => <span className="font-medium">{row.name}</span> },
    {
      key: "period",
      label: "Period",
      render: (row) => (row.period ? `${MONTH_NAMES[(row.period.month ?? 1) - 1]} ${row.period.year}` : "—"),
    },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "totalGross", label: "Gross", render: (row) => formatCurrency(row.totalGross, row.currency) },
    { key: "totalDeductions", label: "Deductions", render: (row) => formatCurrency(row.totalDeductions, row.currency) },
    { key: "totalNet", label: "Net", render: (row) => <span className="font-medium">{formatCurrency(row.totalNet, row.currency)}</span> },
    { key: "createdAt", label: "Created", render: (row) => formatDate(row.createdAt) },
    {
      key: "_actions",
      label: "",
      className: "text-right",
      render: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setSelectedRunId(row.id)}>
          Open
        </Button>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <CardTitle>Payroll runs</CardTitle>
          <CardDescription>Calculate, approve and finalize monthly payroll</CardDescription>
        </div>
        {canManage ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            New payroll run
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search runs"
            className="lg:w-56"
          />
          <Select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="lg:w-48"
          >
            <option value="">All statuses</option>
            {["DRAFT", "CALCULATING", "CALCULATED", "PENDING_APPROVAL", "APPROVED", "FINALIZED", "CANCELLED", "FAILED"].map(
              (value) => (
                <option key={value} value={value}>
                  {value.replace(/_/g, " ")}
                </option>
              ),
            )}
          </Select>
        </div>
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No payroll runs yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="New payroll run"
        fields={[
          { name: "periodId", label: "Payroll period", type: "select", required: true, options: periodOptions },
          { name: "name", label: "Run name", placeholder: "Optional — defaults to the period" },
        ]}
        schema={createPayrollRunSchema}
        submitLabel="Create run"
        onSubmit={async (values) => {
          await api.post("/payroll/runs", values);
          toast.success("Payroll run created");
          await queryClient.invalidateQueries({ queryKey: ["payroll-runs"] });
        }}
      />

      <RunDetailDialog runId={selectedRunId} onClose={() => setSelectedRunId(null)} />
    </Card>
  );
}

function RunDetailDialog({ runId, onClose }: { runId: string | null; onClose: () => void }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const canManage = can("payroll:manage");
  const canApprove = can("payroll:approve");
  const canFinalize = can("payroll:finalize");
  const [busy, setBusy] = React.useState(false);
  const [confirm, setConfirm] = React.useState<{
    title: string;
    description: string;
    label: string;
    action: () => Promise<void>;
  } | null>(null);
  const [adjustOpen, setAdjustOpen] = React.useState(false);
  const employees = useEmployeeOptions();
  const components = usePayrollComponents();

  const query = useQuery({
    queryKey: ["payroll-run", runId],
    queryFn: () => api.one<Record<string, any>>(`/payroll/runs/${runId}`),
    enabled: Boolean(runId),
  });
  const run = query.data;

  const refresh = async () => {
    if (!runId) return;
    await queryClient.invalidateQueries({ queryKey: ["payroll-run", runId] });
    await queryClient.invalidateQueries({ queryKey: ["payroll-runs"] });
    await queryClient.invalidateQueries({ queryKey: ["payroll-payslips"] });
  };

  const act = async (path: string, success: string) => {
    if (!runId) return;
    setBusy(true);
    try {
      await api.post(`/payroll/runs/${runId}/${path}`);
      toast.success(success);
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const adjustmentFields: FieldDef[] = React.useMemo(
    () => [
      { name: "employeeId", label: "Employee", type: "select", required: true, options: employees },
      {
        name: "componentId",
        label: "Component",
        type: "select",
        options: (components.data ?? []).map((component) => ({
          value: component.id,
          label: `${component.name} (${component.code})`,
        })),
      },
      { name: "description", label: "Description", required: true },
      { name: "amount", label: "Amount", required: true, placeholder: "0.00" },
      {
        name: "kind",
        label: "Kind",
        type: "select",
        required: true,
        options: [
          { value: "ADDITION", label: "Addition" },
          { value: "DEDUCTION", label: "Deduction" },
        ],
      },
      { name: "reason", label: "Reason", type: "textarea", required: true },
    ],
    [employees, components.data],
  );

  const status = run?.status as string | undefined;
  const editableAdjustments = Boolean(status && ["DRAFT", "CALCULATED", "FAILED"].includes(status));

  return (
    <>
      <Dialog open={Boolean(runId)} onOpenChange={(open) => (!open ? onClose() : undefined)}>
        <DialogContent wide className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{run ? run.name : "Payroll run"}</DialogTitle>
            <DialogDescription>
              {run?.period
                ? `${MONTH_NAMES[(run.period.month ?? 1) - 1]} ${run.period.year} · ${formatDate(run.period.startDate)} → ${formatDate(run.period.endDate)}`
                : "Loading payroll run…"}
            </DialogDescription>
          </DialogHeader>
          {query.isLoading ? (
            <Spinner />
          ) : query.isError || !run ? (
            <ErrorState message={query.isError ? errorMessage(query.error) : "Payroll run not found"} onRetry={() => query.refetch()} />
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={run.status} />
                  {run.failureReason ? <span className="text-sm text-destructive">{run.failureReason}</span> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  {canManage && editableAdjustments ? (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => act("calculate", "Payroll recalculated")}>
                      Calculate
                    </Button>
                  ) : null}
                  {canManage && status === "CALCULATED" ? (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => act("submit", "Payroll submitted for approval")}>
                      Submit for approval
                    </Button>
                  ) : null}
                  {canApprove && status === "PENDING_APPROVAL" ? (
                    <Button size="sm" disabled={busy} onClick={() => act("approve", "Payroll approved")}>
                      Approve
                    </Button>
                  ) : null}
                  {canFinalize && status === "APPROVED" ? (
                    <Button
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        setConfirm({
                          title: "Finalize payroll run?",
                          description: "Finalizing locks the run and issues payslips to all included employees.",
                          label: "Finalize",
                          action: () => act("finalize", "Payroll finalized and payslips issued"),
                        })
                      }
                    >
                      Finalize
                    </Button>
                  ) : null}
                  {canManage && status && !["FINALIZED", "CANCELLED"].includes(status) ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        setConfirm({
                          title: "Cancel payroll run?",
                          description: "The run will be cancelled and can no longer be processed.",
                          label: "Cancel run",
                          action: () => act("cancel", "Payroll run cancelled"),
                        })
                      }
                    >
                      Cancel run
                    </Button>
                  ) : null}
                </div>
              </div>

              <dl className="grid gap-3 rounded-md border p-3 sm:grid-cols-4">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Gross</dt>
                  <dd className="text-sm font-medium">{formatCurrency(run.totalGross, run.currency)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Deductions</dt>
                  <dd className="text-sm font-medium">{formatCurrency(run.totalDeductions, run.currency)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Net</dt>
                  <dd className="text-sm font-medium">{formatCurrency(run.totalNet, run.currency)}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-muted-foreground">Employer cost</dt>
                  <dd className="text-sm font-medium">{formatCurrency(run.totalEmployerCost, run.currency)}</dd>
                </div>
              </dl>

              <div>
                <h3 className="mb-2 text-sm font-medium">Employees</h3>
                <DataTable
                  columns={[
                    {
                      key: "employee",
                      label: "Employee",
                      render: (row: Record<string, any>) =>
                        row.employee ? (
                          <div>
                            <p className="font-medium">{fullName(row.employee)}</p>
                            <p className="text-xs text-muted-foreground">{row.employee.employeeNumber}</p>
                          </div>
                        ) : (
                          "—"
                        ),
                    },
                    { key: "baseSalary", label: "Base", render: (row: Record<string, any>) => formatCurrency(row.baseSalary, row.currency) },
                    { key: "grossPay", label: "Gross", render: (row: Record<string, any>) => formatCurrency(row.grossPay, row.currency) },
                    {
                      key: "totalDeductions",
                      label: "Deductions",
                      render: (row: Record<string, any>) => formatCurrency(row.totalDeductions, row.currency),
                    },
                    { key: "netPay", label: "Net", render: (row: Record<string, any>) => formatCurrency(row.netPay, row.currency) },
                    { key: "status", label: "Status", render: (row: Record<string, any>) => <StatusBadge status={row.status} /> },
                  ]}
                  rows={run.employees ?? []}
                  emptyMessage="No employees included yet — calculate the run."
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-sm font-medium">Adjustments</h3>
                  {canManage && editableAdjustments ? (
                    <Button size="sm" variant="outline" onClick={() => setAdjustOpen(true)}>
                      <Plus className="h-4 w-4" />
                      Add adjustment
                    </Button>
                  ) : null}
                </div>
                <DataTable
                  columns={[
                    {
                      key: "employee",
                      label: "Employee",
                      render: (row: Record<string, any>) => (row.employee ? fullName(row.employee) : "—"),
                    },
                    {
                      key: "description",
                      label: "Description",
                      render: (row: Record<string, any>) => (
                        <div className="flex items-center gap-2">
                          <span>{row.description}</span>
                          {row.offboardingId ? <Badge variant="outline">Final settlement</Badge> : null}
                        </div>
                      ),
                    },
                    { key: "kind", label: "Kind" },
                    {
                      key: "amount",
                      label: "Amount",
                      render: (row: Record<string, any>) => formatCurrency(row.amount, run.currency),
                    },
                    { key: "reason", label: "Reason" },
                    ...(canManage && editableAdjustments
                      ? [
                          {
                            key: "_actions",
                            label: "",
                            className: "text-right",
                            render: (row: Record<string, any>) => (
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label="Delete adjustment"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await api.delete(`/payroll/runs/${runId}/adjustments/${row.id}`);
                                    toast.success("Adjustment removed");
                                    await refresh();
                                  } catch (error) {
                                    toast.error(errorMessage(error));
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            ),
                          } as Column<Record<string, any>>,
                        ]
                      : []),
                  ]}
                  rows={run.adjustments ?? []}
                  emptyMessage="No adjustments"
                />
              </div>

              {(run.payslips ?? []).length > 0 ? (
                <div>
                  <h3 className="mb-2 text-sm font-medium">Issued payslips</h3>
                  <DataTable
                    columns={[
                      { key: "payslipNumber", label: "Payslip" },
                      {
                        key: "employee",
                        label: "Employee",
                        render: (row: Record<string, any>) => (row.employee ? fullName(row.employee) : "—"),
                      },
                      {
                        key: "netPay",
                        label: "Net pay",
                        render: (row: Record<string, any>) => formatCurrency(row.netPay, row.currency),
                      },
                      { key: "issuedAt", label: "Issued", render: (row: Record<string, any>) => formatDateTime(row.issuedAt) },
                    ]}
                    rows={run.payslips}
                  />
                </div>
              ) : null}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <FormDialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        title="Add payroll adjustment"
        fields={adjustmentFields}
        initialValues={{ kind: "ADDITION" }}
        schema={payrollAdjustmentSchema}
        wide
        submitLabel="Add adjustment"
        onSubmit={async (values) => {
          if (!runId) return;
          await api.post(`/payroll/runs/${runId}/adjustments`, values);
          toast.success("Adjustment added");
          await refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.label}
        destructive
        onConfirm={async () => {
          if (!confirm) return;
          await confirm.action();
          setConfirm(null);
        }}
      />
    </>
  );
}

function RulesTab() {
  const { can } = useSession();
  const canManage = can("payroll:manage");
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["payroll-rules"],
    queryFn: () => api.one<Record<string, any>>("/payroll/rules"),
  });
  const [form, setForm] = React.useState<Record<string, any> | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saved, setSaved] = React.useState(false);

  React.useEffect(() => {
    const r = query.data;
    if (!r) return;
    setForm({
      effectiveFrom: r.effectiveFrom ?? "",
      currency: r.currency ?? "USD",
      roundingScale: String(r.rounding?.scale ?? 2),
      roundingMode: r.rounding?.mode ?? "HALF_UP",
      prorationEnabled: Boolean(r.proration?.enabled),
      hoursPerDay: String(r.proration?.hoursPerDay ?? 8),
      overtimeEnabled: Boolean(r.overtime?.enabled),
      overtimeMultiplier: String(r.overtime?.multiplier ?? "1.5"),
      taxMode: r.taxPolicy?.mode ?? "NONE",
      taxRate: String(r.taxPolicy?.ratePercent ?? "0"),
      standardDeduction: String(r.taxPolicy?.standardDeduction ?? "0"),
      bracketsJson: JSON.stringify(r.taxPolicy?.brackets ?? [], null, 2),
      pensionEnabled: Boolean(r.pensionPolicy?.enabled),
      pensionEmployee: String(r.pensionPolicy?.employeeRatePercent ?? "0"),
      pensionEmployer: String(r.pensionPolicy?.employerRatePercent ?? "0"),
      pensionCap: r.pensionPolicy?.capBase == null ? "" : String(r.pensionPolicy.capBase),
      unpaidCodes: (r.unpaidLeaveTypeCodes ?? []).join(", "),
      finalLeaveEncashment: r.finalSettlement?.leaveEncashmentEnabled ?? true,
      finalGratuity: r.finalSettlement?.gratuityEnabled ?? true,
      finalGratuityDays: String(r.finalSettlement?.gratuityDaysPerYear ?? "30"),
      finalGratuityMonths: String(r.finalSettlement?.gratuityEligibilityMonths ?? 12),
    });
  }, [query.data]);

  if (query.isLoading) return <Spinner className="mt-6" />;
  if (query.isError) return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  if (!form) return null;

  const setField = (name: string, value: any) => {
    setForm((prev) => ({ ...(prev ?? {}), [name]: value }));
    setSaved(false);
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    let brackets: unknown;
    try {
      brackets = JSON.parse(form.bracketsJson || "[]");
    } catch {
      setError("Tax brackets must be valid JSON.");
      return;
    }
    const payload = {
      effectiveFrom: form.effectiveFrom || undefined,
      currency: form.currency,
      rounding: { scale: Number(form.roundingScale), mode: form.roundingMode },
      proration: { enabled: Boolean(form.prorationEnabled), hoursPerDay: Number(form.hoursPerDay) },
      overtime: { enabled: Boolean(form.overtimeEnabled), multiplier: form.overtimeMultiplier },
      taxPolicy: {
        mode: form.taxMode,
        ratePercent: form.taxRate,
        standardDeduction: form.standardDeduction,
        brackets,
      },
      pensionPolicy: {
        enabled: Boolean(form.pensionEnabled),
        employeeRatePercent: form.pensionEmployee,
        employerRatePercent: form.pensionEmployer,
        capBase: form.pensionCap.trim() === "" ? null : form.pensionCap,
      },
      unpaidLeaveTypeCodes: String(form.unpaidCodes)
        .split(",")
        .map((code: string) => code.trim())
        .filter(Boolean),
      finalSettlement: {
        leaveEncashmentEnabled: Boolean(form.finalLeaveEncashment),
        gratuityEnabled: Boolean(form.finalGratuity),
        gratuityDaysPerYear: form.finalGratuityDays,
        gratuityEligibilityMonths: Number(form.finalGratuityMonths),
      },
    };
    const parsed = payrollRulesSchema.safeParse(payload);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid payroll rules");
      return;
    }
    try {
      await api.put("/payroll/rules", parsed.data);
      toast.success("Payroll rules updated");
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: ["payroll-rules"] });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payroll rules</CardTitle>
        <CardDescription>
          Version {query.data?.version ?? "—"}
          {query.data?.updatedAt ? ` · updated ${formatDateTime(query.data.updatedAt)}` : ""}
          {!canManage ? " · read only" : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <FormRow label="Currency">
              <Input value={form.currency} disabled={!canManage} onChange={(event) => setField("currency", event.target.value)} />
            </FormRow>
            <FormRow label="Effective from">
              <Input
                type="date"
                value={form.effectiveFrom}
                disabled={!canManage}
                onChange={(event) => setField("effectiveFrom", event.target.value)}
              />
            </FormRow>
            <FormRow label="Rounding mode">
              <Select
                value={form.roundingMode}
                disabled={!canManage}
                onChange={(event) => setField("roundingMode", event.target.value)}
              >
                {["HALF_UP", "HALF_EVEN", "DOWN"].map((value) => (
                  <option key={value} value={value}>
                    {value.replace(/_/g, " ")}
                  </option>
                ))}
              </Select>
            </FormRow>
            <FormRow label="Rounding scale">
              <Input
                type="number"
                min={0}
                max={2}
                value={form.roundingScale}
                disabled={!canManage}
                onChange={(event) => setField("roundingScale", event.target.value)}
              />
            </FormRow>
            <div className="space-y-2 sm:col-span-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <Checkbox
                  checked={Boolean(form.prorationEnabled)}
                  disabled={!canManage}
                  onChange={(event) => setField("prorationEnabled", event.target.checked)}
                />
                Enable salary proration
              </label>
              <FormRow label="Hours per day">
                <Input
                  type="number"
                  value={form.hoursPerDay}
                  disabled={!canManage}
                  onChange={(event) => setField("hoursPerDay", event.target.value)}
                />
              </FormRow>
            </div>
          </div>

          <div className="grid gap-4 rounded-md border p-3 sm:grid-cols-3">
            <label className="flex items-center gap-2 text-sm font-medium sm:col-span-3">
              <Checkbox
                checked={Boolean(form.overtimeEnabled)}
                disabled={!canManage}
                onChange={(event) => setField("overtimeEnabled", event.target.checked)}
              />
              Enable overtime pay
            </label>
            <FormRow label="Overtime multiplier">
              <Input
                value={form.overtimeMultiplier}
                disabled={!canManage}
                onChange={(event) => setField("overtimeMultiplier", event.target.value)}
              />
            </FormRow>
          </div>

          <div className="grid gap-4 rounded-md border p-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <p className="text-sm font-medium">Tax policy</p>
            </div>
            <FormRow label="Mode">
              <Select value={form.taxMode} disabled={!canManage} onChange={(event) => setField("taxMode", event.target.value)}>
                {["NONE", "FLAT", "PROGRESSIVE"].map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </FormRow>
            <FormRow label="Rate percent">
              <Input value={form.taxRate} disabled={!canManage} onChange={(event) => setField("taxRate", event.target.value)} />
            </FormRow>
            <FormRow label="Standard deduction">
              <Input
                value={form.standardDeduction}
                disabled={!canManage}
                onChange={(event) => setField("standardDeduction", event.target.value)}
              />
            </FormRow>
            <div className="sm:col-span-3">
              <FormRow label="Tax brackets (JSON)">
                <Textarea
                  rows={4}
                  className="font-mono text-xs"
                  value={form.bracketsJson}
                  disabled={!canManage}
                  onChange={(event) => setField("bracketsJson", event.target.value)}
                />
              </FormRow>
              <p className="mt-1 text-xs text-muted-foreground">
                Example: [{`{"upTo":"5000","ratePercent":"10"}`}, {`{"upTo":null,"ratePercent":"20"}`}]
              </p>
            </div>
          </div>

          <div className="grid gap-4 rounded-md border p-3 sm:grid-cols-3">
            <label className="flex items-center gap-2 text-sm font-medium sm:col-span-3">
              <Checkbox
                checked={Boolean(form.pensionEnabled)}
                disabled={!canManage}
                onChange={(event) => setField("pensionEnabled", event.target.checked)}
              />
              Enable pension contributions
            </label>
            <FormRow label="Employee percent">
              <Input
                value={form.pensionEmployee}
                disabled={!canManage}
                onChange={(event) => setField("pensionEmployee", event.target.value)}
              />
            </FormRow>
            <FormRow label="Employer percent">
              <Input
                value={form.pensionEmployer}
                disabled={!canManage}
                onChange={(event) => setField("pensionEmployer", event.target.value)}
              />
            </FormRow>
            <FormRow label="Cap base">
              <Input
                value={form.pensionCap}
                disabled={!canManage}
                placeholder="No cap"
                onChange={(event) => setField("pensionCap", event.target.value)}
              />
            </FormRow>
          </div>

          <FormRow label="Unpaid leave type codes (comma separated)">
            <Input value={form.unpaidCodes} disabled={!canManage} onChange={(event) => setField("unpaidCodes", event.target.value)} />
          </FormRow>

          <div className="grid gap-4 rounded-md border p-3 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <p className="text-sm font-medium">Final settlement</p>
              <p className="text-xs text-muted-foreground">
                Used to estimate leave encashment and gratuity when an employee offboards.
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium sm:col-span-3">
              <Checkbox
                checked={Boolean(form.finalLeaveEncashment)}
                disabled={!canManage}
                onChange={(event) => setField("finalLeaveEncashment", event.target.checked)}
              />
              Enable leave encashment estimate
            </label>
            <label className="flex items-center gap-2 text-sm font-medium sm:col-span-3">
              <Checkbox
                checked={Boolean(form.finalGratuity)}
                disabled={!canManage}
                onChange={(event) => setField("finalGratuity", event.target.checked)}
              />
              Enable gratuity estimate
            </label>
            <FormRow label="Gratuity days per year">
              <Input
                type="number"
                min="0.01"
                step="0.01"
                value={form.finalGratuityDays}
                disabled={!canManage}
                onChange={(event) => setField("finalGratuityDays", event.target.value)}
              />
            </FormRow>
            <FormRow label="Gratuity eligibility (months)">
              <Input
                type="number"
                min={0}
                max={120}
                step={1}
                value={form.finalGratuityMonths}
                disabled={!canManage}
                onChange={(event) => setField("finalGratuityMonths", event.target.value)}
              />
            </FormRow>
          </div>

          {error ? (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}
          {saved ? <p className="text-sm text-emerald-600">Payroll rules saved.</p> : null}
          {canManage ? (
            <div className="flex justify-end">
              <Button type="submit">Save rules</Button>
            </div>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
