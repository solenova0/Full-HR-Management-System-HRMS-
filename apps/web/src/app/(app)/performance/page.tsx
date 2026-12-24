"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createGoalSchema,
  createPerformanceCycleSchema,
  createPerformanceReviewSchema,
  submitReviewSchema,
  updateGoalSchema,
  updatePerformanceCycleSchema,
} from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { usePagination } from "@/lib/hooks";
import { useEmployeeOptions } from "@/lib/reference";
import { formatDate, fullName } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { CrudSection } from "@/components/crud-section";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function PerformancePage() {
  const { can } = useSession();

  if (!can("performance:read_self")) {
    return (
      <>
        <PageHeader title="Performance" />
        <ErrorState message="You do not have permission to view performance." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Performance" description="Review cycles, goals and performance reviews" />
      <Tabs defaultValue="cycles">
        <TabsList>
          <TabsTrigger value="cycles">Cycles</TabsTrigger>
          <TabsTrigger value="goals">Goals</TabsTrigger>
          <TabsTrigger value="reviews">Reviews</TabsTrigger>
        </TabsList>
        <TabsContent value="cycles">
          <CyclesTab />
        </TabsContent>
        <TabsContent value="goals">
          <GoalsTab />
        </TabsContent>
        <TabsContent value="reviews">
          <ReviewsTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

function useCycleOptions() {
  return useQuery({
    queryKey: ["performance-cycles", "options"],
    queryFn: async () => (await api.list<Record<string, any>>("/performance/cycles", { pageSize: 100 })).data,
  });
}

function CyclesTab() {
  const fields: FieldDef[] = React.useMemo(
    () => [
      { name: "name", label: "Cycle name", required: true, full: true },
      { name: "startDate", label: "Start date", type: "date", required: true },
      { name: "endDate", label: "End date", type: "date", required: true },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: true,
        options: [
          { value: "DRAFT", label: "Draft" },
          { value: "ACTIVE", label: "Active" },
          { value: "CLOSED", label: "Closed" },
        ],
      },
    ],
    [],
  );

  return (
    <CrudSection<Record<string, any>>
      title="Performance cycles"
      description="Review periods grouping goals and reviews"
      endpoint="/performance/cycles"
      queryKey="performance-cycles"
      fields={fields}
      createSchema={createPerformanceCycleSchema}
      updateSchema={updatePerformanceCycleSchema}
      createPermission="performance:manage"
      updatePermission="performance:manage"
      deletePermission="performance:manage"
      addLabel="New cycle"
      createTitle="Create performance cycle"
      editTitle="Edit performance cycle"
      searchPlaceholder="Search cycles"
      defaultValues={{ status: "DRAFT" }}
      columns={[
        { key: "name", label: "Cycle", render: (row) => <span className="font-medium">{row.name}</span> },
        {
          key: "period",
          label: "Period",
          render: (row) => `${formatDate(row.startDate)} – ${formatDate(row.endDate)}`,
        },
        { key: "goals", label: "Goals", render: (row) => row.goalCount ?? 0 },
        { key: "reviews", label: "Reviews", render: (row) => row.reviewCount ?? 0 },
        { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
      ]}
    />
  );
}

const GOAL_STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "CANCELLED"];

function GoalsTab() {
  const { can } = useSession();
  const canManage = can("performance:manage");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editRow, setEditRow] = React.useState<Record<string, any> | null>(null);
  const [deleteRow, setDeleteRow] = React.useState<Record<string, any> | null>(null);

  const employees = useEmployeeOptions();
  const cycles = useCycleOptions();
  const cycleOptions = React.useMemo(
    () => (cycles.data ?? []).map((row) => ({ value: row.id, label: row.name })),
    [cycles.data],
  );

  const createFields: FieldDef[] = React.useMemo(
    () => [
      { name: "employeeId", label: "Employee", type: "select", required: true, options: employees },
      { name: "cycleId", label: "Cycle", type: "select", options: cycleOptions },
      { name: "title", label: "Goal title", required: true, full: true },
      { name: "description", label: "Description", type: "textarea", full: true },
      { name: "target", label: "Target", required: true, full: true },
      { name: "weight", label: "Weight (%)", type: "number", required: true, min: 1, max: 100 },
      { name: "dueDate", label: "Due date", type: "date" },
    ],
    [employees, cycleOptions],
  );

  const editFields: FieldDef[] = React.useMemo(
    () => [
      ...createFields,
      { name: "progress", label: "Progress (%)", type: "number", min: 0, max: 100 },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: GOAL_STATUSES.map((value) => ({ value, label: value })),
      },
    ],
    [createFields],
  );

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["performance-goals", params],
    queryFn: () => api.list<Record<string, any>>("/performance/goals", params),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["performance-goals"] });
    await queryClient.invalidateQueries({ queryKey: ["performance-cycles"] });
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "employee",
      label: "Employee",
      render: (row) => (row.employee ? fullName(row.employee) : "—"),
    },
    {
      key: "goal",
      label: "Goal",
      render: (row) => (
        <div>
          <p className="font-medium">{row.title}</p>
          <p className="text-xs text-muted-foreground">{row.cycle?.name ?? "No cycle"}</p>
        </div>
      ),
    },
    { key: "target", label: "Target", render: (row) => row.target },
    { key: "weight", label: "Weight", render: (row) => `${row.weight}%` },
    {
      key: "progress",
      label: "Progress",
      render: (row) => (
        <div className="min-w-28">
          <p className="text-xs text-muted-foreground">{Number(row.progress ?? 0)}%</p>
          <div className="mt-1 h-1.5 w-full rounded bg-muted">
            <div className="h-1.5 rounded bg-primary" style={{ width: `${Math.min(100, Number(row.progress ?? 0))}%` }} />
          </div>
        </div>
      ),
    },
    { key: "dueDate", label: "Due", render: (row) => (row.dueDate ? formatDate(row.dueDate) : "—") },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => setEditRow(row)}>
            Update
          </Button>
          {canManage ? (
            <Button variant="ghost" size="sm" onClick={() => setDeleteRow(row)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Goals</CardTitle>
          <CardDescription>Employee goals and progress</CardDescription>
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
            {GOAL_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Add goal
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
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No goals yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Add goal"
        fields={createFields}
        schema={createGoalSchema}
        initialValues={{ weight: "100" }}
        wide
        submitLabel="Add goal"
        onSubmit={async (values) => {
          await api.post("/performance/goals", values);
          toast.success("Goal created");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(editRow)}
        onOpenChange={(open) => {
          if (!open) setEditRow(null);
        }}
        title="Update goal"
        fields={editFields}
        schema={updateGoalSchema}
        initialValues={editRow}
        wide
        submitLabel="Save changes"
        onSubmit={async (values) => {
          if (!editRow) return;
          await api.patch(`/performance/goals/${editRow.id}`, values);
          toast.success("Goal updated");
          await invalidate();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteRow)}
        onOpenChange={(open) => {
          if (!open) setDeleteRow(null);
        }}
        title="Delete goal"
        description={deleteRow ? `Delete "${deleteRow.title}"?` : ""}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteRow) return;
          await api.delete(`/performance/goals/${deleteRow.id}`);
          toast.success("Goal deleted");
          await invalidate();
        }}
      />
    </Card>
  );
}

