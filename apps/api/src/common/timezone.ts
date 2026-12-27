import { addDays, parseDateOnly } from "./utils";

const formatterCache = new Map<string, Intl.DateTimeFormat>();

export function safeTimeZone(timeZone: string | null | undefined): string {
  const candidate = timeZone?.trim() || "UTC";
  try {
    getFormatter(candidate);
    return candidate;
  } catch {
    return "UTC";
  }
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  const existing = formatterCache.get(timeZone);
  if (existing) return existing;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  formatterCache.set(timeZone, formatter);
  return formatter;
}

export function localDateString(date: Date, timeZone: string): string {
  const formatter = getFormatter(safeTimeZone(timeZone));
  const parts = formatter.formatToParts(date);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function localDateOnly(date: Date, timeZone: string): Date {
  return parseDateOnly(localDateString(date, timeZone));
}

export function localDateDaysAgo(now: Date, timeZone: string, daysAgo: number): Date {
  return addDays(localDateOnly(now, timeZone), -Math.max(0, daysAgo));
}
