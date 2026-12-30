// Changing a customer, supplier or item that somebody else may have changed meanwhile (FIN-41).
import type { Json } from "@corex/db/types/finance";
import { z } from "zod";
import { must } from "./action";
import type { FinanceDb } from "./supabase";

/** Saves what changed. It answers what comes behind the address: the fields that ask a person. */
export async function changeRecord(
  db: FinanceDb,
  record: "contact" | "item",
  id: string,
  was: Record<string, Json>,
  now: Record<string, Json>,
): Promise<string> {
  const kept = must(
    await db.rpc("change_record", { p_record: record, p_id: id, p_was: was, p_new: now }),
  );
  const fields = z.array(z.string()).parse(kept);
  return fields.length > 0 ? `&kept=${fields.join(".")}` : "";
}
