import { z } from "zod";

const draft = z.object({ text: z.string().max(1000).catch("") });

export type QrDraft = z.infer<typeof draft>;

/** Saved work, also from an older version, made fit for the form. */
export function qrDraft(saved: unknown): QrDraft {
  const found = draft.safeParse(saved);
  return found.success ? found.data : { text: "" };
}
