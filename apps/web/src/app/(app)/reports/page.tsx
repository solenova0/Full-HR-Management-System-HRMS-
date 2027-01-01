"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Play } from "lucide-react";
import { toast } from "sonner";
import { reportQuerySchema } from "@hrms/contracts";
import { api, downloadFile, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { usePagination } from "@/lib/hooks";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const REPORT_TYPES = [
  "HEADCOUNT",
  "TURNOVER",
  "ATTENDANCE",
  "LEAVE",
  "PAYROLL",
  "RECRUITMENT",
  "TRAINING",
  "PERFORMANCE",
  "OFFBOARDING",
];

interface ReportResult {
  type: string;
  format: string;
  from: string;
  to: string;
  generatedAt: string;
  scope: { dataScope: string; visibleEmployeeCount: number | null };
  summary: Record<string, unknown>;
  rows: Record<string, unknown>[];
}

function displayValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default function ReportsPage() {
  const { can } = useSession();

  if (!can("report:read")) {
    return (
      <>
        <PageHeader title="Reports" />
        <ErrorState message="You do not have permission to view reports." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Reports" description="Operational insights, exports and workforce analytics" />
      <Tabs defaultValue="dashboard">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="run">Run report</TabsTrigger>
          <TabsTrigger value="exports">Exports</TabsTrigger>
        </TabsList>
        <TabsContent value="dashboard">
          <DashboardTab />
        </TabsContent>
        <TabsContent value="run">
          <RunReportTab />
        </TabsContent>
        <TabsContent value="exports">
          <ExportsTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

function DashboardTab() {
  const query = useQuery({
    queryKey: ["reports", "dashboard"],
    queryFn: () =>
      api.one<{
        asOf: string;
        scope: { dataScope: string; visibleEmployeeCount: number | null };
        headcount: number;
        pendingLeaveRequests: number;
        openRequisitions: number;
        attendanceToday: { recorded: number; present: number; absent: number };
      }>("/reports/dashboard"),
  });

  if (query.isError) {
    return <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />;
  }

  const data = query.data;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active headcount</CardDescription>
            <CardTitle className="text-3xl">{data?.headcount ?? "…"}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Pending leave requests</CardDescription>
            <CardTitle className="text-3xl">{data?.pendingLeaveRequests ?? "…"}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Open requisitions</CardDescription>
            <CardTitle className="text-3xl">{data?.openRequisitions ?? "…"}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Present today</CardDescription>
            <CardTitle className="text-3xl">
              {data ? `${data.attendanceToday.present} / ${data.attendanceToday.recorded}` : "…"}
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              {data ? `${data.attendanceToday.absent} absent` : ""}
            </p>
          </CardHeader>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Report scope</CardTitle>
          <CardDescription>
            {data
              ? `As of ${data.asOf} · Data scope ${data.scope.dataScope}${
                  data.scope.visibleEmployeeCount !== null
                    ? ` · ${data.scope.visibleEmployeeCount} visible employees`
                    : ""
                }`
              : "Loading…"}
          </CardDescription>
        </CardHeader>
      </Card>
    </div>
  );
}

function RunReportTab() {
  const { can } = useSession();
  const [type, setType] = React.useState("HEADCOUNT");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [result, setResult] = React.useState<ReportResult | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [downloadFormat, setDownloadFormat] = React.useState<"csv" | "xlsx" | "pdf">("csv");

  const run = async () => {
    const parsed = reportQuerySchema.safeParse({
      type,
      from: from || undefined,
      to: to || undefined,
      format: "json",
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid report parameters");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await api.one<ReportResult>("/reports/run", parsed.data);
      setResult(data);
    } catch (err) {
      setError(errorMessage(err));
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  const download = async (format: "csv" | "xlsx" | "pdf") => {
    try {
      await downloadFile("/reports/run", `${type.toLowerCase()}-report.${format}`, {
        type,
        from: from || undefined,
        to: to || undefined,
        format,
      });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const rowKeys = React.useMemo(() => {
    if (!result?.rows?.length) return [];
    const keys: string[] = [];
    for (const row of result.rows.slice(0, 25)) {
      for (const key of Object.keys(row)) if (!keys.includes(key)) keys.push(key);
    }
    return keys;
  }, [result]);

  const columns: Column<Record<string, unknown>>[] = rowKeys.map((key) => ({
    key,
    label: key,
    render: (row) => displayValue(row[key]),
  }));

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Run report</CardTitle>
          <CardDescription>Generate a JSON report or download it as CSV, XLSX or PDF</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium">Report type</label>
              <Select value={type} onChange={(event) => setType(event.target.value)} className="w-48">
                {REPORT_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">From</label>
              <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">To</label>
              <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
            </div>
            <Button onClick={() => void run()} disabled={loading}>
              <Play className="h-4 w-4" />
              {loading ? "Running…" : "Run report"}
            </Button>
            {can("report:export") ? (
              <>
                <div>
                  <label className="mb-1 block text-sm font-medium">Download format</label>
                  <Select
                    value={downloadFormat}
                    onChange={(event) => setDownloadFormat(event.target.value as "csv" | "xlsx" | "pdf")}
                    className="w-32"
                  >
                    <option value="csv">CSV</option>
                    <option value="xlsx">XLSX</option>
                    <option value="pdf">PDF</option>
                  </Select>
                </div>
                <Button variant="outline" onClick={() => void download(downloadFormat)}>
                  <Download className="h-4 w-4" />
                  Download {downloadFormat.toUpperCase()}
                </Button>
              </>
            ) : null}
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </CardContent>
      </Card>

      {result ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {result.type} · {result.from} to {result.to}
            </CardTitle>
            <CardDescription>
              Generated {formatDateTime(result.generatedAt)} · {result.rows.length} rows · scope{" "}
              {result.scope.dataScope}
              {result.scope.visibleEmployeeCount !== null
                ? ` (${result.scope.visibleEmployeeCount} employees)`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {result.summary && Object.keys(result.summary).length > 0 ? (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries(result.summary).map(([key, value]) => (
                  <div key={key} className="rounded-md border p-3">
                    <p className="text-xs capitalize text-muted-foreground">{key.replace(/([A-Z])/g, " $1")}</p>
                    <p className="mt-1 text-sm font-medium break-words">{displayValue(value)}</p>
                  </div>
                ))}
              </div>
            ) : null}
            {columns.length > 0 ? (
              <DataTable columns={columns} rows={result.rows} emptyMessage="No data for the selected range" />
            ) : (
              <p className="text-sm text-muted-foreground">This report returned no rows.</p>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function ExportsTab() {
  const { can } = useSession();
  const canExport = can("report:export");
  const queryClient = useQueryClient();
  const { page, setPage } = usePagination(20);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);

  const fields: FieldDef[] = React.useMemo(
    () => [
      {
        name: "type",
        label: "Report type",
        type: "select",
        required: true,
        options: REPORT_TYPES.map((value) => ({ value, label: value })),
      },
      { name: "from", label: "From", type: "date" },
      { name: "to", label: "To", type: "date" },
      {
        name: "format",
        label: "Format",
        type: "select",
        required: true,
        options: [
          { value: "json", label: "JSON" },
          { value: "csv", label: "CSV" },
          { value: "xlsx", label: "XLSX" },
          { value: "pdf", label: "PDF" },
        ],
      },
    ],
    [],
  );

  const params = { page, pageSize: 20 };
  const query = useQuery({
    queryKey: ["reports", "exports", params],
    queryFn: () => api.list<Record<string, any>>("/reports/exports", params),
  });

  const download = async (row: Record<string, any>) => {
    setDownloadingId(row.id);
    try {
      await downloadFile(`/reports/exports/${row.id}/download`, row.fileName ?? `report.${row.format}`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDownloadingId(null);
    }
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "report",
      label: "Report",
      render: (row) => (
        <div>
          <p className="font-medium">{row.reportType}</p>
          <p className="text-xs text-muted-foreground">
            {row.filters?.from ?? "—"} to {row.filters?.to ?? "—"} · {row.format?.toUpperCase()}
          </p>
        </div>
      ),
    },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "rowCount", label: "Rows", render: (row) => row.rowCount ?? "—" },
    { key: "createdAt", label: "Requested", render: (row) => formatDateTime(row.createdAt) },
    { key: "completedAt", label: "Completed", render: (row) => (row.completedAt ? formatDateTime(row.completedAt) : "—") },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right",
      render: (row) =>
        canExport && row.status === "COMPLETED" ? (
          <Button variant="ghost" size="sm" disabled={downloadingId === row.id} onClick={() => void download(row)}>
            <Download className="h-3.5 w-3.5" />
            Download
          </Button>
        ) : null,
    },
  ];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle>Report exports</CardTitle>
          <CardDescription>Generated report artifacts available for download</CardDescription>
        </div>
        {canExport ? (
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Generate export
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <>
            <DataTable columns={columns} rows={query.data?.data} loading={query.isLoading} emptyMessage="No exports generated yet" />
            <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
          </>
        )}
      </CardContent>

      <FormDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        title="Generate report export"
        fields={fields}
        schema={reportQuerySchema}
        initialValues={{ type: "HEADCOUNT", format: "csv" }}
        submitLabel="Generate export"
        onSubmit={async (values) => {
          await api.post("/reports/exports", values);
          toast.success("Export generated");
          await queryClient.invalidateQueries({ queryKey: ["reports", "exports"] });
        }}
      />
    </Card>
  );
}
