"use client";

import * as React from "react";
import type { ZodType } from "zod";
import { toast } from "sonner";
import { ApiError, errorMessage, fieldErrors } from "@/lib/api/client";
import { toDateTimeLocal } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export interface FieldOption {
  value: string;
  label: string;
}

export type FieldType =
  | "text"
  | "email"
  | "password"
  | "number"
  | "date"
  | "datetime-local"
  | "time"
  | "textarea"
  | "select"
  | "checkbox";

export interface FieldDef {
  name: string;
  label: string;
  type?: FieldType;
  options?: FieldOption[];
  placeholder?: string;
  required?: boolean;
  help?: string;
  full?: boolean;
  step?: string;
  min?: number | string;
  max?: number | string;
  disabled?: boolean;
  rows?: number;
}

export function buildFormValues(
  fields: FieldDef[],
  initialValues?: Record<string, unknown> | null,
): Record<string, any> {
  const out: Record<string, any> = {};
  for (const field of fields) {
    const raw = initialValues?.[field.name];
    if (field.type === "checkbox") {
      out[field.name] = Boolean(raw);
      continue;
    }
    if (raw === undefined || raw === null) {
      out[field.name] = "";
      continue;
    }
    if (field.type === "date") out[field.name] = String(raw).slice(0, 10);
    else if (field.type === "datetime-local") out[field.name] = toDateTimeLocal(String(raw));
    else out[field.name] = String(raw);
  }
  return out;
}

export function extractFormPayload(fields: FieldDef[], values: Record<string, any>): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields) {
    const raw = values[field.name];
    if (field.type === "checkbox") {
      payload[field.name] = Boolean(raw);
      continue;
    }
    if (raw === undefined || raw === null || raw === "") continue;
    if (field.type === "datetime-local") {
      const date = new Date(String(raw));
      if (!Number.isNaN(date.getTime())) payload[field.name] = date.toISOString();
      continue;
    }
    if (field.type === "number") {
      payload[field.name] = raw;
      continue;
    }
    payload[field.name] = typeof raw === "string" ? raw.trim() : raw;
  }
  return payload;
}

