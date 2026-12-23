"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createEmployeeSchema } from "@hrms/contracts";
import { api, errorMessage, fieldErrors } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import {
  useDepartmentsOptions,
  useEmployeeOptions,
  useLocationsOptions,
  usePositionsOptions,
  useSchedulesOptions,
} from "@/lib/reference";
import { todayIso } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormFields, type FieldDef } from "@/components/ui/form-dialog";
import { ErrorState, PageHeader } from "@/components/ui/misc";

export default function NewEmployeePage() {
  const router = useRouter();
  const { can } = useSession();
  const departments = useDepartmentsOptions();
  const positions = usePositionsOptions();
  const locations = useLocationsOptions();
  const schedules = useSchedulesOptions();
  const managers = useEmployeeOptions();

  const fields: FieldDef[] = React.useMemo(
    () => [
      { name: "firstName", label: "First name", required: true },
      { name: "lastName", label: "Last name", required: true },
      { name: "email", label: "Work email", type: "email" },
      { name: "personalEmail", label: "Personal email", type: "email" },
      { name: "phone", label: "Phone" },
      { name: "employeeNumber", label: "Employee number", help: "Leave blank to auto-generate." },
      { name: "hireDate", label: "Hire date", type: "date", required: true },
      { name: "probationEndDate", label: "Probation end date", type: "date" },
      {
        name: "employmentType",
        label: "Employment type",
        type: "select",
        options: ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERN", "TEMPORARY"].map((value) => ({
          value,
          label: value.replace(/_/g, " "),
        })),
      },
      {
        name: "status",
        label: "Status",
        type: "select",
        options: ["DRAFT", "ACTIVE", "PROBATION", "ON_LEAVE", "SUSPENDED"].map((value) => ({
          value,
          label: value.replace(/_/g, " "),
        })),
      },
      { name: "departmentId", label: "Department", type: "select", options: departments },
      { name: "positionId", label: "Position", type: "select", options: positions },
      { name: "locationId", label: "Location", type: "select", options: locations },
      { name: "managerEmployeeId", label: "Manager", type: "select", options: managers },
      { name: "workScheduleId", label: "Work schedule", type: "select", options: schedules },
      { name: "dateOfBirth", label: "Date of birth", type: "date" },
      { name: "gender", label: "Gender" },
      { name: "nationalId", label: "National ID" },
      { name: "addressLine1", label: "Address line 1" },
      { name: "addressLine2", label: "Address line 2" },
      { name: "city", label: "City" },
      { name: "state", label: "State / region" },
      { name: "postalCode", label: "Postal code" },
      { name: "country", label: "Country" },
    ],
    [departments, positions, locations, managers, schedules],
  );

  const [values, setValues] = React.useState<Record<string, any>>({
    employmentType: "FULL_TIME",
    status: "ACTIVE",
    hireDate: todayIso(),
  });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  if (!can("employee:create")) {
    return (
      <>
        <PageHeader title="Add employee" />
        <ErrorState message="You do not have permission to add employees." />
      </>
    );
  }

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    setErrors({});
    const payload: Record<string, unknown> = {};
    for (const field of fields) {
      const raw = values[field.name];
      if (raw === undefined || raw === null || raw === "") continue;
      payload[field.name] = typeof raw === "string" ? raw.trim() : raw;
    }
    const parsed = createEmployeeSchema.safeParse(payload);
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
      const res = await api.post<{ data: { id: string } }>("/employees", parsed.data);
      toast.success("Employee created");
      router.push(`/employees/${res.data.id}`);
    } catch (error) {
      const mapped = fieldErrors(error);
      setErrors(mapped);
      if (Object.keys(mapped).length === 0) setFormError(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Add employee"
        description="Create a new employee record"
        actions={
          <Button asChild variant="outline">
            <Link href="/employees">Back to employees</Link>
          </Button>
        }
      />
      <Card>
        <CardHeader>
          <CardTitle>Employee details</CardTitle>
          <CardDescription>Fields marked with an asterisk are required.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-5" noValidate>
            <FormFields
              fields={fields}
              values={values}
              errors={errors}
              onChange={(name, value) => setValues((prev) => ({ ...prev, [name]: value }))}
            />
            {formError ? (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                {formError}
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button asChild variant="outline" type="button">
                <Link href="/employees">Cancel</Link>
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? "Creating…" : "Create employee"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
