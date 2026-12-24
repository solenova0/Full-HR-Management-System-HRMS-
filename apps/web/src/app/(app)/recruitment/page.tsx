"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
  createApplicationSchema,
  createCandidateSchema,
  createInterviewSchema,
  createOfferSchema,
  createRequisitionSchema,
  hireOfferSchema,
  interviewFeedbackSchema,
  offerDecisionSchema,
  updateApplicationStageSchema,
  updateCandidateSchema,
  updateRequisitionSchema,
} from "@hrms/contracts";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { usePagination } from "@/lib/hooks";
import {
  useDepartmentsOptions,
  useEmployeeOptions,
  useLocationsOptions,
  usePositionsOptions,
  useSchedulesOptions,
} from "@/lib/reference";
import { formatCurrency, formatDate, formatDateTime, fullName } from "@/lib/utils";
import { CrudSection } from "@/components/crud-section";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY"].map((value) => ({
  value,
  label: value.replace(/_/g, " "),
}));

export default function RecruitmentPage() {
  const { can } = useSession();

  if (!can("recruitment:read")) {
    return (
      <>
        <PageHeader title="Recruitment" />
        <ErrorState message="You do not have permission to view recruitment." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Recruitment" description="Requisitions, candidates, interviews and offers" />
      <Tabs defaultValue="requisitions">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="requisitions">Requisitions</TabsTrigger>
          <TabsTrigger value="candidates">Candidates</TabsTrigger>
          <TabsTrigger value="applications">Applications</TabsTrigger>
          <TabsTrigger value="interviews">Interviews</TabsTrigger>
          <TabsTrigger value="offers">Offers</TabsTrigger>
        </TabsList>
        <TabsContent value="requisitions">
          <RequisitionsTab />
        </TabsContent>
        <TabsContent value="candidates">
          <CandidatesTab />
        </TabsContent>
        <TabsContent value="applications">
          <ApplicationsTab />
        </TabsContent>
        <TabsContent value="interviews">
          <InterviewsTab />
        </TabsContent>
        <TabsContent value="offers">
          <OffersTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

function RequisitionsTab() {
  const departments = useDepartmentsOptions();
  const positions = usePositionsOptions();
  const locations = useLocationsOptions();
  const managers = useEmployeeOptions();

  const fields: FieldDef[] = React.useMemo(
    () => [
      { name: "title", label: "Job title", required: true },
      { name: "departmentId", label: "Department", type: "select", options: departments },
      { name: "positionId", label: "Position", type: "select", options: positions },
      { name: "locationId", label: "Location", type: "select", options: locations },
      { name: "hiringManagerEmployeeId", label: "Hiring manager", type: "select", options: managers },
      { name: "employmentType", label: "Employment type", type: "select", required: true, options: EMPLOYMENT_TYPES },
      { name: "openings", label: "Openings", type: "number", min: 1, required: true },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: true,
        options: ["DRAFT", "OPEN", "ON_HOLD", "CLOSED", "CANCELLED"].map((value) => ({
          value,
          label: value.replace(/_/g, " "),
        })),
      },
      { name: "currency", label: "Currency", required: true, placeholder: "USD" },
      { name: "salaryMin", label: "Salary min", placeholder: "0.00" },
      { name: "salaryMax", label: "Salary max", placeholder: "0.00" },
      { name: "closesAt", label: "Closes on", type: "date" },
      { name: "description", label: "Description", type: "textarea", required: true },
      { name: "requirements", label: "Requirements", type: "textarea" },
    ],
    [departments, positions, locations, managers],
  );

  return (
    <CrudSection<Record<string, any>>
      title="Job requisitions"
      description="Open roles approved for hiring"
      endpoint="/recruitment/requisitions"
      queryKey="recruitment-requisitions"
      fields={fields}
      createSchema={createRequisitionSchema}
      updateSchema={updateRequisitionSchema}
      createPermission="recruitment:manage"
      updatePermission="recruitment:manage"
      deletePermission="recruitment:manage"
      addLabel="Add requisition"
      createTitle="Create job requisition"
      editTitle="Edit job requisition"
      searchPlaceholder="Search requisitions"
      defaultValues={{
        employmentType: "FULL_TIME",
        openings: "1",
        currency: "USD",
        status: "OPEN",
      }}
      formWide
      columns={[
        {
          key: "title",
          label: "Role",
          render: (row) => (
            <div>
              <p className="font-medium">{row.title}</p>
              <p className="text-xs text-muted-foreground">
                {row.department?.name ?? "No department"} · {row.location?.name ?? "No location"}
              </p>
            </div>
          ),
        },
        {
          key: "hiringManager",
          label: "Hiring manager",
          render: (row) => (row.hiringManager ? fullName(row.hiringManager) : "—"),
        },
        {
          key: "openings",
          label: "Openings",
          render: (row) => `${row.hiredCount ?? 0} / ${row.openings} hired`,
        },
        { key: "employmentType", label: "Type", render: (row) => String(row.employmentType).replace(/_/g, " ") },
        {
          key: "salary",
          label: "Salary range",
          render: (row) =>
            row.salaryMin || row.salaryMax
              ? `${formatCurrency(row.salaryMin ?? 0, row.currency)} – ${formatCurrency(row.salaryMax ?? 0, row.currency)}`
              : "—",
        },
        { key: "applications", label: "Applicants", render: (row) => row.applicationCount ?? 0 },
        { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
      ]}
    />
  );
}

function CandidatesTab() {
  const fields: FieldDef[] = React.useMemo(
    () => [
      { name: "firstName", label: "First name", required: true },
      { name: "lastName", label: "Last name", required: true },
      { name: "email", label: "Email", type: "email", required: true },
      { name: "phone", label: "Phone" },
      { name: "source", label: "Source", placeholder: "Referral, LinkedIn…" },
      { name: "resumeUrl", label: "Resume URL", full: true },
    ],
    [],
  );

  return (
    <CrudSection<Record<string, any>>
      title="Candidates"
      description="People who have applied or been sourced"
      endpoint="/recruitment/candidates"
      queryKey="recruitment-candidates"
      fields={fields}
      createSchema={createCandidateSchema}
      updateSchema={updateCandidateSchema}
      createPermission="recruitment:manage"
      updatePermission="recruitment:manage"
      deletePermission="recruitment:manage"
      addLabel="Add candidate"
      createTitle="Add candidate"
      editTitle="Edit candidate"
      searchPlaceholder="Search candidates"
      columns={[
        {
          key: "name",
          label: "Candidate",
          render: (row) => (
            <div>
              <p className="font-medium">{fullName(row)}</p>
              <p className="text-xs text-muted-foreground">{row.email}</p>
            </div>
          ),
        },
        { key: "phone", label: "Phone", render: (row) => row.phone || "—" },
        { key: "source", label: "Source", render: (row) => row.source || "—" },
        {
          key: "applications",
          label: "Applications",
          render: (row) => `${row.activeApplicationCount ?? 0} active / ${row.applicationCount ?? 0} total`,
        },
      ]}
    />
  );
}

function useApplicationOptions() {
  return useQuery({
    queryKey: ["recruitment-applications", "options"],
    queryFn: async () => (await api.list<Record<string, any>>("/recruitment/applications", { pageSize: 100 })).data,
  });
}

function ApplicationsTab() {
  const { can } = useSession();
  const canManage = can("recruitment:manage");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [stage, setStage] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [stageRow, setStageRow] = React.useState<Record<string, any> | null>(null);

  const candidatesQuery = useQuery({
    queryKey: ["recruitment-candidates", "options"],
    queryFn: async () => (await api.list<Record<string, any>>("/recruitment/candidates", { pageSize: 100 })).data,
    enabled: canManage && createOpen,
  });
  const requisitionsQuery = useQuery({
    queryKey: ["recruitment-requisitions", "options", "OPEN"],
    queryFn: async () =>
      (await api.list<Record<string, any>>("/recruitment/requisitions", { pageSize: 100, status: "OPEN" })).data,
    enabled: canManage && createOpen,
  });

  const params = { page, pageSize: 20, stage: stage || undefined };
  const query = useQuery({
    queryKey: ["recruitment-applications", params],
    queryFn: () => api.list<Record<string, any>>("/recruitment/applications", params),
  });

  const createFields: FieldDef[] = React.useMemo(
    () => [
      {
        name: "candidateId",
        label: "Candidate",
        type: "select",
        required: true,
        options: (candidatesQuery.data ?? []).map((row) => ({ value: row.id, label: `${fullName(row)} · ${row.email}` })),
      },
      {
        name: "requisitionId",
        label: "Requisition",
        type: "select",
        required: true,
        options: (requisitionsQuery.data ?? []).map((row) => ({ value: row.id, label: row.title })),
      },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
    [candidatesQuery.data, requisitionsQuery.data],
  );

  const stageFields: FieldDef[] = React.useMemo(
    () => [
      {
        name: "stage",
        label: "Stage",
        type: "select",
        required: true,
        options: ["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "HIRED", "REJECTED", "WITHDRAWN"].map((value) => ({
          value,
          label: value,
        })),
      },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
    [],
  );

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["recruitment-applications"] });
    await queryClient.invalidateQueries({ queryKey: ["recruitment-requisitions"] });
    await queryClient.invalidateQueries({ queryKey: ["recruitment-candidates"] });
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "candidate",
      label: "Candidate",
      render: (row) => (
        <div>
          <p className="font-medium">{row.candidate ? fullName(row.candidate) : "—"}</p>
          <p className="text-xs text-muted-foreground">{row.candidate?.email ?? ""}</p>
        </div>
      ),
    },
    { key: "requisition", label: "Requisition", render: (row) => row.requisition?.title ?? "—" },
    { key: "stage", label: "Stage", render: (row) => <StatusBadge status={row.stage} /> },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "appliedAt", label: "Applied", render: (row) => formatDate(row.appliedAt) },
    { key: "notes", label: "Notes", render: (row) => row.notes || "—" },
  ];
  if (canManage) {
    columns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) =>
        ["HIRED", "REJECTED", "WITHDRAWN"].includes(row.stage) ? null : (
          <Button variant="ghost" size="sm" onClick={() => setStageRow(row)}>
            Update stage
          </Button>
        ),
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Applications</CardTitle>
          <CardDescription>Candidate pipeline by requisition</CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={stage}
            onChange={(event) => {
              setStage(event.target.value);
              setPage(1);
            }}
            className="w-40"
          >
            <option value="">All stages</option>
            {["APPLIED", "SCREENING", "INTERVIEW", "OFFER", "HIRED", "REJECTED", "WITHDRAWN"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Add application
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
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No applications yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Add application"
        fields={createFields}
        schema={createApplicationSchema}
        submitLabel="Add application"
        onSubmit={async (values) => {
          await api.post("/recruitment/applications", values);
          toast.success("Application added");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(stageRow)}
        onOpenChange={(open) => {
          if (!open) setStageRow(null);
        }}
        title="Update application stage"
        description={
          stageRow?.candidate
            ? `${fullName(stageRow.candidate)} · ${stageRow.requisition?.title ?? "Requisition"}`
            : undefined
        }
        fields={stageFields}
        initialValues={{ stage: stageRow?.stage }}
        schema={updateApplicationStageSchema}
        submitLabel="Update stage"
        onSubmit={async (values) => {
          if (!stageRow) return;
          await api.patch(`/recruitment/applications/${stageRow.id}/stage`, values);
          toast.success("Application stage updated");
          await invalidate();
        }}
      />
    </Card>
  );
}

function InterviewsTab() {
  const { can } = useSession();
  const canManage = can("recruitment:manage");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [feedbackRow, setFeedbackRow] = React.useState<Record<string, any> | null>(null);
  const employees = useEmployeeOptions();
  const applications = useApplicationOptions();

  const applicationOptions = React.useMemo(
    () =>
      (applications.data ?? []).map((row) => ({
        value: row.id,
        label: `${row.candidate ? fullName(row.candidate) : "Candidate"} → ${row.requisition?.title ?? "Requisition"}`,
      })),
    [applications.data],
  );

  const createFields: FieldDef[] = React.useMemo(
    () => [
      { name: "applicationId", label: "Application", type: "select", required: true, options: applicationOptions },
      { name: "interviewerEmployeeId", label: "Interviewer", type: "select", required: true, options: employees },
      { name: "scheduledAt", label: "Scheduled at", type: "datetime-local", required: true },
      { name: "durationMinutes", label: "Duration (minutes)", type: "number", required: true, min: 15, max: 480 },
      {
        name: "mode",
        label: "Mode",
        type: "select",
        required: true,
        options: [
          { value: "VIDEO", label: "Video" },
          { value: "ONSITE", label: "Onsite" },
          { value: "PHONE", label: "Phone" },
        ],
      },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
    [applicationOptions, employees],
  );

  const feedbackFields: FieldDef[] = React.useMemo(
    () => [
      { name: "score", label: "Score (1–5)", type: "number", required: true, min: 1, max: 5 },
      {
        name: "recommendation",
        label: "Recommendation",
        type: "select",
        required: true,
        options: [
          { value: "STRONG_HIRE", label: "Strong hire" },
          { value: "HIRE", label: "Hire" },
          { value: "NEUTRAL", label: "Neutral" },
          { value: "NO_HIRE", label: "No hire" },
        ],
      },
      { name: "feedback", label: "Feedback", type: "textarea", required: true },
    ],
    [],
  );

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["recruitment-interviews", params],
    queryFn: () => api.list<Record<string, any>>("/recruitment/interviews", params),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["recruitment-interviews"] });
    await queryClient.invalidateQueries({ queryKey: ["recruitment-applications"] });
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "candidate",
      label: "Candidate",
      render: (row) => (
        <div>
          <p className="font-medium">{row.application?.candidate ? fullName(row.application.candidate) : "—"}</p>
          <p className="text-xs text-muted-foreground">{row.application?.requisition?.title ?? ""}</p>
        </div>
      ),
    },
    { key: "interviewer", label: "Interviewer", render: (row) => (row.interviewer ? fullName(row.interviewer) : "—") },
    { key: "scheduledAt", label: "Scheduled", render: (row) => formatDateTime(row.scheduledAt) },
    { key: "durationMinutes", label: "Duration", render: (row) => `${row.durationMinutes} min` },
    { key: "mode", label: "Mode" },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    {
      key: "result",
      label: "Result",
      render: (row) =>
        row.score != null ? (
          <div>
            <p>{row.score} / 5</p>
            <p className="text-xs text-muted-foreground">{String(row.recommendation ?? "").replace(/_/g, " ")}</p>
          </div>
        ) : (
          "—"
        ),
    },
  ];
  if (canManage) {
    columns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) =>
        row.score == null ? (
          <Button variant="ghost" size="sm" onClick={() => setFeedbackRow(row)}>
            Feedback
          </Button>
        ) : null,
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Interviews</CardTitle>
          <CardDescription>Scheduled interviews and scorecards</CardDescription>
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
            {["SCHEDULED", "COMPLETED", "CANCELLED", "NO_SHOW"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Schedule interview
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
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No interviews scheduled" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Schedule interview"
        fields={createFields}
        schema={createInterviewSchema}
        initialValues={{ durationMinutes: "60", mode: "VIDEO" }}
        wide
        submitLabel="Schedule"
        onSubmit={async (values) => {
          await api.post("/recruitment/interviews", values);
          toast.success("Interview scheduled");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(feedbackRow)}
        onOpenChange={(open) => {
          if (!open) setFeedbackRow(null);
        }}
        title="Interview feedback"
        fields={feedbackFields}
        schema={interviewFeedbackSchema}
        submitLabel="Submit feedback"
        onSubmit={async (values) => {
          if (!feedbackRow) return;
          await api.post(`/recruitment/interviews/${feedbackRow.id}/feedback`, values);
          toast.success("Feedback recorded");
          await invalidate();
        }}
      />
    </Card>
  );
}

function OffersTab() {
  const { can } = useSession();
  const canManage = can("recruitment:manage");
  const canHire = can("recruitment:hire");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [status, setStatus] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [decisionRow, setDecisionRow] = React.useState<Record<string, any> | null>(null);
  const [hireRow, setHireRow] = React.useState<Record<string, any> | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const positions = usePositionsOptions();
  const departments = useDepartmentsOptions();
  const schedules = useSchedulesOptions();
  const applications = useApplicationOptions();

  const applicationOptions = React.useMemo(
    () =>
      (applications.data ?? []).map((row) => ({
        value: row.id,
        label: `${row.candidate ? fullName(row.candidate) : "Candidate"} → ${row.requisition?.title ?? "Requisition"}`,
      })),
    [applications.data],
  );

  const createFields: FieldDef[] = React.useMemo(
    () => [
      { name: "applicationId", label: "Application", type: "select", required: true, options: applicationOptions },
      { name: "positionId", label: "Position", type: "select", options: positions },
      { name: "departmentId", label: "Department", type: "select", options: departments },
      { name: "baseSalary", label: "Base salary", required: true, placeholder: "0.00" },
      { name: "currency", label: "Currency", required: true, placeholder: "USD" },
      { name: "startDate", label: "Start date", type: "date", required: true },
      { name: "expiresAt", label: "Expires on", type: "date", required: true },
      { name: "notes", label: "Notes", type: "textarea" },
    ],
    [applicationOptions, positions, departments],
  );

  const decisionFields: FieldDef[] = React.useMemo(
    () => [
      {
        name: "decision",
        label: "Decision",
        type: "select",
        required: true,
        options: [
          { value: "ACCEPTED", label: "Accepted" },
          { value: "DECLINED", label: "Declined" },
          { value: "WITHDRAWN", label: "Withdrawn" },
        ],
      },
      { name: "note", label: "Note", type: "textarea" },
    ],
    [],
  );

  const hireFields: FieldDef[] = React.useMemo(
    () => [
      { name: "employeeNumber", label: "Employee number", help: "Leave blank to auto-generate." },
      { name: "workScheduleId", label: "Work schedule", type: "select", options: schedules },
    ],
    [schedules],
  );

  const params = { page, pageSize: 20, status: status || undefined };
  const query = useQuery({
    queryKey: ["recruitment-offers", params],
    queryFn: () => api.list<Record<string, any>>("/recruitment/offers", params),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["recruitment-offers"] });
    await queryClient.invalidateQueries({ queryKey: ["recruitment-applications"] });
  };

  const sendOffer = async (row: Record<string, any>) => {
    setBusyId(row.id);
    try {
      await api.post(`/recruitment/offers/${row.id}/send`);
      toast.success("Offer sent");
      await invalidate();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "candidate",
      label: "Candidate",
      render: (row) => (
        <div>
          <p className="font-medium">{row.application?.candidate ? fullName(row.application.candidate) : "—"}</p>
          <p className="text-xs text-muted-foreground">{row.application?.requisition?.title ?? ""}</p>
        </div>
      ),
    },
    {
      key: "role",
      label: "Role",
      render: (row) => (
        <div>
          <p>{row.position?.title ?? "—"}</p>
          <p className="text-xs text-muted-foreground">{row.department?.name ?? ""}</p>
        </div>
      ),
    },
    { key: "baseSalary", label: "Salary", render: (row) => formatCurrency(row.baseSalary, row.currency) },
    { key: "startDate", label: "Start date", render: (row) => formatDate(row.startDate) },
    { key: "expiresAt", label: "Expires", render: (row) => formatDate(row.expiresAt) },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
  ];
  if (canManage || canHire) {
    columns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-1">
          {canManage && row.status === "DRAFT" ? (
            <Button variant="ghost" size="sm" disabled={busyId === row.id} onClick={() => void sendOffer(row)}>
              Send
            </Button>
          ) : null}
          {canManage && row.status === "SENT" ? (
            <Button variant="ghost" size="sm" onClick={() => setDecisionRow(row)}>
              Record decision
            </Button>
          ) : null}
          {canHire && row.status === "ACCEPTED" ? (
            <Button variant="ghost" size="sm" onClick={() => setHireRow(row)}>
              Hire
            </Button>
          ) : null}
        </div>
      ),
    });
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Offers</CardTitle>
          <CardDescription>Offer lifecycle from draft to hire</CardDescription>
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
            {["DRAFT", "SENT", "ACCEPTED", "DECLINED", "WITHDRAWN", "EXPIRED"].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </Select>
          {canManage ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create offer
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
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No offers yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Create offer"
        fields={createFields}
        schema={createOfferSchema}
        initialValues={{ currency: "USD" }}
        wide
        submitLabel="Create offer"
        onSubmit={async (values) => {
          await api.post("/recruitment/offers", values);
          toast.success("Offer created");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(decisionRow)}
        onOpenChange={(open) => {
          if (!open) setDecisionRow(null);
        }}
        title="Record offer decision"
        fields={decisionFields}
        schema={offerDecisionSchema}
        initialValues={{ decision: "ACCEPTED" }}
        submitLabel="Record decision"
        onSubmit={async (values) => {
          if (!decisionRow) return;
          await api.post(`/recruitment/offers/${decisionRow.id}/decision`, values);
          toast.success("Offer decision recorded");
          await invalidate();
        }}
      />

      <FormDialog
        open={Boolean(hireRow)}
        onOpenChange={(open) => {
          if (!open) setHireRow(null);
        }}
        title="Hire candidate"
        description="Creates an employee record from the accepted offer."
        fields={hireFields}
        schema={hireOfferSchema}
        submitLabel="Hire"
        onSubmit={async (values) => {
          if (!hireRow) return;
          await api.post(`/recruitment/offers/${hireRow.id}/hire`, values);
          toast.success("Candidate hired — employee record created");
          await invalidate();
        }}
      />
    </Card>
  );
}