export function FieldControl({
  field,
  value,
  onChange,
  error,
  id,
  describedBy,
}: {
  field: FieldDef;
  value: any;
  onChange: (value: any) => void;
  error?: string;
  id?: string;
  describedBy?: string;
}) {
  const inputId = id ?? `field-${field.name}`;
  const invalid = Boolean(error);
  const errorId = describedBy ?? (invalid ? `${inputId}-error` : undefined);
  if (field.type === "checkbox") {
    return (
      <div className="flex items-center gap-2 pt-1">
        <Checkbox
          id={inputId}
          checked={Boolean(value)}
          disabled={field.disabled}
          aria-invalid={invalid}
          aria-describedby={errorId}
          onChange={(event) => onChange(event.target.checked)}
        />
        <label htmlFor={inputId} className="text-sm font-medium">
          {field.label}
        </label>
      </div>
    );
  }
  if (field.type === "textarea") {
    return (
      <Textarea
        id={inputId}
        value={value ?? ""}
        rows={field.rows ?? 3}
        placeholder={field.placeholder}
        disabled={field.disabled}
        aria-invalid={invalid}
        aria-describedby={errorId}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  if (field.type === "select") {
    return (
      <Select
        id={inputId}
        value={value ?? ""}
        disabled={field.disabled}
        aria-invalid={invalid}
        aria-describedby={errorId}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{field.placeholder ?? "Select…"}</option>
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  }
  return (
    <Input
      id={inputId}
      type={field.type ?? "text"}
      value={value ?? ""}
      placeholder={field.placeholder}
      disabled={field.disabled}
      step={field.step}
      min={field.min}
      max={field.max}
      aria-invalid={invalid}
      aria-describedby={errorId}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

export function FormFields({
  fields,
  values,
  errors,
  onChange,
  columns = 2,
}: {
  fields: FieldDef[];
  values: Record<string, any>;
  errors: Record<string, string>;
  onChange: (name: string, value: any) => void;
  columns?: 1 | 2;
}) {
  return (
    <div className={cn("grid gap-4", columns === 2 ? "sm:grid-cols-2" : "grid-cols-1")}>
      {fields.map((field) => {
        const errorId = `field-${field.name}-error`;
        const helpId = `field-${field.name}-help`;
        return (
          <div
            key={field.name}
            className={cn(field.full || field.type === "textarea" || field.type === "checkbox" || columns === 1 ? "sm:col-span-2" : "sm:col-span-1")}
          >
            {field.type === "checkbox" ? (
              <FieldControl
                field={field}
                value={values[field.name]}
                error={errors[field.name]}
                describedBy={errors[field.name] ? errorId : undefined}
                onChange={(value) => onChange(field.name, value)}
              />
            ) : (
              <div className="space-y-1.5">
                <label htmlFor={`field-${field.name}`} className="text-sm font-medium leading-none">
                  {field.label}
                  {field.required ? <span className="text-destructive"> *</span> : null}
                </label>
                <FieldControl
                  field={field}
                  value={values[field.name]}
                  error={errors[field.name]}
                  describedBy={errors[field.name] ? errorId : field.help ? helpId : undefined}
                  onChange={(value) => onChange(field.name, value)}
                />
                {field.help && !errors[field.name] ? (
                  <p id={helpId} className="text-xs text-muted-foreground">{field.help}</p>
                ) : null}
              </div>
            )}
            {errors[field.name] ? (
              <p id={errorId} role="alert" className="mt-1 text-xs font-medium text-destructive">
                {errors[field.name]}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

interface FormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  fields: FieldDef[];
  initialValues?: Record<string, unknown> | null;
  schema?: ZodType;
  submitLabel?: string;
  onSubmit: (values: any) => Promise<void> | void;
  children?: React.ReactNode;
  wide?: boolean;
  columns?: 1 | 2;
}

export function FormDialog({
  open,
  onOpenChange,
  title,
  description,
  fields,
  initialValues,
  schema,
  submitLabel = "Save",
  onSubmit,
  children,
  wide,
  columns = 2,
}: FormDialogProps) {
  const [values, setValues] = React.useState<Record<string, any>>(() => buildFormValues(fields, initialValues));
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setValues(buildFormValues(fields, initialValues));
      setErrors({});
      setFormError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialValues]);

  const handleChange = (name: string, value: any) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const payload = extractFormPayload(fields, values);
    let finalPayload: any = payload;
    if (schema) {
      const result = schema.safeParse(payload);
      if (!result.success) {
        const nextErrors: Record<string, string> = {};
        for (const issue of result.error.issues) {
          const key = issue.path.map(String).join(".") || "_root";
          if (!nextErrors[key]) nextErrors[key] = issue.message;
        }
        setErrors(nextErrors);
        return;
      }
      finalPayload = result.data;
    } else {
      for (const field of fields) {
        if (field.type === "number" && finalPayload[field.name] !== undefined) {
          finalPayload[field.name] = Number(finalPayload[field.name]);
        }
      }
    }
    setSubmitting(true);
    try {
      await onSubmit(finalPayload);
      onOpenChange(false);
    } catch (error) {
      const mapped = fieldErrors(error);
      setErrors(mapped);
      if (error instanceof ApiError) {
        const status = error.status;
        if (status === 429) {
          const message = "Too many requests. Please wait a moment and try again.";
          setFormError(message);
          toast.error(message);
        } else {
          setFormError(error.message);
          if (Object.keys(mapped).length === 0 || status >= 500) toast.error(error.message);
        }
      } else {
        const message = errorMessage(error);
        setFormError(message);
        toast.error(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent wide={wide}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormFields fields={fields} values={values} errors={errors} onChange={handleChange} columns={columns} />
          {children}
          {formError ? (
            <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {formError}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Saving…" : submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
