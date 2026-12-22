import { z } from "zod";

export const idSchema = z.uuid();
export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
export const isoDateTimeSchema = z.iso.datetime({ offset: true });
export const emailSchema = z.email().max(320).transform((v) => v.toLowerCase().trim());
export const passwordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .max(128)
  .regex(/[a-z]/, "Password must contain a lowercase letter")
  .regex(/[A-Z]/, "Password must contain an uppercase letter")
  .regex(/[0-9]/, "Password must contain a digit");

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(120).optional(),
  sortBy: z.string().max(60).optional(),
  sortOrder: z.enum(["asc", "desc"]).default("asc"),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const idParamsSchema = z.object({ id: idSchema });

type AnyRawField = z.ZodRawShape[string];
type UnwrapDefault<T extends AnyRawField> = T extends z.ZodDefault<infer U> ? U : T;
type PartialShape<T extends z.ZodRawShape> = {
  [K in keyof T]: z.ZodOptional<UnwrapDefault<T[K]>>;
};

export function partialSchema<T extends z.ZodRawShape>(schema: z.ZodObject<T>): z.ZodObject<PartialShape<T>> {
  const shape: Record<string, AnyRawField> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    shape[key] = field instanceof z.ZodDefault ? field.def.innerType : field;
  }
  return z.object(shape).partial() as unknown as z.ZodObject<PartialShape<T>>;
}

export const decimalStringSchema = z
  .string()
  .regex(/^-?\d{1,15}(\.\d{1,4})?$/, "Expected decimal string with up to 4 fractional digits");

export const tenantSlugSchema = z
  .string()
  .min(3)
  .max(50)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and hyphens");

export const apiErrorSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number(),
  detail: z.string(),
  instance: z.string().optional(),
  code: z.string().optional(),
  errors: z.record(z.string(), z.array(z.string())).optional(),
  requestId: z.string().optional(),
});
