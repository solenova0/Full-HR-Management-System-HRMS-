"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
  createDepartmentSchema,
  createHolidaySchema,
  createLocationSchema,
  createPositionSchema,
  createScheduleSchema,
  updateDepartmentSchema,
  updateHolidaySchema,
  updateLocationSchema,
  updatePositionSchema,
  updateScheduleSchema,
} from "@hrms/contracts";
import { api, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import {
  useDepartmentsOptions,
  useEmployeeOptions,
  useLocationsOptions,
} from "@/lib/reference";
import { formatDate } from "@/lib/utils";
import { CrudSection } from "@/components/crud-section";
import type { FieldDef } from "@/components/ui/form-dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox, Input } from "@/components/ui/input";
import { DataTable, type Column } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface ScheduleRow {
  id: string;
  name: string;
  code: string;
  timezone: string;
  weeklyHours: string | number;
  isDefault: boolean;
  days: {
    id?: string;
    dayOfWeek: number;
    isWorkingDay: boolean;
    startTime: string;
    endTime: string;
    breakMinutes: number;
  }[];
}

interface DayState {
  dayOfWeek: number;
  isWorkingDay: boolean;
  startTime: string;
  endTime: string;
  breakMinutes: string;
}

function defaultDays(): DayState[] {
  return DAY_NAMES.map((_, dayOfWeek) => ({
    dayOfWeek,
    isWorkingDay: dayOfWeek >= 1 && dayOfWeek <= 5,
    startTime: "09:00",
    endTime: "17:00",
    breakMinutes: "60",
  }));
}

export default function OrganizationPage() {
  const { can } = useSession();

  if (!can("organization:read")) {
    return (
      <>
        <PageHeader title="Organization" />
        <ErrorState message="You do not have permission to view organization settings." />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Organization"
        description="Departments, positions, locations, schedules and holidays"
      />
      <Tabs defaultValue="departments">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="departments">Departments</TabsTrigger>
          <TabsTrigger value="positions">Positions</TabsTrigger>
          <TabsTrigger value="locations">Locations</TabsTrigger>
          <TabsTrigger value="schedules">Schedules</TabsTrigger>
          <TabsTrigger value="holidays">Holidays</TabsTrigger>
        </TabsList>

        <TabsContent value="departments">
          <DepartmentsTab />
        </TabsContent>
        <TabsContent value="positions">
          <PositionsTab />
        </TabsContent>
        <TabsContent value="locations">
          <LocationsTab />
        </TabsContent>
        <TabsContent value="schedules">
          <SchedulesTab />
        </TabsContent>
        <TabsContent value="holidays">
          <HolidaysTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

function DepartmentsTab() {
  const { can } = useSession();
  const departments = useDepartmentsOptions();
  const managers = useEmployeeOptions();
  const [refreshKey, setRefreshKey] = React.useState(0);
  const fields = React.useMemo<FieldDef[]>(
    () => [
      { name: "name", label: "Name", required: true },
      { name: "code", label: "Code", required: true },
      { name: "parentId", label: "Parent department", type: "select", options: departments },
      { name: "managerEmployeeId", label: "Department manager", type: "select", options: managers },
      { name: "description", label: "Description", type: "textarea" },
    ],
    [departments, managers],
  );

  return (
    <CrudSection<Record<string, any>>
      key={refreshKey}
      title="Departments"
      description="Organizational units and their managers"
      endpoint="/organization/departments"
      queryKey="organization-departments"
      fields={fields}
      createSchema={createDepartmentSchema}
      updateSchema={updateDepartmentSchema}
      createPermission="organization:manage"
      updatePermission="organization:manage"
      deletePermission="organization:manage"
      addLabel="Add department"
      searchPlaceholder="Search departments"
      onChanged={() => setRefreshKey((key) => key + 1)}
      columns={[
        { key: "name", label: "Name" },
        { key: "code", label: "Code" },
        { key: "description", label: "Description", render: (row) => row.description || "—" },
        { key: "employeeCount", label: "Employees", render: (row) => row.employeeCount ?? 0 },
      ]}
    />
  );
}

function PositionsTab() {
  const departments = useDepartmentsOptions();
  const fields = React.useMemo<FieldDef[]>(
    () => [
      { name: "title", label: "Title", required: true },
      { name: "code", label: "Code", required: true },
      { name: "departmentId", label: "Department", type: "select", options: departments },
      { name: "grade", label: "Grade" },
      { name: "description", label: "Description", type: "textarea" },
    ],
    [departments],
  );
  const departmentName = React.useMemo(
    () => new Map(departments.map((option) => [option.value, option.label])),
    [departments],
  );

  return (
    <CrudSection<Record<string, any>>
      title="Positions"
      description="Job titles and their departments"
      endpoint="/organization/positions"
      queryKey="organization-positions"
      fields={fields}
      createSchema={createPositionSchema}
      updateSchema={updatePositionSchema}
      createPermission="organization:manage"
      updatePermission="organization:manage"
      deletePermission="organization:manage"
      addLabel="Add position"
      searchPlaceholder="Search positions"
      columns={[
        { key: "title", label: "Title" },
        { key: "code", label: "Code" },
        {
          key: "departmentId",
          label: "Department",
          render: (row) => (row.departmentId ? departmentName.get(row.departmentId) ?? "—" : "—"),
        },
        { key: "grade", label: "Grade", render: (row) => row.grade || "—" },
      ]}
    />
  );
}

function LocationsTab() {
  const fields = React.useMemo<FieldDef[]>(
    () => [
      { name: "name", label: "Name", required: true },
      { name: "code", label: "Code", required: true },
      { name: "timezone", label: "Timezone", required: true },
      { name: "addressLine1", label: "Address line 1" },
      { name: "addressLine2", label: "Address line 2" },
      { name: "city", label: "City" },
      { name: "state", label: "State / region" },
      { name: "postalCode", label: "Postal code" },
      { name: "country", label: "Country" },
    ],
    [],
  );

  return (
    <CrudSection<Record<string, any>>
      title="Locations"
      description="Offices and work sites"
      endpoint="/organization/locations"
      queryKey="organization-locations"
      fields={fields}
      createSchema={createLocationSchema}
      updateSchema={updateLocationSchema}
      createPermission="organization:manage"
      updatePermission="organization:manage"
      deletePermission="organization:manage"
      defaultValues={{ timezone: "UTC" }}
      addLabel="Add location"
      searchPlaceholder="Search locations"
      columns={[
        { key: "name", label: "Name" },
        { key: "code", label: "Code" },
        {
          key: "location",
          label: "Location",
          render: (row) => [row.addressLine1, row.city, row.state, row.country].filter(Boolean).join(", ") || "—",
        },
        { key: "timezone", label: "Timezone" },
      ]}
    />
  );
}

function HolidaysTab() {
  const locations = useLocationsOptions();
  const fields = React.useMemo<FieldDef[]>(
    () => [
      { name: "name", label: "Name", required: true },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "locationId", label: "Location", type: "select", options: locations, help: "Leave blank for all locations." },
      { name: "recurring", label: "Recurs annually", type: "checkbox" },
    ],
    [locations],
  );
  const locationOptions = locations;

  return (
    <CrudSection<Record<string, any>>
      title="Holidays"
      description="Public holidays and company days off"
      endpoint="/organization/holidays"
      queryKey="organization-holidays"
      fields={fields}
      createSchema={createHolidaySchema}
      updateSchema={updateHolidaySchema}
      createPermission="organization:manage"
      updatePermission="organization:manage"
      deletePermission="organization:manage"
      addLabel="Add holiday"
      searchPlaceholder="Search holidays"
      defaultValues={{ recurring: false }}
      columns={[
        { key: "name", label: "Name" },
        { key: "date", label: "Date", render: (row) => formatDate(row.date) },
        {
          key: "location",
          label: "Location",
          render: (row) => locationOptions.find((option) => option.value === row.locationId)?.label ?? "All locations",
        },
        { key: "recurring", label: "Recurring", render: (row) => (row.recurring ? <Badge variant="secondary">Annual</Badge> : "—") },
      ]}
    />
  );
}

function SchedulesTab() {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const canManage = can("schedule:manage");
  const query = useQuery({
    queryKey: ["organization-schedules"],
    queryFn: async () => {
      const res = await api.get<{ data: ScheduleRow[] }>("/organization/schedules");
      return res.data;
    },
  });

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<ScheduleRow | null>(null);
  const [deleteRow, setDeleteRow] = React.useState<ScheduleRow | null>(null);
  const [form, setForm] = React.useState({
    name: "",
    code: "",
    timezone: "UTC",
    weeklyHours: "40",
    isDefault: false,
  });
  const [days, setDays] = React.useState<DayState[]>(defaultDays);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const openCreate = () => {
    setEditing(null);
    setForm({ name: "", code: "", timezone: "UTC", weeklyHours: "40", isDefault: false });
    setDays(defaultDays());
    setErrors({});
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (row: ScheduleRow) => {
    setEditing(row);
    setForm({
      name: row.name,
      code: row.code,
      timezone: row.timezone,
      weeklyHours: String(row.weeklyHours),
      isDefault: row.isDefault,
    });
    const byDay = new Map(row.days.map((day) => [day.dayOfWeek, day]));
    setDays(
      DAY_NAMES.map((_, dayOfWeek) => {
        const existing = byDay.get(dayOfWeek);
        return {
          dayOfWeek,
          isWorkingDay: existing?.isWorkingDay ?? false,
          startTime: existing?.startTime?.slice(0, 5) ?? "09:00",
          endTime: existing?.endTime?.slice(0, 5) ?? "17:00",
          breakMinutes: String(existing?.breakMinutes ?? 60),
        };
      }),
    );
    setErrors({});
    setFormError(null);
    setDialogOpen(true);
  };

  const updateDay = (dayOfWeek: number, patch: Partial<DayState>) => {
    setDays((prev) => prev.map((day) => (day.dayOfWeek === dayOfWeek ? { ...day, ...patch } : day)));
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});
    setFormError(null);
    const payload = {
      name: form.name.trim(),
      code: form.code.trim(),
      timezone: form.timezone.trim(),
      weeklyHours: Number(form.weeklyHours),
      isDefault: form.isDefault,
      days: days.map((day) => ({
        dayOfWeek: day.dayOfWeek,
        isWorkingDay: day.isWorkingDay,
        startTime: day.startTime,
        endTime: day.endTime,
        breakMinutes: Number(day.breakMinutes),
      })),
    };
    const parsed = (editing ? updateScheduleSchema : createScheduleSchema).safeParse(payload);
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
        await api.patch(`/organization/schedules/${editing.id}`, parsed.data);
        toast.success("Schedule updated");
      } else {
        await api.post("/organization/schedules", parsed.data);
        toast.success("Schedule created");
      }
      await queryClient.invalidateQueries({ queryKey: ["organization-schedules"] });
      await queryClient.invalidateQueries({ queryKey: ["ref", "schedules"] });
      setDialogOpen(false);
    } catch (error) {
      const mapped = fieldErrors(error);
      setErrors(mapped);
      if (Object.keys(mapped).length === 0) setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  if (!can("schedule:read") && !can("schedule:manage")) {
    return <ErrorState message="You do not have permission to view work schedules." />;
  }

  const columns: Column<ScheduleRow>[] = [
    {
      key: "name",
      label: "Name",
      render: (row) => (
        <div>
          <p className="font-medium">{row.name}</p>
          <p className="text-xs text-muted-foreground">{row.code}</p>
        </div>
      ),
    },
    { key: "timezone", label: "Timezone" },
    { key: "weeklyHours", label: "Weekly hours", render: (row) => `${row.weeklyHours} h` },
    {
      key: "workingDays",
      label: "Working days",
      render: (row) => {
        const working = row.days.filter((day) => day.isWorkingDay);
        if (working.length === 0) return "—";
        const first = working[0];
        return (
          <div>
            <p>{working.map((day) => DAY_NAMES[day.dayOfWeek]?.slice(0, 3)).join(", ")}</p>
            <p className="text-xs text-muted-foreground">
              {first?.startTime}–{first?.endTime} · {first?.breakMinutes} min break
            </p>
          </div>
        );
      },
    },
    { key: "isDefault", label: "Default", render: (row) => (row.isDefault ? <Badge>Default</Badge> : "—") },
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
          <Button variant="ghost" size="sm" onClick={() => setDeleteRow(row)}>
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
          <CardTitle>Work schedules</CardTitle>
          <CardDescription>Weekly working patterns and break rules</CardDescription>
        </div>
        {canManage ? (
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add schedule
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="p-0">
        {query.isError ? (
          <div className="p-4">
            <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
          </div>
        ) : (
          <DataTable
            columns={columns}
            rows={query.data}
            loading={query.isLoading}
            emptyMessage="No work schedules yet"
          />
        )}
      </CardContent>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent wide>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit schedule" : "Add schedule"}</DialogTitle>
            <DialogDescription>Define the weekly working days, hours and breaks.</DialogDescription>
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
                <label className="text-sm font-medium">Timezone *</label>
                <Input value={form.timezone} onChange={(event) => setForm((prev) => ({ ...prev, timezone: event.target.value }))} />
                {errors.timezone ? <p className="text-xs text-destructive">{errors.timezone}</p> : null}
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Weekly hours *</label>
                <Input
                  type="number"
                  value={form.weeklyHours}
                  onChange={(event) => setForm((prev) => ({ ...prev, weeklyHours: event.target.value }))}
                />
                {errors.weeklyHours ? <p className="text-xs text-destructive">{errors.weeklyHours}</p> : null}
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm font-medium">
              <Checkbox
                checked={form.isDefault}
                onChange={(event) => setForm((prev) => ({ ...prev, isDefault: event.target.checked }))}
              />
              Use as default schedule
            </label>

            <div className="space-y-2 rounded-md border p-3">
              <div className="grid grid-cols-[1.4fr_repeat(3,1fr)_0.7fr] gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                <span>Day</span>
                <span>Start</span>
                <span>End</span>
                <span>Break (min)</span>
                <span className="text-center">Working</span>
              </div>
              {days.map((day) => (
                <div key={day.dayOfWeek} className="grid grid-cols-[1.4fr_repeat(3,1fr)_0.7fr] items-center gap-2">
                  <span className="text-sm">{DAY_NAMES[day.dayOfWeek]}</span>
                  <Input
                    type="time"
                    value={day.startTime}
                    disabled={!day.isWorkingDay}
                    onChange={(event) => updateDay(day.dayOfWeek, { startTime: event.target.value })}
                  />
                  <Input
                    type="time"
                    value={day.endTime}
                    disabled={!day.isWorkingDay}
                    onChange={(event) => updateDay(day.dayOfWeek, { endTime: event.target.value })}
                  />
                  <Input
                    type="number"
                    value={day.breakMinutes}
                    disabled={!day.isWorkingDay}
                    onChange={(event) => updateDay(day.dayOfWeek, { breakMinutes: event.target.value })}
                  />
                  <div className="flex justify-center">
                    <Checkbox
                      checked={day.isWorkingDay}
                      onChange={(event) => updateDay(day.dayOfWeek, { isWorkingDay: event.target.checked })}
                    />
                  </div>
                </div>
              ))}
              {errors["days"] ? <p className="text-xs text-destructive">{errors["days"]}</p> : null}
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
                {busy ? "Saving…" : "Save schedule"}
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
        title="Delete schedule?"
        description={deleteRow ? `Delete "${deleteRow.name}"? Employees assigned to it must be reassigned.` : undefined}
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!deleteRow) return;
          await api.delete(`/organization/schedules/${deleteRow.id}`);
          toast.success("Schedule deleted");
          await queryClient.invalidateQueries({ queryKey: ["organization-schedules"] });
          await queryClient.invalidateQueries({ queryKey: ["ref", "schedules"] });
          setDeleteRow(null);
        }}
      />
    </Card>
  );
}
