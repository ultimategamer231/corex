// Turning database results into data or a message the user can act on.

/** An error whose message is safe and useful to show the user. */
export class ActionError extends Error {
  override name = "ActionError";
}

export type DbError = { message: string; code?: string };

/** User-facing text for a database error. Our own rule messages are shown as they are. */
export function dbMessage(error: DbError): string {
  const { message, code } = error;
  if (code === "42501" && !/^(Only|You )/.test(message))
    return "You do not have permission to do this.";
  if (/row-level security|permission denied/i.test(message))
    return "You do not have permission to do this.";
  if (code === "23505" && /duplicate key/i.test(message)) return "This already exists.";
  if (code === "23503") return "This is linked to other records and cannot be changed this way.";
  if (/violates check constraint|invalid input syntax/i.test(message))
    return "Some values are not valid.";
  return message;
}

/** Throws an ActionError for a failed Supabase call; returns the data otherwise. */
export function must<T>(result: { data: T; error: DbError | null }): NonNullable<T> {
  if (result.error) throw new ActionError(dbMessage(result.error));
  return result.data as NonNullable<T>;
}

/** The row of a `maybeSingle()` read, or an ActionError with `missing` when there is none. */
export function found<T>(
  result: { data: T; error: DbError | null },
  missing: string,
): NonNullable<T> {
  if (result.error) throw new ActionError(dbMessage(result.error));
  if (result.data === null || result.data === undefined) throw new ActionError(missing);
  return result.data;
}

/** The first message per field of a failed check, as `fieldErrors` of a form result. */
export function fieldErrorsOf(issues: readonly { path: PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) fieldErrors[String(issue.path[0] ?? "form")] ??= issue.message;
  return fieldErrors;
}
