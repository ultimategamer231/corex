// Saves one entry, from the form and from the offline outbox alike (SPEC.md 10): both
// come with the id made when the form was opened, so a second try saves nothing new.
import { toMinor } from "./finance";
import { rateArgs } from "./rates";
import type { entrySchema } from "./schemas";
import type { FinanceDb } from "./supabase";
import type { z } from "zod";

type Entry = z.output<typeof entrySchema>;

export function saveEntry(db: FinanceDb, d: Entry, currency: string, fileId: string | null) {
  const amount = toMinor(d.amount, currency);
  const same = {
    p_id: d.id,
    p_date: d.date,
    p_account_id: d.account_id,
    p_amount_minor: amount,
    p_memo: d.memo ?? undefined,
    ...rateArgs(d),
  };
  return d.type === "transfer"
    ? db.rpc("move_money", { ...same, p_to_account_id: d.to_account_id ?? "" })
    : db.rpc("record_money", {
        ...same,
        p_kind: d.type === "income" ? "in" : "out",
        p_parts: [{ account: d.category_id ?? "", amount }],
        p_contact_id: d.counterparty_id || undefined,
        p_file_ids: fileId ? [fileId] : undefined,
      });
}
