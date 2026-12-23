"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ZodType } from "zod";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api/client";
import { useDebouncedValue, usePagination } from "@/lib/hooks";
import { useSession } from "@/lib/auth/session";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { FormDialog, type FieldDef } from "@/components/ui/form-dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState } from "@/components/ui/misc";

export interface CrudSectionProps<T extends Record<string, any>> {
  title: string;
  description?: string;
  endpoint: string;
  queryKey: string;
  columns: Column<T>[];
  fields?: FieldDef[];
  createSchema?: ZodType;
  updateSchema?: ZodType;
  paginated?: boolean;
  createPermission?: string;
  updatePermission?: string;
  deletePermission?: string;
  allowCreate?: boolean;
  allowEdit?: boolean;
  allowDelete?: boolean;
  addLabel?: string;
  emptyMessage?: string;
  searchPlaceholder?: string;
  defaultValues?: Record<string, unknown>;
  toFormValues?: (row: T) => Record<string, unknown>;
  extraParams?: Record<string, unknown>;
  extraActions?: (row: T) => React.ReactNode;
  canEditRow?: (row: T) => boolean;
  canDeleteRow?: (row: T) => boolean;
  createTitle?: string;
  editTitle?: string;
  deleteTitle?: string;
  deleteDescription?: (row: T) => string;
  transformCreate?: (values: any) => any;
  transformUpdate?: (values: any, row: T) => any;
  onChanged?: () => void;
  headerRight?: React.ReactNode;
  formChildren?: React.ReactNode;
  formWide?: boolean;
  showSearch?: boolean;
  onRowClick?: (row: T) => void;
}

export function CrudSection<T extends Record<string, any>>({
  title,
  description,
  endpoint,
  queryKey,
  columns,
  fields,
  createSchema,
  updateSchema,
  paginated = true,
  createPermission,
  updatePermission,
  deletePermission,
  allowCreate,
  allowEdit,
  allowDelete,
  addLabel = "Add",
  emptyMessage,
  searchPlaceholder = "Search…",
  defaultValues,
  toFormValues,
  extraParams,
  extraActions,
  canEditRow,
  canDeleteRow,
  createTitle,
  editTitle,
  deleteTitle,
  deleteDescription,
  transformCreate,
  transformUpdate,
  onChanged,
  headerRight,
  formChildren,
  formWide,
  showSearch = true,
  onRowClick,
}: CrudSectionProps<T>) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const { page, setPage, search, setSearch, pageSize } = usePagination(20);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [dialog, setDialog] = React.useState<{ mode: "create" | "edit"; row?: T } | null>(null);
  const [deleteRow, setDeleteRow] = React.useState<T | null>(null);

  const params = React.useMemo(
    () => ({
      ...(paginated ? { page, pageSize } : {}),
      ...(debouncedSearch ? { search: debouncedSearch } : {}),
      ...(extraParams ?? {}),
    }),
    [paginated, page, pageSize, debouncedSearch, extraParams],
  );

  const query = useQuery({
    queryKey: [queryKey, params],
    queryFn: async () => {
      if (paginated) return api.list<T>(endpoint, params);
      const res = await api.get<{ data: T[] }>(endpoint, params);
      return { data: res.data, meta: { page: 1, pageSize: res.data.length || 1, total: res.data.length, totalPages: 1 } };
    },
  });

  const canCreate = allowCreate ?? Boolean(fields && (!createPermission || can(createPermission)));
  const canEdit = allowEdit ?? Boolean(fields && (!updatePermission || can(updatePermission)));
  const canDelete = allowDelete ?? Boolean(deletePermission ? can(deletePermission) : fields);
  const showActions = canEdit || canDelete || Boolean(extraActions);

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: [queryKey] });
    onChanged?.();
  };

  const handleSubmit = async (values: any) => {
    try {
      if (dialog?.mode === "edit" && dialog.row) {
        const payload = transformUpdate ? transformUpdate(values, dialog.row) : values;
        await api.patch(`${endpoint}/${dialog.row.id}`, payload);
        toast.success(`${title.replace(/s$/, "")} updated`);
      } else {
        const payload = transformCreate ? transformCreate(values) : values;
        await api.post(endpoint, payload);
        toast.success(`${title.replace(/s$/, "")} created`);
      }
      await invalidate();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  };

  const handleDelete = async () => {
    if (!deleteRow) return;
    try {
      await api.delete(`${endpoint}/${deleteRow.id}`);
      toast.success(`${title.replace(/s$/, "")} removed`);
      await invalidate();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  };

  const allColumns: Column<T>[] = [...columns];
  if (showActions) {
    allColumns.push({
      key: "_actions",
      label: "Actions",
      headerClassName: "text-right",
      className: "text-right whitespace-nowrap",
      render: (row) => (
        <div className="flex items-center justify-end gap-1">
          {extraActions?.(row)}
          {canEdit && (!canEditRow || canEditRow(row)) ? (
            <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => setDialog({ mode: "edit", row })}>
              <Pencil className="h-4 w-4" />
            </Button>
          ) : null}
          {canDelete && (!canDeleteRow || canDeleteRow(row)) ? (
            <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => setDeleteRow(row)}>
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          ) : null}
        </div>
      ),
    });
  }

  const editInitial = React.useMemo(() => {
    if (dialog?.mode === "edit" && dialog.row) {
      return toFormValues ? toFormValues(dialog.row) : dialog.row;
    }
    return defaultValues ?? null;
  }, [dialog, defaultValues, toFormValues]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>{title}</CardTitle>
          {description ? <CardDescription className="mt-1">{description}</CardDescription> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {headerRight}
          {showSearch ? (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={searchPlaceholder}
                className="w-48 pl-8"
              />
            </div>
          ) : null}
          {canCreate ? (
            <Button size="sm" onClick={() => setDialog({ mode: "create" })}>
              <Plus className="h-4 w-4" />
              {addLabel}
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
            {onRowClick ? (
              <div className="overflow-x-auto">
                <div className="min-w-[720px]">
                  <DataTable
                    columns={allColumns}
                    rows={query.data?.data}
                    loading={query.isLoading}
                    emptyMessage={emptyMessage ?? `No ${title.toLowerCase()} yet`}
                    onRowClick={onRowClick}
                  />
                </div>
              </div>
            ) : (
              <DataTable
                columns={allColumns}
                rows={query.data?.data}
                loading={query.isLoading}
                emptyMessage={emptyMessage ?? `No ${title.toLowerCase()} yet`}
              />
            )}
            {paginated ? <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} /> : null}
          </>
        )}
      </CardContent>

      {fields ? (
        <FormDialog
          open={Boolean(dialog)}
          onOpenChange={(open) => {
            if (!open) setDialog(null);
          }}
          title={dialog?.mode === "edit" ? (editTitle ?? `Edit ${title.replace(/s$/, "").toLowerCase()}`) : (createTitle ?? addLabel)}
          fields={fields}
          initialValues={editInitial}
          schema={dialog?.mode === "edit" ? (updateSchema ?? createSchema) : createSchema}
          onSubmit={handleSubmit}
          wide={formWide}
        >
          {formChildren}
        </FormDialog>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteRow)}
        onOpenChange={(open) => {
          if (!open) setDeleteRow(null);
        }}
        title={deleteTitle ?? `Delete ${title.replace(/s$/, "").toLowerCase()}?`}
        description={deleteRow ? (deleteDescription ? deleteDescription(deleteRow) : "This action cannot be undone.") : undefined}
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
      />
    </Card>
  );
}
