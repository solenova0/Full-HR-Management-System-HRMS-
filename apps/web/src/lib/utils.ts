import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function formatCurrency(value: string | number | null | undefined, currency = "USD"): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) return String(value);
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(num);
  } catch {
    return `${currency} ${num.toFixed(2)}`;
  }
}

export function formatNumber(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "—";
  const num = typeof value === "number" ? value : Number(value);
  if (Number.isNaN(num)) return String(value);
  return new Intl.NumberFormat().format(num);
}

export function humanize(value: string | null | undefined): string {
  if (!value) return "—";
  return value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function initials(first?: string | null, last?: string | null): string {
  return `${(first ?? "").charAt(0)}${(last ?? "").charAt(0)}`.toUpperCase() || "?";
}

export function fullName(person?: { firstName?: string | null; lastName?: string | null } | null): string {
  if (!person) return "—";
  const name = `${person.firstName ?? ""} ${person.lastName ?? ""}`.trim();
  return name || "—";
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function toDateInput(value: string | Date | null | undefined): string {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

export function toDateTimeLocal(value: string | Date | null | undefined): string {
  if (!value) return "";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

export function daysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

type Tone = "default" | "secondary" | "destructive" | "outline" | "success" | "warning";

const STATUS_TONES: Record<string, Tone> = {
  ACTIVE: "success",
  APPROVED: "success",
  COMPLETED: "success",
  PAID: "success",
  PRESENT: "success",
  HIRED: "success",
  ACCEPTED: "success",
  VERIFIED: "success",
  FINALIZED: "success",
  OPEN: "success",
  SCHEDULED: "secondary",
  ADJUSTED: "secondary",
  LATE: "warning",
  HALF_DAY: "warning",
  PENDING: "warning",
  PROBATION: "warning",
  IN_PROGRESS: "warning",
  DRAFT: "secondary",
  ON_HOLD: "warning",
  APPLIED: "secondary",
  SCREENING: "secondary",
  INTERVIEW: "warning",
  OFFER: "warning",
  SUBMITTED: "warning",
  TRIAL: "warning",
  REJECTED: "destructive",
  CANCELLED: "destructive",
  TERMINATED: "destructive",
  SUSPENDED: "destructive",
  ARCHIVED: "outline",
  CLOSED: "outline",
  VOID: "destructive",
  PAST_DUE: "destructive",
  ABSENT: "destructive",
  NO_SHOW: "destructive",
  EXPIRED: "destructive",
  DECLINED: "destructive",
  WITHDRAWN: "outline",
  FAILED: "destructive",
  REVOKED: "destructive",
  CLEAN: "success",
  INFECTED: "destructive",
  QUARANTINED: "destructive",
  SKIPPED: "warning",
};

export function statusTone(status: string | null | undefined): Tone {
  if (!status) return "outline";
  return STATUS_TONES[status.toUpperCase()] ?? "outline";
}
