"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Eye, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { updateDocumentSchema, documentCategories, documentVisibilities } from "@hrms/contracts";
import { api, downloadFile, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useDebouncedValue } from "@/lib/hooks";
import { useEmployeeOptions } from "@/lib/reference";
import { formatDate, formatDateTime } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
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
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function DocumentsPage() {
  const { can } = useSession();
  const canManage = can("document:manage");
  const canRead = can("document:read");
  const canSeeEmployees = can("employee:read");
  const queryClient = useQueryClient();
  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState("");
  const search = useDebouncedValue(searchInput.trim());
  const [category, setCategory] = React.useState("");
  const [status, setStatus] = React.useState("");
  const [employeeId, setEmployeeId] = React.useState("");
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [editRow, setEditRow] = React.useState<Record<string, any> | null>(null);
  const [archiveRow, setArchiveRow] = React.useState<Record<string, any> | null>(null);
  const [logsRow, setLogsRow] = React.useState<Record<string, any> | null>(null);
  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);

  const employees = useEmployeeOptions(canSeeEmployees);
  const employeeName = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const option of employees) map.set(option.value, option.label);
    return map;
  }, [employees]);

  React.useEffect(() => {
    setPage(1);
  }, [search, category, status, employeeId]);

  const params = {
    page,
    pageSize: 20,
    search: search || undefined,
    category: category || undefined,
    status: status || undefined,
    employeeId: employeeId || undefined,
  };
  const query = useQuery({
    queryKey: ["documents", params],
    queryFn: () => api.list<Record<string, any>>("/documents", params),
    enabled: canRead,
  });

  const editFields: FieldDef[] = React.useMemo(
    () => [
      { name: "title", label: "Title", required: true, full: true },
      {
        name: "category",
        label: "Category",
        type: "select",
        options: documentCategories.map((value) => ({ value, label: value })),
      },
      {
        name: "visibility",
        label: "Visibility",
        type: "select",
        options: documentVisibilities.map((value) => ({ value, label: value })),
      },
      { name: "employeeId", label: "Employee", type: "select", options: employees },
      { name: "expiresAt", label: "Expires at", type: "datetime-local" },
    ],
    [employees],
  );

  const download = async (row: Record<string, any>) => {
    setDownloadingId(row.id);
    try {
      await downloadFile(`/documents/${row.id}/download`, row.fileName ?? "document");
      await queryClient.invalidateQueries({ queryKey: ["documents"] });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setDownloadingId(null);
    }
  };

  const columns: Column<Record<string, any>>[] = [
    {
      key: "document",
      label: "Document",
      render: (row) => (
        <div>
          <p className="font-medium">{row.title}</p>
          <p className="text-xs text-muted-foreground">
            {row.fileName} · v{row.version}
          </p>
        </div>
      ),
    },
    { key: "category", label: "Category" },
    { key: "visibility", label: "Visibility" },
    {
      key: "employee",
      label: "Employee",
      render: (row) =>
        row.employeeId ? employeeName.get(row.employeeId) ?? row.employeeId.slice(0, 8) : "Company-wide",
    },
    { key: "size", label: "Size", render: (row) => formatBytes(row.sizeBytes) },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    {
      key: "scanStatus",
      label: "Scan",
      render: (row) => (
        <span title={row.scanDetail ?? undefined}>
          <StatusBadge status={row.scanStatus} />
        </span>
      ),
    },
    { key: "expiresAt", label: "Expires", render: (row) => (row.expiresAt ? formatDate(row.expiresAt) : "—") },
    {
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            disabled={downloadingId === row.id || row.status === "QUARANTINED"}
            onClick={() => void download(row)}
            title={row.status === "QUARANTINED" ? "Quarantined documents cannot be downloaded" : "Download"}
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
          {canManage ? (
            <>
              <Button variant="ghost" size="sm" onClick={() => setLogsRow(row)} title="Access logs">
                <Eye className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setEditRow(row)} title="Edit">
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setArchiveRow(row)} title="Archive">
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  if (!canRead) {
    return (
      <>
        <PageHeader title="Documents" />
        <ErrorState message="You do not have permission to view documents." />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Documents" description="Employee files, company policies and records" />
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Document library</CardTitle>
            <CardDescription>Secure storage with visibility controls and audit logs</CardDescription>
          </div>
          {canManage ? (
            <Button size="sm" onClick={() => setUploadOpen(true)}>
              <Upload className="h-4 w-4" />
              Upload document
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3 p-0">
          <div className="flex flex-wrap gap-2 px-4 pt-4">
            <Input
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search title or file name"
              className="max-w-xs"
            />
            <Select value={category} onChange={(event) => setCategory(event.target.value)} className="w-44">
              <option value="">All categories</option>
              {documentCategories.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </Select>
            <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-36">
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="ARCHIVED">Archived</option>
              <option value="QUARANTINED">Quarantined</option>
            </Select>
            {canSeeEmployees ? (
              <Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} className="w-52">
                <option value="">All employees</option>
                {employees.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            ) : null}
          </div>
          {query.isError ? (
            <div className="p-4">
              <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
            </div>
          ) : (
            <>
              <DataTable
                columns={columns}
                rows={query.data?.data}
                loading={query.isLoading}
                emptyMessage="No documents found"
              />
              <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <UploadDocumentDialog
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        employees={canSeeEmployees ? employees : []}
        onUploaded={async () => {
          setUploadOpen(false);
          await queryClient.invalidateQueries({ queryKey: ["documents"] });
        }}
      />

      <FormDialog
        open={Boolean(editRow)}
        onOpenChange={(open) => {
          if (!open) setEditRow(null);
        }}
        title="Edit document"
        fields={editFields}
        schema={updateDocumentSchema}
        initialValues={editRow}
        wide
        submitLabel="Save changes"
        onSubmit={async (values) => {
          if (!editRow) return;
          await api.patch(`/documents/${editRow.id}`, values);
          toast.success("Document updated");
          await queryClient.invalidateQueries({ queryKey: ["documents"] });
        }}
      />

      <ConfirmDialog
        open={Boolean(archiveRow)}
        onOpenChange={(open) => {
          if (!open) setArchiveRow(null);
        }}
        title="Archive document"
        description={archiveRow ? `Archive "${archiveRow.title}"? It will no longer appear in the active library.` : ""}
        confirmLabel="Archive"
        destructive
        onConfirm={async () => {
          if (!archiveRow) return;
          await api.delete(`/documents/${archiveRow.id}`);
          toast.success("Document archived");
          await queryClient.invalidateQueries({ queryKey: ["documents"] });
        }}
      />

      <AccessLogsDialog row={logsRow} onClose={() => setLogsRow(null)} />
    </>
  );
}

function AccessLogsDialog({
  row,
  onClose,
}: {
  row: Record<string, any> | null;
  onClose: () => void;
}) {
  const query = useQuery({
    queryKey: ["documents", "access-logs", row?.id],
    queryFn: async () => api.one<Record<string, any>[]>(`/documents/${row?.id}/access-logs`),
    enabled: Boolean(row),
  });

  const columns: Column<Record<string, any>>[] = [
    { key: "action", label: "Action", render: (entry) => <StatusBadge status={entry.action} /> },
    { key: "userId", label: "User", render: (entry) => entry.userId?.slice(0, 8) ?? "—" },
    { key: "ipAddress", label: "IP address", render: (entry) => entry.ipAddress ?? "—" },
    { key: "createdAt", label: "When", render: (entry) => formatDateTime(entry.createdAt) },
  ];

  return (
    <Dialog open={Boolean(row)} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Access logs</DialogTitle>
          <DialogDescription>{row ? `Access history for "${row.title}"` : ""}</DialogDescription>
        </DialogHeader>
        {query.isError ? (
          <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
        ) : (
          <DataTable columns={columns} rows={query.data} loading={query.isLoading} emptyMessage="No access recorded yet" />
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

function UploadDocumentDialog({
  open,
  onClose,
  employees,
  onUploaded,
}: {
  open: boolean;
  onClose: () => void;
  employees: { value: string; label: string }[];
  onUploaded: () => Promise<void>;
}) {
  const [file, setFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState("");
  const [category, setCategory] = React.useState("OTHER");
  const [visibility, setVisibility] = React.useState("PRIVATE");
  const [employeeId, setEmployeeId] = React.useState("");
  const [expiresAt, setExpiresAt] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    setFile(null);
    setTitle("");
    setCategory("OTHER");
    setVisibility("PRIVATE");
    setEmployeeId("");
    setExpiresAt("");
    setError(null);
  }, [open]);

  const submit = async () => {
    if (!file) {
      setError("Please choose a file to upload");
      return;
    }
    if (!title.trim()) {
      setError("Title is required");
      return;
    }
    const form = new FormData();
    form.append("file", file);
    form.append("title", title.trim());
    if (category) form.append("category", category);
    if (visibility) form.append("visibility", visibility);
    if (employeeId) form.append("employeeId", employeeId);
    if (expiresAt) {
      const date = new Date(expiresAt);
      if (!Number.isNaN(date.getTime())) form.append("expiresAt", date.toISOString());
    }
    setSaving(true);
    setError(null);
    try {
      const uploaded = await api.upload<Record<string, any>>("/documents", form);
      if (uploaded?.status === "QUARANTINED") {
        toast.warning("Document quarantined: malware scan flagged the file");
      } else {
        toast.success("Document uploaded");
      }
      await onUploaded();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Upload document</DialogTitle>
          <DialogDescription>Upload a file and attach it to an employee or the whole company.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">File</label>
            <Input
              type="file"
              onChange={(event) => {
                const selected = event.target.files?.[0] ?? null;
                setFile(selected);
                if (selected && !title) setTitle(selected.name.replace(/\.[^.]+$/, ""));
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Title</label>
            <Input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Employment contract" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Category</label>
              <Select value={category} onChange={(event) => setCategory(event.target.value)}>
                {documentCategories.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Visibility</label>
              <Select value={visibility} onChange={(event) => setVisibility(event.target.value)}>
                {documentVisibilities.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {employees.length > 0 ? (
              <div>
                <label className="mb-1 block text-sm font-medium">Employee</label>
                <Select value={employeeId} onChange={(event) => setEmployeeId(event.target.value)}>
                  <option value="">Company-wide</option>
                  {employees.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <div>
              <label className="mb-1 block text-sm font-medium">Expires at (optional)</label>
              <Input type="datetime-local" value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} />
            </div>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={saving}>
            <Plus className="h-4 w-4" />
            {saving ? "Uploading…" : "Upload document"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
