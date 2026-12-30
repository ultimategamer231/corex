// A draft that two people changed (FIN-41): the one that was saved second is kept as it was
// typed, stands beside the draft and can be opened in the form.
import { rows } from "@corex/product/queries";
import { z } from "zod";
import { must } from "./action";
import type { BillInput } from "./bill-schema";
import { momentText } from "./closing";
import { lineSchema, type Sale } from "./sale-schema";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";

export type DraftKind = "invoice" | "quote" | "bill";
const typedSchema = z.object({
  contact: z.uuid(),
  currency: z.string(),
  date: z.string(),
  until: z.string(),
  included: z.boolean(),
  notes: z.string(),
  lines: z.array(lineSchema),
  /** Of a quote or an invoice. */
  reference: z.string().default(""),
  /** Of a bill: its number, the goods it belongs to, and photos that were added. */
  number: z.string().default(""),
  goods: z.string().default(""),
  photos: z.array(z.uuid()).default([]),
});
export type Typed = z.output<typeof typedSchema>;

/** The database says that somebody else saved this draft since the form was opened. */
export const wasChanged = (error: { details?: string | null } | null) =>
  error?.details === "changed";

export async function keepVersion(
  db: FinanceDb,
  kind: DraftKind,
  d: Sale | BillInput,
  contact: string,
  photos: string[] = [],
) {
  const typed: Typed = {
    contact,
    currency: d.currency,
    date: d.date,
    until: d.until ?? "",
    included: d.tax_included,
    notes: d.notes ?? "",
    lines: d.lines,
    reference: "reference" in d ? (d.reference ?? "") : "",
    number: "number" in d ? (d.number ?? "") : "",
    goods: "goods" in d ? (d.goods ?? "") : "",
    photos,
  };
  const { error } = await db.rpc("keep_draft_version", {
    p_id: d.version ?? crypto.randomUUID(),
    p_kind: kind,
    p_draft_id: d.id,
    p_typed: typed,
  });
  must({ data: true, error });
}

/** The version that was opened in the form is the draft now. */
export async function settleVersion(db: FinanceDb, id: string | undefined) {
  if (!id) return;
  const { error } = await db.rpc("settle_draft_version", { p_id: id });
  must({ data: true, error });
}

export async function loadVersions(db: FinanceDb, draft: string, show: Show) {
  const list = await db
    .from("draft_versions")
    .select("id, made_name, created_at, typed")
    .eq("draft_id", draft)
    .is("settled_at", null)
    .order("created_at")
    .order("id")
    .limit(10)
    .then(rows);
  return Promise.all(
    list.flatMap((v) => {
      const typed = typedSchema.safeParse(v.typed);
      return typed.success
        ? [
            momentText(v.created_at, show).then((at) => ({
              id: v.id,
              name: v.made_name,
              at,
              typed: typed.data,
            })),
          ]
        : [];
    }),
  );
}
