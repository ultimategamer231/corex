import type { FormState } from "@corex/product/form-state";
import { dbMessage, must } from "./action";
import { FieldError, fieldState } from "./typed";

type Result<T> = { data: T; error: { message: string; code?: string; details?: string } | null };

/**
 * Like must(), but what the database says about a field stands beside that field. `fields`: the
 * detail of the error, and the name of the field in the form.
 */
export function mustAt<T>(result: Result<T>, fields: Record<string, string>): T {
  const field = result.error && fields[result.error.details ?? ""];
  if (field && result.error) throw new FieldError(field, dbMessage(result.error));
  if (result.error) must(result);
  return result.data;
}

/** For a form that stays open: the message of a field goes back to it. */
export async function besideFields<T>(work: () => Promise<T>): Promise<T | FormState> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof FieldError) return fieldState(error);
    throw error;
  }
}
