"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  createOnboardingSchema,
  onboardingTemplateSchema,
  updateOnboardingTemplateSchema,
} from "@hrms/contracts";
import { api, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useDepartmentsOptions, useEmployeeOptions } from "@/lib/reference";
import { formatDate, fullName } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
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

const TASK_CATEGORIES = ["DOCUMENTS", "IT", "HR", "COMPLIANCE", "TRAINING", "OTHER"];
const ASSIGNEE_ROLES = ["HR", "MANAGER", "EMPLOYEE", "IT"];
const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "BLOCKED"];

export default function OnboardingPage() {
  const { can } = useSession();

  if (!can("onboarding:read")) {
    return (
      <>
        <PageHeader title="Onboarding" />
        <ErrorState message="You do not have permission to view onboarding." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Onboarding" description="New-hire checklists and templates" />
      <Tabs defaultValue="instances">
        <TabsList>
          <TabsTrigger value="instances">Instances</TabsTrigger>
          <TabsTrigger value="templates">Templates</TabsTrigger>
        </TabsList>
        <TabsContent value="instances">
          <InstancesTab />
        </TabsContent>
        <TabsContent value="templates">
          <TemplatesTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

function InstancesTab() {
  const { can } = useSession();
  const canManage = can("onboarding:manage");
  const queryClient = useQueryClient();
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [detailId, setDetailId] = React.useState<string | null>(null);

  const employees = useEmployeeOptions();
  const templatesQuery = useQuery({
    queryKey: ["onboarding-templates", "options"],
    queryFn: async () => (await api.one<Record<string, any>[]>("/onboarding/templates")).filter((row) => row.isActive),
    enabled: canManage,
  });

  const createFields: FieldDef[] = React.useMemo(
    () => [
      { name: "employeeId", label: "Employee", type: "select", required: true, options: employees },
      {
        name: "templateId",
        label: "Template",
        type: "select",
        required: true,
        options: (templatesQuery.data ?? []).map((row) => ({ value: row.id, label: row.name })),
      },
      { name: "startDate", label: "Start date", type: "date", required: true },
    ],
    [employees, templatesQuery.data],
  );

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["onboarding-instances", params],
    queryFn: () => api.list<Record<string, any>>("/onboarding/instances", params),
  });

  const columns: Column<Record<string, any>>[] = [
    {
      key: "employee",
      label: "Employee",
      render: (row) => (
        <div>
          <p className="font-medium">{row.employee ? fullName(row.employee) : "—"}</p>
          <p className="text-xs text-muted-foreground">{row.employee?.employeeNumber ?? ""}</p>
        </div>
      ),
    },
    { key: "template", label: "Template", render: (row) => row.template?.name ?? "—" },
    { key: "startDate", label: "Start date", render: (row) => formatDate(row.startDate) },
    {
      key: "progress",
      label: "Progress",
      render: (row) => (
        <div className="min-w-32">
          <p className="text-xs text-muted-foreground">
            {row.completedTasks} / {row.totalTasks} tasks
          </p>
          <div className="mt-1 h-1.5 w-full rounded bg-muted">
            <div className="h-1.5 rounded bg-primary" style={{ width: `${row.progressPercent ?? 0}%` }} />
          </div>
        </div>
      ),
    },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right",
      render: (row) => (
        <Button variant="ghost" size="sm" onClick={() => setDetailId(row.id)}>
          Open checklist
        </Button>
      ),
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Onboarding instances</CardTitle>
          <CardDescription>Active and completed onboarding checklists</CardDescription>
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
            {["PENDING", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Start onboarding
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
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No onboarding instances" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Start onboarding"
        fields={createFields}
        schema={createOnboardingSchema}
        submitLabel="Start onboarding"
        onSubmit={async (values) => {
          await api.post("/onboarding/instances", values);
          toast.success("Onboarding started");
          await queryClient.invalidateQueries({ queryKey: ["onboarding-instances"] });
        }}
      />

      <ChecklistDialog
        instanceId={detailId}
        kind="onboarding"
        onClose={() => setDetailId(null)}
        onChanged={() => queryClient.invalidateQueries({ queryKey: ["onboarding-instances"] })}
      />
    </Card>
  );
}

function ChecklistDialog({
  instanceId,
  kind,
  onClose,
  onChanged,
}: {
  instanceId: string | null;
  kind: "onboarding" | "offboarding";
  onClose: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const [busyTask, setBusyTask] = React.useState<string | null>(null);
  const detail = useQuery({
    queryKey: [`${kind}-instances`, "detail", instanceId],
    queryFn: async () => (await api.get<Record<string, any>>(`/${kind}/instances/${instanceId}`)).data,
    enabled: Boolean(instanceId),
  });
  const instance = detail.data;

  const updateTask = async (taskId: string, status: string) => {
    if (!instanceId) return;
    setBusyTask(taskId);
    try {
      await api.patch(`/${kind}/instances/${instanceId}/tasks/${taskId}`, { status });
      toast.success("Task updated");
      await queryClient.invalidateQueries({ queryKey: [`${kind}-instances`] });
      await onChanged();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyTask(null);
    }
  };

  return (
    <Dialog open={Boolean(instanceId)} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {kind === "onboarding" ? "Onboarding checklist" : "Offboarding checklist"}
            {instance?.employee ? ` — ${fullName(instance.employee)}` : ""}
          </DialogTitle>
          <DialogDescription>
            {instance
              ? `${instance.completedTasks} of ${instance.totalTasks} tasks completed (${instance.progressPercent}%)`
              : "Loading checklist…"}
          </DialogDescription>
        </DialogHeader>
        {detail.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : detail.isError ? (
          <ErrorState message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />
        ) : instance?.tasks?.length ? (
          <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
            {instance.tasks.map((task: Record<string, any>) => (
              <div key={task.id} className="flex items-start justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{task.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {task.category} · {task.assigneeRole}
                    {task.dueDate ? ` · due ${formatDate(task.dueDate)}` : ""}
                  </p>
                  {task.description ? <p className="mt-1 text-xs text-muted-foreground">{task.description}</p> : null}
                </div>
                <Select
                  value={task.status}
                  disabled={busyTask === task.id}
                  onChange={(event) => void updateTask(task.id, event.target.value)}
                  className="w-36 shrink-0"
                >
                  {TASK_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {value.replace(/_/g, " ")}
                    </option>
                  ))}
                </Select>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No tasks in this checklist.</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface TemplateTaskDraft {
  title: string;
  description: string;
  category: string;
  dueOffsetDays: string;
  assigneeRole: string;
}

function emptyTask(): TemplateTaskDraft {
  return { title: "", description: "", category: "HR", dueOffsetDays: "0", assigneeRole: "HR" };
}

function TemplatesTab() {
  const { can } = useSession();
  const canManage = can("onboarding:manage");
  const queryClient = useQueryClient();
  const departments = useDepartmentsOptions();
  const [editRow, setEditRow] = React.useState<Record<string, any> | null | undefined>(undefined);
  const [deleteRow, setDeleteRow] = React.useState<Record<string, any> | null>(null);

  const query = useQuery({
    queryKey: ["onboarding-templates"],
    queryFn: async () => api.one<Record<string, any>[]>("/onboarding/templates"),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["onboarding-templates"] });
  const rows = query.data ?? [];

  const columns: Column<Record<string, any>>[] = [
    {
      key: "name",
      label: "Template",
      render: (row) => (
        <div>
          <p className="font-medium">{row.name}</p>
          <p className="text-xs text-muted-foreground">{row.department?.name ?? "All departments"}</p>
        </div>
      ),
    },
    { key: "tasks", label: "Tasks", render: (row) => row.tasks?.length ?? 0 },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.isActive ? "ACTIVE" : "INACTIVE"} />,
    },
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
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setDeleteRow(row)}>
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </Button>
        </div>
      ),
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Onboarding templates</CardTitle>
          <CardDescription>Reusable checklists applied to new hires</CardDescription>
        </div>
        {canManage ? (
          <Button size="sm" onClick={() => setEditRow(null)}>
            <Plus className="h-4 w-4" />
            New template
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <DataTable columns={columns} rows={rows} loading={query.isLoading} emptyMessage="No templates yet" />
        )}
      </CardContent>

      <TemplateDialog
        open={editRow !== undefined}
        template={editRow ?? null}
        departments={departments}
        onClose={() => setEditRow(undefined)}
        onSaved={async () => {
          await invalidate();
          setEditRow(undefined);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteRow)}
        onOpenChange={(open) => {
          if (!open) setDeleteRow(null);
        }}
        title="Delete template"
        description={deleteRow ? `Delete "${deleteRow.name}"? Existing instances are not affected.` : ""}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteRow) return;
          await api.delete(`/onboarding/templates/${deleteRow.id}`);
          toast.success("Template deleted");
          await invalidate();
        }}
      />
    </Card>
  );
}

function TemplateDialog({
  open,
  template,
  departments,
  onClose,
  onSaved,
}: {
  open: boolean;
  template: Record<string, any> | null;
  departments: { value: string; label: string }[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = React.useState("");
  const [departmentId, setDepartmentId] = React.useState("");
  const [isActive, setIsActive] = React.useState(true);
  const [tasks, setTasks] = React.useState<TemplateTaskDraft[]>([emptyTask()]);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setName(template?.name ?? "");
    setDepartmentId(template?.departmentId ?? "");
    setIsActive(template?.isActive ?? true);
    setTasks(
      template?.tasks?.length
        ? template.tasks.map((task: Record<string, any>) => ({
            title: task.title ?? "",
            description: task.description ?? "",
            category: task.category ?? "HR",
            dueOffsetDays: String(task.dueOffsetDays ?? 0),
            assigneeRole: task.assigneeRole ?? "HR",
          }))
        : [emptyTask()],
    );
    setErrors({});
  }, [open, template]);

  const setTask = (index: number, patch: Partial<TemplateTaskDraft>) => {
    setTasks((current) => current.map((task, i) => (i === index ? { ...task, ...patch } : task)));
  };

  const submit = async () => {
    const payload = {
      name: name.trim(),
      departmentId: departmentId || null,
      tasks: tasks.map((task) => ({
        title: task.title.trim(),
        description: task.description.trim() || undefined,
        category: task.category,
        dueOffsetDays: task.dueOffsetDays || "0",
        assigneeRole: task.assigneeRole,
      })),
    };
    const schema = template ? updateOnboardingTemplateSchema : onboardingTemplateSchema;
    const input = template ? { ...payload, isActive } : payload;
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const plain: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        plain[issue.path.join(".")] = issue.message;
      }
      setErrors(plain);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (template) await api.patch(`/onboarding/templates/${template.id}`, parsed.data);
      else await api.post("/onboarding/templates", parsed.data);
      toast.success(template ? "Template updated" : "Template created");
      await onSaved();
    } catch (error) {
      setErrors(fieldErrors(error));
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const nameError = errors.name;
  const tasksError = errors["tasks"] ?? Object.entries(errors).find(([key]) => key.startsWith("tasks."))?.[1];

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{template ? "Edit template" : "New onboarding template"}</DialogTitle>
          <DialogDescription>Tasks are created for each employee onboarded with this template.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Template name</label>
              <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Standard onboarding" />
              {nameError ? <p className="mt-1 text-xs text-destructive">{nameError}</p> : null}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Department</label>
              <Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                <option value="">All departments</option>
                {departments.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {template ? (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />
              Active template
            </label>
          ) : null}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Tasks</p>
              <Button type="button" variant="outline" size="sm" onClick={() => setTasks((current) => [...current, emptyTask()])}>
                <Plus className="h-3.5 w-3.5" />
                Add task
              </Button>
            </div>
            {tasksError ? <p className="text-xs text-destructive">{tasksError}</p> : null}
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {tasks.map((task, index) => (
                <div key={index} className="rounded-md border p-3">
                  <div className="flex items-start gap-2">
                    <Input
                      value={task.title}
                      onChange={(event) => setTask(index, { title: event.target.value })}
                      placeholder="Task title"
                      className="flex-1"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={tasks.length === 1}
                      onClick={() => setTasks((current) => current.filter((_, i) => i !== index))}
                      aria-label="Remove task"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    <Select value={task.category} onChange={(event) => setTask(index, { category: event.target.value })}>
                      {TASK_CATEGORIES.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </Select>
                    <Select value={task.assigneeRole} onChange={(event) => setTask(index, { assigneeRole: event.target.value })}>
                      {ASSIGNEE_ROLES.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </Select>
                    <Input
                      type="number"
                      min={0}
                      max={365}
                      value={task.dueOffsetDays}
                      onChange={(event) => setTask(index, { dueOffsetDays: event.target.value })}
                      placeholder="Due offset (days)"
                    />
                  </div>
                  <Textarea
                    value={task.description}
                    onChange={(event) => setTask(index, { description: event.target.value })}
                    placeholder="Description (optional)"
                    rows={2}
                    className="mt-2"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={saving}>
            <Check className="h-4 w-4" />
            {saving ? "Saving…" : template ? "Save changes" : "Create template"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
