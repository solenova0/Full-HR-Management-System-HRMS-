"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  completeTrainingSchema,
  createTrainingCourseSchema,
  createTrainingSessionSchema,
  enrollTrainingSchema,
  updateTrainingCourseSchema,
  updateTrainingSessionSchema,
} from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { usePagination } from "@/lib/hooks";
import { useEmployeeOptions } from "@/lib/reference";
import { formatDate, formatDateTime, fullName } from "@/lib/utils";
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

const ENROLLMENT_STATUSES = ["ENROLLED", "COMPLETED", "NO_SHOW", "CANCELLED"];
const SESSION_STATUSES = ["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];

export default function TrainingPage() {
  const { can } = useSession();

  if (!can("training:read")) {
    return (
      <>
        <PageHeader title="Training" />
        <ErrorState message="You do not have permission to view training." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Training" description="Courses, sessions, enrollments and certificates" />
      <Tabs defaultValue="courses">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="courses">Courses</TabsTrigger>
          <TabsTrigger value="sessions">Sessions</TabsTrigger>
          <TabsTrigger value="enrollments">Enrollments</TabsTrigger>
          <TabsTrigger value="certificates">Certificates</TabsTrigger>
        </TabsList>
        <TabsContent value="courses">
          <CoursesTab />
        </TabsContent>
        <TabsContent value="sessions">
          <SessionsTab />
        </TabsContent>
        <TabsContent value="enrollments">
          <EnrollmentsTab />
        </TabsContent>
        <TabsContent value="certificates">
          <CertificatesTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

function useCourseOptions(enabled = true) {
  return useQuery({
    queryKey: ["training-courses", "options"],
    queryFn: async () => (await api.list<Record<string, any>>("/training/courses", { pageSize: 100 })).data,
    enabled,
  });
}

function CoursesTab() {
  const fields: FieldDef[] = React.useMemo(
    () => [
      { name: "title", label: "Course title", required: true, full: true },
      { name: "code", label: "Course code", required: true, placeholder: "SEC-101" },
      { name: "category", label: "Category", placeholder: "Compliance" },
      { name: "durationHours", label: "Duration (hours)", type: "number", required: true, min: 0, step: "0.5" },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: true,
        options: [
          { value: "DRAFT", label: "Draft" },
          { value: "ACTIVE", label: "Active" },
          { value: "ARCHIVED", label: "Archived" },
        ],
      },
      { name: "description", label: "Description", type: "textarea", full: true },
      { name: "isMandatory", label: "Mandatory training", type: "checkbox", full: true },
    ],
    [],
  );

  return (
    <CrudSection<Record<string, any>>
      title="Training courses"
      description="Course catalogue available for sessions"
      endpoint="/training/courses"
      queryKey="training-courses"
      fields={fields}
      createSchema={createTrainingCourseSchema}
      updateSchema={updateTrainingCourseSchema}
      createPermission="training:manage"
      updatePermission="training:manage"
      deletePermission="training:manage"
      addLabel="Add course"
      createTitle="Create course"
      editTitle="Edit course"
      searchPlaceholder="Search courses"
      defaultValues={{ durationHours: "1", status: "ACTIVE", isMandatory: false }}
      formWide
      columns={[
        {
          key: "course",
          label: "Course",
          render: (row) => (
            <div>
              <p className="font-medium">{row.title}</p>
              <p className="text-xs text-muted-foreground">{row.code}</p>
            </div>
          ),
        },
        { key: "category", label: "Category", render: (row) => row.category || "—" },
        { key: "durationHours", label: "Duration", render: (row) => `${row.durationHours}h` },
        {
          key: "mandatory",
          label: "Mandatory",
          render: (row) => <StatusBadge status={row.isMandatory ? "MANDATORY" : "OPTIONAL"} />,
        },
        { key: "sessions", label: "Sessions", render: (row) => row.sessionCount ?? 0 },
        { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
      ]}
    />
  );
}

function SessionsTab() {
  const { can } = useSession();
  const canManage = can("training:manage");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editRow, setEditRow] = React.useState<Record<string, any> | null>(null);
  const [deleteRow, setDeleteRow] = React.useState<Record<string, any> | null>(null);

  const coursesQuery = useCourseOptions(canManage);
  const courseOptions = React.useMemo(
    () => (coursesQuery.data ?? []).map((row) => ({ value: row.id, label: `${row.title} (${row.code})` })),
    [coursesQuery.data],
  );

  const baseFields: FieldDef[] = React.useMemo(
    () => [
      { name: "courseId", label: "Course", type: "select", required: true, options: courseOptions },
      { name: "title", label: "Session title", required: true },
      { name: "startsAt", label: "Starts at", type: "datetime-local", required: true },
      { name: "endsAt", label: "Ends at", type: "datetime-local", required: true },
      { name: "location", label: "Location", placeholder: "Room / URL" },
      { name: "capacity", label: "Capacity", type: "number", min: 1 },
    ],
    [courseOptions],
  );

  const editFields: FieldDef[] = React.useMemo(
    () => [
      ...baseFields,
      {
        name: "status",
        label: "Status",
        type: "select",
        required: true,
        options: SESSION_STATUSES.map((value) => ({ value, label: value.replace(/_/g, " ") })),
      },
    ],
    [baseFields],
  );

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["training-sessions", params],
    queryFn: () => api.list<Record<string, any>>("/training/sessions", params),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["training-sessions"] });
    await queryClient.invalidateQueries({ queryKey: ["training-courses"] });
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "session",
      label: "Session",
      render: (row) => (
        <div>
          <p className="font-medium">{row.title}</p>
          <p className="text-xs text-muted-foreground">{row.course?.title ?? "—"}</p>
        </div>
      ),
    },
    { key: "startsAt", label: "Starts", render: (row) => formatDateTime(row.startsAt) },
    { key: "location", label: "Location", render: (row) => row.location || "—" },
    {
      key: "capacity",
      label: "Enrollment",
      render: (row) => (
        <div>
          <p>
            {row.enrollmentCount ?? 0}
            {row.capacity ? ` / ${row.capacity}` : ""}
          </p>
          <p className="text-xs text-muted-foreground">{row.completedCount ?? 0} completed</p>
        </div>
      ),
    },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
  ];
  if (canManage) {
    columns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={() => setEditRow(row)}>
            Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDeleteRow(row)}>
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
          <CardTitle>Training sessions</CardTitle>
          <CardDescription>Scheduled deliveries of courses</CardDescription>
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
            {SESSION_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Schedule session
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
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No training sessions" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Schedule training session"
        fields={baseFields}
        schema={createTrainingSessionSchema}
        wide
        submitLabel="Schedule session"
        onSubmit={async (values) => {
          await api.post("/training/sessions", values);
          toast.success("Session scheduled");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(editRow)}
        onOpenChange={(open) => {
          if (!open) setEditRow(null);
        }}
        title="Edit training session"
        fields={editFields}
        schema={updateTrainingSessionSchema}
        initialValues={editRow}
        wide
        submitLabel="Save changes"
        onSubmit={async (values) => {
          if (!editRow) return;
          await api.patch(`/training/sessions/${editRow.id}`, values);
          toast.success("Session updated");
          await invalidate();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteRow)}
        onOpenChange={(open) => {
          if (!open) setDeleteRow(null);
        }}
        title="Delete training session"
        description={deleteRow ? `Delete "${deleteRow.title}"?` : ""}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteRow) return;
          await api.delete(`/training/sessions/${deleteRow.id}`);
          toast.success("Session deleted");
          await invalidate();
        }}
      />
    </Card>
  );
}

