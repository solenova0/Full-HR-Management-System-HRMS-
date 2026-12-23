"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { api, errorMessage } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { useDebouncedValue, usePagination } from "@/lib/hooks";
import { useDepartmentsOptions, useLocationsOptions } from "@/lib/reference";
import { formatDate, fullName } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { DataTable, Pagination, type Column } from "@/components/ui/table";
import { StatusBadge } from "@/components/ui/badge";
import { ErrorState, PageHeader } from "@/components/ui/misc";

interface EmployeeRow {
  id: string;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  email: string | null;
  employmentType: string;
  status: string;
  hireDate: string;
  department: { id: string; name: string } | null;
  position: { id: string; title: string } | null;
  location: { id: string; name: string } | null;
}

export default function EmployeesPage() {
  const router = useRouter();
  const { can } = useSession();
  const { page, setPage, search, setSearch, pageSize } = usePagination(20);
  const debouncedSearch = useDebouncedValue(search, 300);
  const [status, setStatus] = React.useState("");
  const [departmentId, setDepartmentId] = React.useState("");
  const [locationId, setLocationId] = React.useState("");
  const departments = useDepartmentsOptions();
  const locations = useLocationsOptions();

  const params = {
    page,
    pageSize,
    search: debouncedSearch || undefined,
    status: status || undefined,
    departmentId: departmentId || undefined,
    locationId: locationId || undefined,
  };

  const query = useQuery({
    queryKey: ["employees", params],
    queryFn: () => api.list<EmployeeRow>("/employees", params),
    enabled: can("employee:read"),
  });

  const columns: Column<EmployeeRow>[] = [
    {
      key: "employee",
      label: "Employee",
      render: (row) => (
        <div>
          <p className="font-medium">{fullName(row)}</p>
          <p className="text-xs text-muted-foreground">
            {row.employeeNumber}
            {row.email ? ` · ${row.email}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "job",
      label: "Position",
      render: (row) => (
        <div>
          <p>{row.position?.title ?? "—"}</p>
          <p className="text-xs text-muted-foreground">{row.department?.name ?? "No department"}</p>
        </div>
      ),
    },
    { key: "location", label: "Location", render: (row) => row.location?.name ?? "—" },
    { key: "employmentType", label: "Type", render: (row) => row.employmentType.replace(/_/g, " ") },
    { key: "status", label: "Status", render: (row) => <StatusBadge status={row.status} /> },
    { key: "hireDate", label: "Hire date", render: (row) => formatDate(row.hireDate) },
  ];

  const resetFilters = () => {
    setStatus("");
    setDepartmentId("");
    setLocationId("");
    setSearch("");
  };

  return (
    <>
      <PageHeader
        title="Employees"
        description="Directory of everyone in your company"
        actions={
          can("employee:create") ? (
            <Button asChild>
              <Link href="/employees/new">
                <Plus className="h-4 w-4" />
                Add employee
              </Link>
            </Button>
          ) : null
        }
      />

      {!can("employee:read") ? (
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            You do not have permission to view the employee directory.
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search name, email or employee number"
                  className="pl-8"
                />
              </div>
              <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} className="lg:w-40">
                <option value="">All statuses</option>
                {["DRAFT", "ACTIVE", "PROBATION", "ON_LEAVE", "SUSPENDED", "TERMINATED"].map((value) => (
                  <option key={value} value={value}>
                    {value.replace(/_/g, " ")}
                  </option>
                ))}
              </Select>
              <Select value={departmentId} onChange={(event) => { setDepartmentId(event.target.value); setPage(1); }} className="lg:w-44">
                <option value="">All departments</option>
                {departments.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              <Select value={locationId} onChange={(event) => { setLocationId(event.target.value); setPage(1); }} className="lg:w-40">
                <option value="">All locations</option>
                {locations.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
              <Button variant="ghost" size="sm" onClick={resetFilters}>
                Reset
              </Button>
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
                  emptyMessage="No employees found"
                  emptyDescription="Adjust your filters or add your first employee."
                  onRowClick={(row) => router.push(`/employees/${row.id}`)}
                />
                <Pagination meta={query.data?.meta} page={page} onPageChange={setPage} />
              </>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
