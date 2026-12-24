"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createOffboardingSchema } from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useEmployeeOptions } from "@/lib/reference";
import { formatDate, fullName } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { ErrorState, PageHeader } from "@/components/ui/misc";

const TASK_CATEGORIES = ["ASSETS", "ACCESS", "FINAL_PAY", "DOCUMENTS", "HR"];
const ASSIGNEE_ROLES = ["HR", "MANAGER", "EMPLOYEE", "IT", "FINANCE"];
const TASK_STATUSES = ["PENDING", "IN_PROGRESS", "COMPLETED", "BLOCKED"];
const REASONS = ["RESIGNATION", "DISMISSAL", "END_OF_CONTRACT", "RETIREMENT", "OTHER"];

interface OffboardingTaskDraft {
  title: string;
  category: string;
  assigneeRole: string;
}

export default function OffboardingPage() {
  const { can } = useSession();
  const canManage = can("onboarding:manage");
  const canRead = can("onboarding:read");
  const queryClient = useQueryClient();
  const [page, setPage] = React.useState(1);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [detailId, setDetailId] = React.useState<string | null>(null);

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["offboarding-instances", params],
    queryFn: () => api.list<Record<string, any>>("/offboarding/instances", params),
    enabled: canRead,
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
    { key: "lastWorkingDate", label: "Last working day", render: (row) => formatDate(row.lastWorkingDate) },
    { key: "reason", label: "Reason", render: (row) => String(row.reason).replace(/_/g, " ") },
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

  if (!canRead) {
    return (
      <>
        <PageHeader title="Offboarding" />
        <ErrorState message="You do not have permission to view offboarding." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Offboarding" description="Exit checklists for departing employees" />
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Offboarding instances</CardTitle>
            <CardDescription>Pending and completed exit checklists</CardDescription>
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
                Start offboarding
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
              <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No offboarding instances" />
              <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <CreateOffboardingDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onSaved={async () => {
          setCreateOpen(false);
          await queryClient.invalidateQueries({ queryKey: ["offboarding-instances"] });
        }}
      />

      <OffboardingDetailDialog
        instanceId={detailId}
        onClose={() => setDetailId(null)}
        onChanged={() => queryClient.invalidateQueries({ queryKey: ["offboarding-instances"] })}
      />
    </>
  );
}

function CreateOffboardingDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const employees = useEmployeeOptions();
  const [employeeId, setEmployeeId] = React.useState("");
  const [lastWorkingDate, setLastWorkingDate] = React.useState("");
  const [reason, setReason] = React.useState("RESIGNATION");
  const [tasks, setTasks] = React.useState<OffboardingTaskDraft[]>([
    { title: "", category: "ASSETS", assigneeRole: "HR" },
  ]);
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setEmployeeId("");
    setLastWorkingDate("");
    setReason("RESIGNATION");
    setTasks([{ title: "", category: "ASSETS", assigneeRole: "HR" }]);
    setError("");
  }, [open]);

  const setTask = (index: number, patch: Partial<OffboardingTaskDraft>) => {
    setTasks((current) => current.map((task, i) => (i === index ? { ...task, ...patch } : task)));
  };

  const submit = async () => {
    const parsed = createOffboardingSchema.safeParse({
      employeeId,
      lastWorkingDate,
      reason,
      tasks: tasks.map((task) => ({ ...task, title: task.title.trim() })),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please complete the form");
      return;
    }
    setSaving(true);
    try {
      await api.post("/offboarding/instances", parsed.data);
      toast.success("Offboarding started");
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Start offboarding</DialogTitle>
          <DialogDescription>Create an exit checklist for a departing employee.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Employee</label>
              <Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
                <option value="">Select employee…</option>
                {employees.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Last working date</label>
              <Input type="date" value={lastWorkingDate} onChange={(event) => setLastWorkingDate(event.target.value)} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Reason</label>
            <Select value={reason} onChange={(event) => setReason(event.target.value)}>
              {REASONS.map((value) => (
                <option key={value} value={value}>
                  {value.replace(/_/g, " ")}
                </option>
              ))}
            </Select>
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium">Tasks</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTasks((current) => [...current, { title: "", category: "HR", assigneeRole: "HR" }])}
              >
                <Plus className="h-3.5 w-3.5" />
                Add task
              </Button>
            </div>
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {tasks.map((task, index) => (
                <div key={index} className="flex items-center gap-2">
                  <Input
                    value={task.title}
                    onChange={(event) => setTask(index, { title: event.target.value })}
                    placeholder="Task title"
                    className="flex-1"
                  />
                  <Select value={task.category} onChange={(event) => setTask(index, { category: event.target.value })} className="w-36">
                    {TASK_CATEGORIES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </Select>
                  <Select value={task.assigneeRole} onChange={(event) => setTask(index, { assigneeRole: event.target.value })} className="w-32">
                    {ASSIGNEE_ROLES.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </Select>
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
            {saving ? "Starting…" : "Start offboarding"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OffboardingDetailDialog({
  instanceId,
  onClose,
  onChanged,
}: {
  instanceId: string | null;
  onClose: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const [busyTask, setBusyTask] = React.useState<string | null>(null);
  const detail = useQuery({
    queryKey: ["offboarding-instances", "detail", instanceId],
    queryFn: async () => (await api.get<Record<string, any>>(`/offboarding/instances/${instanceId}`)).data,
    enabled: Boolean(instanceId),
  });
  const instance = detail.data;

  const updateTask = async (taskId: string, status: string) => {
    if (!instanceId) return;
    setBusyTask(taskId);
    try {
      await api.patch(`/offboarding/instances/${instanceId}/tasks/${taskId}`, { status });
      toast.success("Task updated");
      await queryClient.invalidateQueries({ queryKey: ["offboarding-instances"] });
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
            Offboarding checklist{instance?.employee ? ` — ${fullName(instance.employee)}` : ""}
          </DialogTitle>
          <DialogDescription>
            {instance
              ? `Last working day ${formatDate(instance.lastWorkingDate)} · ${instance.completedTasks} of ${instance.totalTasks} tasks completed`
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
              <div key={task.id} className="flex items-center justify-between gap-3 rounded-md border p-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{task.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {task.category} · {task.assigneeRole}
                    {task.completedAt ? ` · completed ${formatDate(task.completedAt)}` : ""}
                  </p>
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
