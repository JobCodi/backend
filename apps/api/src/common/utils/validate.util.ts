import type { ZodType } from "zod";
import { ValidationFailedException } from "../exceptions/domain.exception";

/** Validates `value` against a zod schema (typically from `@jobcodi/contracts`) or throws a 400. */
export function parseOrThrow<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));
    throw new ValidationFailedException(details);
  }
  return result.data;
}