const REVIEW_TYPES = ["SELF", "MANAGER", "PEER", "UPWARD"];
const REVIEW_STATUSES = ["DRAFT", "SUBMITTED", "FINALIZED"];

function ReviewsTab() {
  const { can } = useSession();
  const canManage = can("performance:manage");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editRow, setEditRow] = React.useState<Record<string, any> | null>(null);
  const [deleteRow, setDeleteRow] = React.useState<Record<string, any> | null>(null);

  const employees = useEmployeeOptions();
  const cycles = useCycleOptions();
  const cycleOptions = React.useMemo(
    () => (cycles.data ?? []).map((row) => ({ value: row.id, label: row.name })),
    [cycles.data],
  );

  const createFields: FieldDef[] = React.useMemo(
    () => [
      { name: "cycleId", label: "Cycle", type: "select", required: true, options: cycleOptions },
      { name: "employeeId", label: "Employee", type: "select", required: true, options: employees },
      { name: "reviewerEmployeeId", label: "Reviewer", type: "select", required: true, options: employees },
      {
        name: "type",
        label: "Type",
        type: "select",
        required: true,
        options: REVIEW_TYPES.map((value) => ({ value, label: value })),
      },
      { name: "dueDate", label: "Due date", type: "date" },
    ],
    [cycleOptions, employees],
  );

  const reviewFields: FieldDef[] = React.useMemo(
    () => [
      { name: "overallRating", label: "Overall rating (1–5)", type: "number", required: true, min: 1, max: 5, step: "0.1" },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: true,
        options: REVIEW_STATUSES.map((value) => ({ value, label: value })),
      },
      { name: "strengths", label: "Strengths", type: "textarea", full: true },
      { name: "improvements", label: "Areas for improvement", type: "textarea", full: true },
      { name: "comments", label: "Comments", type: "textarea", full: true },
    ],
    [],
  );

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["performance-reviews", params],
    queryFn: () => api.list<Record<string, any>>("/performance/reviews", params),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["performance-reviews"] });
    await queryClient.invalidateQueries({ queryKey: ["performance-cycles"] });
  };

  const columns: Column<Record<string, any>>[] = [
    { key: "employee", label: "Employee", render: (row) => (row.employee ? fullName(row.employee) : "—") },
    { key: "reviewer", label: "Reviewer", render: (row) => (row.reviewer ? fullName(row.reviewer) : "—") },
    { key: "cycle", label: "Cycle", render: (row) => row.cycle?.name ?? "—" },
    { key: "type", label: "Type" },
    { key: "dueDate", label: "Due", render: (row) => (row.dueDate ? formatDate(row.dueDate) : "—") },
    { key: "rating", label: "Rating", render: (row) => row.overallRating ?? "—" },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-1">
          {row.status !== "FINALIZED" || canManage ? (
            <Button variant="ghost" size="sm" onClick={() => setEditRow(row)}>
              {row.status === "DRAFT" ? "Submit" : "Edit"}
            </Button>
          ) : null}
          {canManage ? (
            <Button variant="ghost" size="sm" onClick={() => setDeleteRow(row)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Performance reviews</CardTitle>
          <CardDescription>Self, manager, peer and upward reviews</CardDescription>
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
            {REVIEW_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create review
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
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No reviews yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create review"
        fields={createFields}
        schema={createPerformanceReviewSchema}
        initialValues={{ type: "MANAGER" }}
        submitLabel="Create review"
        onSubmit={async (values) => {
          await api.post("/performance/reviews", values);
          toast.success("Review created");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(editRow)}
        onOpenChange={(open) => {
          if (!open) setEditRow(null);
        }}
        title={editRow?.status === "DRAFT" ? "Submit review" : "Edit review"}
        fields={reviewFields}
        schema={submitReviewSchema}
        initialValues={{
          ...editRow,
          status: editRow?.status === "DRAFT" ? "SUBMITTED" : editRow?.status,
        }}
        wide
        submitLabel={editRow?.status === "DRAFT" ? "Submit review" : "Save review"}
        onSubmit={async (values) => {
          if (!editRow) return;
          await api.patch(`/performance/reviews/${editRow.id}`, values);
          toast.success("Review saved");
          await invalidate();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteRow)}
        onOpenChange={(open) => {
          if (!open) setDeleteRow(null);
        }}
        title="Delete review"
        description="Delete this performance review?"
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteRow) return;
          await api.delete(`/performance/reviews/${deleteRow.id}`);
          toast.success("Review deleted");
          await invalidate();
        }}
      />
    </Card>
  );
}
