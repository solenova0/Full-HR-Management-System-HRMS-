"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { createOffboardingSchema, finalSettlementAdjustmentSchema, recordExitInterviewSchema } from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useEmployeeOptions } from "@/lib/reference";
import { formatCurrency, formatDate, fullName } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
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
    {
      key: "exitInterview",
      label: "Exit interview",
      render: (row) =>
        row.exitInterview ? (
          <Badge variant="success">Recorded</Badge>
        ) : (
          <Badge variant="outline">Not recorded</Badge>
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
        canManage={canManage}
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
  canManage,
  onClose,
  onChanged,
}: {
  instanceId: string | null;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const queryClient = useQueryClient();
  const [busyTask, setBusyTask] = React.useState<string | null>(null);
  const [interviewDate, setInterviewDate] = React.useState("");
  const [reasonForLeaving, setReasonForLeaving] = React.useState("");
  const [whatWentWell, setWhatWentWell] = React.useState("");
  const [areasForImprovement, setAreasForImprovement] = React.useState("");
  const [overallFeedback, setOverallFeedback] = React.useState("");
  const [rehireEligible, setRehireEligible] = React.useState("");
  const [interviewError, setInterviewError] = React.useState("");
  const [savingInterview, setSavingInterview] = React.useState(false);
  const detail = useQuery({
    queryKey: ["offboarding-instances", "detail", instanceId],
    queryFn: async () => (await api.get<Record<string, any>>(`/offboarding/instances/${instanceId}`)).data,
    enabled: Boolean(instanceId),
  });
  const instance = detail.data;
  const exitInterview = instance?.exitInterview;

  React.useEffect(() => {
    if (!instanceId) return;
    const responses =
      exitInterview?.responses && typeof exitInterview.responses === "object" && !Array.isArray(exitInterview.responses)
        ? (exitInterview.responses as Record<string, unknown>)
        : {};
    setInterviewDate(
      exitInterview?.interviewDate
        ? String(exitInterview.interviewDate).slice(0, 10)
        : instance?.lastWorkingDate
          ? String(instance.lastWorkingDate).slice(0, 10)
          : "",
    );
    setReasonForLeaving(typeof responses.reasonForLeaving === "string" ? responses.reasonForLeaving : "");
    setWhatWentWell(typeof responses.whatWentWell === "string" ? responses.whatWentWell : "");
    setAreasForImprovement(typeof responses.areasForImprovement === "string" ? responses.areasForImprovement : "");
    setOverallFeedback(exitInterview?.overallFeedback ?? "");
    setRehireEligible(exitInterview?.rehireEligible === true ? "YES" : exitInterview?.rehireEligible === false ? "NO" : "");
    setInterviewError("");
  }, [instanceId, instance?.lastWorkingDate, exitInterview?.updatedAt, exitInterview?.interviewDate, exitInterview?.overallFeedback, exitInterview?.rehireEligible, exitInterview?.responses]);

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

  const saveExitInterview = async () => {
    if (!instanceId) return;
    const priorResponses =
      exitInterview?.responses && typeof exitInterview.responses === "object" && !Array.isArray(exitInterview.responses)
        ? (exitInterview.responses as Record<string, unknown>)
        : {};
    const responses: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(priorResponses)) {
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        responses[key] = value;
      }
    }
    const trimmed: Record<string, string> = {
      reasonForLeaving: reasonForLeaving.trim(),
      whatWentWell: whatWentWell.trim(),
      areasForImprovement: areasForImprovement.trim(),
    };
    for (const [key, value] of Object.entries(trimmed)) {
      if (value) responses[key] = value;
      else delete responses[key];
    }
    const parsed = recordExitInterviewSchema.safeParse({
      interviewDate,
      responses,
      overallFeedback: overallFeedback.trim() || null,
      rehireEligible: rehireEligible === "YES" ? true : rehireEligible === "NO" ? false : null,
    });
    if (!parsed.success) {
      setInterviewError(parsed.error.issues[0]?.message ?? "Please complete the exit interview");
      return;
    }
    setInterviewError("");
    setSavingInterview(true);
    try {
      await api.put(`/offboarding/instances/${instanceId}/exit-interview`, parsed.data);
      toast.success("Exit interview saved");
      await queryClient.invalidateQueries({ queryKey: ["offboarding-instances"] });
      await onChanged();
    } catch (error) {
      setInterviewError(errorMessage(error));
    } finally {
      setSavingInterview(false);
    }
  };

  return (
    <Dialog open={Boolean(instanceId)} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-w-3xl">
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
        ) : (
          <div className="max-h-[60vh] space-y-5 overflow-y-auto pr-1">
            {instance?.tasks?.length ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Clearance tasks</p>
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

            <FinalSettlementSection
              instanceId={instanceId}
              cancelled={instance?.status === "CANCELLED"}
              onChanged={onChanged}
            />

            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Exit interview</p>
                {exitInterview ? <Badge variant="success">Recorded</Badge> : <Badge variant="outline">Not recorded</Badge>}
              </div>
              {exitInterview ? (
                <div className="rounded-md border bg-muted/30 p-3 text-sm">
                  <p>
                    Interviewed {formatDate(exitInterview.interviewDate)}
                    {exitInterview.conductedBy
                      ? ` by ${fullName(exitInterview.conductedBy)}`
                      : ""}
                    {" · "}
                    Rehire eligible:{" "}
                    {exitInterview.rehireEligible === true
                      ? "Yes"
                      : exitInterview.rehireEligible === false
                        ? "No"
                        : "Not assessed"}
                  </p>
                  {typeof exitInterview.responses?.reasonForLeaving === "string" && exitInterview.responses.reasonForLeaving ? (
                    <p className="mt-2 whitespace-pre-wrap">
                      <span className="font-medium">Reason for leaving:</span> {exitInterview.responses.reasonForLeaving}
                    </p>
                  ) : null}
                  {typeof exitInterview.responses?.whatWentWell === "string" && exitInterview.responses.whatWentWell ? (
                    <p className="mt-2 whitespace-pre-wrap">
                      <span className="font-medium">What went well:</span> {exitInterview.responses.whatWentWell}
                    </p>
                  ) : null}
                  {typeof exitInterview.responses?.areasForImprovement === "string" && exitInterview.responses.areasForImprovement ? (
                    <p className="mt-2 whitespace-pre-wrap">
                      <span className="font-medium">Areas for improvement:</span> {exitInterview.responses.areasForImprovement}
                    </p>
                  ) : null}
                  {exitInterview.overallFeedback ? (
                    <p className="mt-2 whitespace-pre-wrap">
                      <span className="font-medium">Overall feedback:</span> {exitInterview.overallFeedback}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {canManage ? "Record the exit interview to complete offboarding records." : "Not recorded yet."}
                </p>
              )}
              {canManage ? (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="exit-interview-date" className="mb-1 block text-sm font-medium">Interview date</label>
                      <Input id="exit-interview-date" type="date" value={interviewDate} onChange={(event) => setInterviewDate(event.target.value)} />
                    </div>
                    <div>
                      <label htmlFor="exit-interview-rehire" className="mb-1 block text-sm font-medium">Rehire eligible</label>
                      <Select id="exit-interview-rehire" value={rehireEligible} onChange={(event) => setRehireEligible(event.target.value)}>
                        <option value="">Not assessed</option>
                        <option value="YES">Yes</option>
                        <option value="NO">No</option>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="exit-interview-reason" className="mb-1 block text-sm font-medium">Reason for leaving</label>
                    <Textarea id="exit-interview-reason" rows={2} value={reasonForLeaving} onChange={(event) => setReasonForLeaving(event.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="exit-interview-well" className="mb-1 block text-sm font-medium">What went well</label>
                    <Textarea id="exit-interview-well" rows={2} value={whatWentWell} onChange={(event) => setWhatWentWell(event.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="exit-interview-improvement" className="mb-1 block text-sm font-medium">Areas for improvement</label>
                    <Textarea id="exit-interview-improvement" rows={2} value={areasForImprovement} onChange={(event) => setAreasForImprovement(event.target.value)} />
                  </div>
                  <div>
                    <label htmlFor="exit-interview-feedback" className="mb-1 block text-sm font-medium">Overall feedback</label>
                    <Textarea id="exit-interview-feedback" rows={3} value={overallFeedback} onChange={(event) => setOverallFeedback(event.target.value)} />
                  </div>
                  {interviewError ? <p className="text-sm text-destructive">{interviewError}</p> : null}
                  <div className="flex justify-end">
                    <Button onClick={() => void saveExitInterview()} disabled={savingInterview}>
                      <Check className="h-4 w-4" />
                      {savingInterview ? "Saving…" : exitInterview ? "Update exit interview" : "Record exit interview"}
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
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

function FinalSettlementSection({
  instanceId,
  cancelled,
  onChanged,
}: {
  instanceId: string | null;
  cancelled: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const { can } = useSession();
  const canRead = can("payroll:read_all");
  const canManage = can("payroll:manage");
  const queryClient = useQueryClient();
  const [payrollRunId, setPayrollRunId] = React.useState("");
  const [componentId, setComponentId] = React.useState("");
  const [kind, setKind] = React.useState("ADDITION");
  const [amount, setAmount] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [reason, setReason] = React.useState("");
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);
  const settlement = useQuery({
    queryKey: ["offboarding-final-settlement", instanceId],
    queryFn: async () => (await api.get<Record<string, any>>(`/offboarding/instances/${instanceId}/final-settlement`)).data,
    enabled: Boolean(instanceId) && canRead,
  });
  const components = useQuery({
    queryKey: ["payroll-components", "options"],
    queryFn: async () => (await api.list<Record<string, any>>("/payroll/components", { pageSize: 100 })).data,
    enabled: Boolean(instanceId) && canRead,
  });
  const data = settlement.data;
  const eligibleRuns: Record<string, any>[] = Array.isArray(data?.eligibleRuns) ? data.eligibleRuns : [];
  const adjustments: Record<string, any>[] = Array.isArray(data?.adjustments) ? data.adjustments : [];
  const componentOptions: Record<string, any>[] = Array.isArray(components.data) ? components.data : [];
  const currency = typeof data?.currency === "string" ? data.currency : "USD";
  const estimate = data?.finalSettlement && typeof data.finalSettlement === "object" ? data.finalSettlement : null;
  const firstEligibleRunId = eligibleRuns[0]?.id ? String(eligibleRuns[0].id) : "";

  React.useEffect(() => {
    if (!instanceId) return;
    setPayrollRunId("");
    setComponentId("");
    setKind("ADDITION");
    setAmount("");
    setDescription("");
    setReason("");
    setError("");
  }, [instanceId]);

  React.useEffect(() => {
    if (!payrollRunId && firstEligibleRunId) setPayrollRunId(firstEligibleRunId);
  }, [firstEligibleRunId, payrollRunId]);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["offboarding-final-settlement", instanceId] });
    await queryClient.invalidateQueries({ queryKey: ["payroll-runs"] });
    await queryClient.invalidateQueries({ queryKey: ["payroll-run"] });
    await queryClient.invalidateQueries({ queryKey: ["payroll-payslips"] });
    await onChanged();
  };

  const addAdjustment = async () => {
    if (!instanceId) return;
    const parsed = finalSettlementAdjustmentSchema.safeParse({
      payrollRunId,
      componentId: componentId || null,
      description: description.trim(),
      amount,
      kind,
      reason: reason.trim(),
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please complete the final settlement adjustment");
      return;
    }
    setError("");
    setSaving(true);
    try {
      await api.post(`/offboarding/instances/${instanceId}/final-settlement`, parsed.data);
      toast.success("Final settlement adjustment added");
      setComponentId("");
      setAmount("");
      setDescription("");
      setReason("");
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const deleteAdjustment = async (adjustmentId: string) => {
    if (!instanceId) return;
    setDeletingId(adjustmentId);
    try {
      await api.delete(`/offboarding/instances/${instanceId}/final-settlement/adjustments/${adjustmentId}`);
      toast.success("Final settlement adjustment removed");
      await refresh();
    } catch (caught) {
      toast.error(errorMessage(caught));
    } finally {
      setDeletingId(null);
    }
  };

  if (!canRead) return null;

  return (
    <div className="space-y-3 border-t pt-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">Final settlement</p>
        <Badge variant={adjustments.length > 0 ? "success" : "outline"}>
          {adjustments.length} adjustment{adjustments.length === 1 ? "" : "s"}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground">
        Final-settlement payroll adjustments are linked to this offboarding and included when the selected payroll run is calculated.
      </p>
      {settlement.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading final settlement…</p>
      ) : settlement.isError ? (
        <ErrorState message={errorMessage(settlement.error)} onRetry={() => settlement.refetch()} />
      ) : (
        <>
          {estimate ? (
            <div className="space-y-2 rounded-md border bg-muted/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium">Statutory estimate</p>
                <Badge variant="outline">Not posted automatically</Badge>
              </div>
              <div className="grid gap-2 text-sm sm:grid-cols-2">
                <p>
                  <span className="text-muted-foreground">Base salary:</span>{" "}
                  {estimate.baseSalary == null ? "Not assigned" : formatCurrency(estimate.baseSalary, currency)}
                </p>
                <p>
                  <span className="text-muted-foreground">Completed service:</span> {estimate.completedMonths} months (
                  {estimate.completedYears} years)
                </p>
                <p>
                  <span className="text-muted-foreground">Leave encashment</span>
                  {estimate.leaveEncashment?.enabled === false ? " (disabled)" : ""}:{" "}
                  {formatCurrency(estimate.leaveEncashment?.amount ?? "0", currency)}
                  <span className="block text-xs text-muted-foreground">
                    {estimate.eligibleLeaveDays} eligible leave days at {formatCurrency(estimate.dailyRate ?? "0", currency)}/day
                  </span>
                </p>
                <p>
                  <span className="text-muted-foreground">Gratuity</span>
                  {estimate.gratuity?.enabled === false
                    ? " (disabled)"
                    : estimate.gratuity?.eligible === false
                      ? " (not eligible yet)"
                      : ""}
                  : {formatCurrency(estimate.gratuity?.amount ?? "0", currency)}
                </p>
              </div>
              <div className="flex items-center justify-between border-t pt-2 text-sm font-medium">
                <span>Estimated total</span>
                <span>{formatCurrency(estimate.total ?? "0", currency)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                Estimate based on current-year leave balances and payroll rules. Add payroll adjustments below to include amounts in a run.
              </p>
            </div>
          ) : null}
          {adjustments.length > 0 ? (
            <div className="space-y-2">
              {adjustments.map((adjustment) => {
                const period = adjustment.run?.period;
                const runLabel = adjustment.run
                  ? `${adjustment.run.name}${period ? ` · ${period.year}-${String(period.month).padStart(2, "0")}` : ""}`
                  : "Payroll run unavailable";
                return (
                  <div key={adjustment.id} className="flex items-start justify-between gap-3 rounded-md border p-3">
                    <div className="min-w-0 space-y-1 text-sm">
                      <p className="font-medium">{adjustment.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {runLabel} · {String(adjustment.kind).replace(/_/g, " ")}
                        {adjustment.component ? ` · ${adjustment.component.name} (${adjustment.component.code})` : ""}
                      </p>
                      <p className="text-xs text-muted-foreground">Reason: {adjustment.reason}</p>
                      {!adjustment.editable ? <Badge variant="outline">Run locked</Badge> : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <p className="font-medium">{formatCurrency(adjustment.amount, currency)}</p>
                      {canManage && adjustment.editable ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Delete final settlement adjustment"
                          disabled={deletingId === adjustment.id}
                          onClick={() => void deleteAdjustment(adjustment.id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No final settlement adjustments yet.</p>
          )}
          {cancelled ? (
            <p className="text-sm text-muted-foreground">Cancelled offboarding records are read-only for final settlement.</p>
          ) : canManage ? (
            eligibleRuns.length > 0 ? (
              <div className="space-y-3 rounded-md border bg-muted/20 p-3">
                <p className="text-sm font-medium">Add final settlement adjustment</p>
                <p className="text-xs text-muted-foreground">
                  Adding or removing an adjustment clears calculated totals for the selected run and returns it to Draft.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="final-settlement-run" className="mb-1 block text-sm font-medium">Payroll run</label>
                    <Select id="final-settlement-run" value={payrollRunId} onChange={(event) => setPayrollRunId(event.target.value)}>
                      {eligibleRuns.map((run) => (
                        <option key={run.id} value={run.id}>
                          {run.name}
                          {run.period ? ` · ${run.period.year}-${String(run.period.month).padStart(2, "0")}` : ""}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="final-settlement-component" className="mb-1 block text-sm font-medium">Salary component (optional)</label>
                    <Select id="final-settlement-component" value={componentId} onChange={(event) => setComponentId(event.target.value)}>
                      <option value="">No component</option>
                      {componentOptions.map((component) => (
                        <option key={component.id} value={component.id}>
                          {component.name} ({component.code})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="final-settlement-kind" className="mb-1 block text-sm font-medium">Kind</label>
                    <Select id="final-settlement-kind" value={kind} onChange={(event) => setKind(event.target.value)}>
                      <option value="ADDITION">Addition</option>
                      <option value="DEDUCTION">Deduction</option>
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="final-settlement-amount" className="mb-1 block text-sm font-medium">Amount</label>
                    <Input
                      id="final-settlement-amount"
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={amount}
                      onChange={(event) => setAmount(event.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="final-settlement-description" className="mb-1 block text-sm font-medium">Description</label>
                  <Input
                    id="final-settlement-description"
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    placeholder="e.g. Final leave payout"
                  />
                </div>
                <div>
                  <label htmlFor="final-settlement-reason" className="mb-1 block text-sm font-medium">Reason</label>
                  <Textarea
                    id="final-settlement-reason"
                    rows={2}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Why this final settlement adjustment is needed"
                  />
                </div>
                {error ? <p className="text-sm text-destructive">{error}</p> : null}
                <div className="flex justify-end">
                  <Button onClick={() => void addAdjustment()} disabled={saving}>
                    <Plus className="h-4 w-4" />
                    {saving ? "Adding…" : "Add adjustment"}
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                No eligible editable payroll run is available. Create an open payroll period and draft run covering this employee&apos;s final working period in Payroll.
              </p>
            )
          ) : (
            <p className="text-sm text-muted-foreground">You have read-only access to final settlement adjustments.</p>
          )}
        </>
      )}
    </div>
  );
}