function EnrollmentsTab() {
  const { can } = useSession();
  const canManage = can("training:manage");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [enrollOpen, setEnrollOpen] = React.useState(false);
  const [completeRow, setCompleteRow] = React.useState<Record<string, any> | null>(null);

  const employees = useEmployeeOptions(canManage);
  const sessionsQuery = useQuery({
    queryKey: ["training-sessions", "options"],
    queryFn: async () => (await api.list<Record<string, any>>("/training/sessions", { pageSize: 100 })).data,
    enabled: enrollOpen,
  });
  const sessionOptions = React.useMemo(
    () =>
      (sessionsQuery.data ?? [])
        .filter((row) => !["COMPLETED", "CANCELLED"].includes(row.status))
        .map((row) => ({
          value: row.id,
          label: `${row.title} · ${row.course?.title ?? ""} · ${formatDateTime(row.startsAt)}`,
        })),
    [sessionsQuery.data],
  );

  const enrollFields: FieldDef[] = React.useMemo(
    () => [
      { name: "sessionId", label: "Session", type: "select", required: true, options: sessionOptions, full: true },
      ...(canManage ? [{ name: "employeeId", label: "Employee", type: "select" as const, options: employees }] : []),
    ],
    [sessionOptions, canManage, employees],
  );

  const completeFields: FieldDef[] = React.useMemo(
    () => [
      {
        name: "status",
        label: "Outcome",
        type: "select",
        required: true,
        options: [
          { value: "COMPLETED", label: "Completed" },
          { value: "NO_SHOW", label: "No show" },
          { value: "CANCELLED", label: "Cancelled" },
        ],
      },
      { name: "score", label: "Score (0–100)", type: "number", min: 0, max: 100, step: "0.01" },
    ],
    [],
  );

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["training-enrollments", params],
    queryFn: () => api.list<Record<string, any>>("/training/enrollments", params),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["training-enrollments"] });
    await queryClient.invalidateQueries({ queryKey: ["training-sessions"] });
    await queryClient.invalidateQueries({ queryKey: ["training-certificates"] });
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "employee",
      label: "Employee",
      render: (row) => (row.employee ? fullName(row.employee) : "—"),
    },
    {
      key: "session",
      label: "Session",
      render: (row) => (
        <div>
          <p className="font-medium">{row.session?.title ?? "—"}</p>
          <p className="text-xs text-muted-foreground">{row.session?.course?.title ?? ""}</p>
        </div>
      ),
    },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "score", label: "Score", render: (row) => row.score ?? "—" },
    { key: "completedAt", label: "Completed", render: (row) => (row.completedAt ? formatDate(row.completedAt) : "—") },
    { key: "certificate", label: "Certificate", render: (row) => row.certificate?.number ?? "—" },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) =>
        row.status === "ENROLLED" ? (
          <Button variant="ghost" size="sm" onClick={() => setCompleteRow(row)}>
            Record completion
          </Button>
        ) : null,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Enrollments</CardTitle>
          <CardDescription>Employee training attendance and completion</CardDescription>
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
            {ENROLLMENT_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
          <Button size="sm" onClick={() => setEnrollOpen(true)}>
            <Plus className="h-4 w-4" />
            Enroll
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
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No enrollments yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={enrollOpen}
        onOpenChange={setEnrollOpen}
        title={canManage ? "Enroll employee" : "Enroll in training"}
        fields={enrollFields}
        schema={enrollTrainingSchema}
        wide
        submitLabel="Enroll"
        onSubmit={async (values) => {
          await api.post("/training/enrollments", values);
          toast.success("Enrolled in training");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(completeRow)}
        onOpenChange={(open) => {
          if (!open) setCompleteRow(null);
        }}
        title="Record training completion"
        description={
          completeRow
            ? `${completeRow.employee ? fullName(completeRow.employee) : "Employee"} · ${completeRow.session?.title ?? "Session"}`
            : undefined
        }
        fields={completeFields}
        schema={completeTrainingSchema}
        initialValues={{ status: "COMPLETED" }}
        submitLabel="Save outcome"
        onSubmit={async (values) => {
          if (!completeRow) return;
          await api.post(`/training/enrollments/${completeRow.id}/complete`, values);
          toast.success("Training outcome recorded");
          await invalidate();
        }}
      />
    </Card>
  );
}

function CertificatesTab() {
  const { page, setPage } = usePagination(20);
  const params = { page, pageSize: 20 };
  const query = useQuery({
    queryKey: ["training-certificates", params],
    queryFn: () => api.list<Record<string, any>>("/training/certificates", params),
  });

  const columns: Column<Record<string, any>>[] = [
    { key: "number", label: "Certificate", render: (row) => <span className="font-medium">{row.number}</span> },
    { key: "employee", label: "Employee", render: (row) => (row.enrollment?.employee ? fullName(row.enrollment.employee) : "—") },
    {
      key: "training",
      label: "Training",
      render: (row) => (
        <div>
          <p className="font-medium">{row.enrollment?.session?.title ?? "—"}</p>
          <p className="text-xs text-muted-foreground">{row.enrollment?.session?.course?.title ?? ""}</p>
        </div>
      ),
    },
    { key: "issuedAt", label: "Issued", render: (row) => formatDate(row.issuedAt) },
    { key: "expiresAt", label: "Expires", render: (row) => (row.expiresAt ? formatDate(row.expiresAt) : "—") },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Training certificates</CardTitle>
        <CardDescription>Certificates issued on training completion</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No certificates issued" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
