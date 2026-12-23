import type { z } from "zod";

/** A form that also works offline (SPEC.md 10.1): how it is checked and kept on the device. */
export type OfflineForm = {
  table: string;
  schema: z.ZodType;
  /** Message after saving on the device. */
  saved: (raw: Record<string, unknown>) => string;
  /** Largest file kept on the device with the record; no files when unset. */
  maxFileBytes?: number;
  /** Keep the values after saving (a register or score sheet), instead of clearing the form. */
  keepValues?: boolean;
};
