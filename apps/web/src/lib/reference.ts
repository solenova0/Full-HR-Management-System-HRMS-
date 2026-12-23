"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import type { FieldOption } from "@/components/ui/form-dialog";
import { fullName } from "@/lib/utils";

export interface NamedRow {
  id: string;
  name?: string;
  title?: string;
  code?: string;
  firstName?: string;
  lastName?: string;
  employeeNumber?: string;
  [key: string]: unknown;
}

function toOptions(rows: NamedRow[] | undefined, labelFor: (row: NamedRow) => string): FieldOption[] {
  return (rows ?? []).map((row) => ({ value: row.id, label: labelFor(row) }));
}

export function useDepartmentsOptions(enabled = true): FieldOption[] {
  const { can } = useSession();
  const query = useQuery({
    queryKey: ["ref", "departments"],
    queryFn: async () => (await api.list<NamedRow>("/organization/departments", { pageSize: 100 })).data,
    enabled: enabled && can("organization:read"),
  });
  return toOptions(query.data, (row) => row.name ?? row.id);
}

export function useLocationsOptions(enabled = true): FieldOption[] {
  const { can } = useSession();
  const query = useQuery({
    queryKey: ["ref", "locations"],
    queryFn: async () => (await api.list<NamedRow>("/organization/locations", { pageSize: 100 })).data,
    enabled: enabled && can("organization:read"),
  });
  return toOptions(query.data, (row) => row.name ?? row.id);
}

export function usePositionsOptions(enabled = true): FieldOption[] {
  const { can } = useSession();
  const query = useQuery({
    queryKey: ["ref", "positions"],
    queryFn: async () => (await api.list<NamedRow>("/organization/positions", { pageSize: 100 })).data,
    enabled: enabled && can("organization:read"),
  });
  return toOptions(query.data, (row) => (row.title as string) ?? row.name ?? row.id);
}

export function useSchedulesOptions(enabled = true): FieldOption[] {
  const { can } = useSession();
  const query = useQuery({
    queryKey: ["ref", "schedules"],
    queryFn: async () => (await api.get<{ data: NamedRow[] }>("/organization/schedules")).data,
    enabled: enabled && can("schedule:read"),
  });
  return toOptions(query.data, (row) => `${row.name} (${row.code})`);
}

export function useEmployeeOptions(enabled = true): FieldOption[] {
  const { can } = useSession();
  const query = useQuery({
    queryKey: ["ref", "employees"],
    queryFn: async () => (await api.list<NamedRow>("/employees", { pageSize: 100 })).data,
    enabled: enabled && can("employee:read"),
  });
  return toOptions(query.data, (row) => `${fullName(row)} · ${row.employeeNumber}`);
}

export function useLeaveTypesOptions(enabled = true): FieldOption[] {
  const query = useQuery({
    queryKey: ["ref", "leave-types"],
    queryFn: async () => (await api.get<{ data: NamedRow[] }>("/leave/types")).data,
    enabled,
  });
  return toOptions(query.data, (row) => row.name ?? row.id);
}

export function useLeavePolicyOptions(enabled = true): FieldOption[] {
  const query = useQuery({
    queryKey: ["ref", "leave-policies"],
    queryFn: async () => (await api.get<{ data: NamedRow[] }>("/leave/policies")).data,
    enabled,
  });
  return toOptions(query.data, (row) => String(row.name ?? row.id));
}

export function useRequirementEmployees(enabled = true): NamedRow[] {
  const { can } = useSession();
  const query = useQuery({
    queryKey: ["ref", "employees"],
    queryFn: async () => (await api.list<NamedRow>("/employees", { pageSize: 100 })).data,
    enabled: enabled && can("employee:read"),
  });
  return query.data ?? [];
}
