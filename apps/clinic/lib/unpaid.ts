import { selectAll } from "@corex/product/queries";
import type { ClinicDb } from "./supabase";

/** Bills with something still to pay, the oldest first. Empty for who may not see money. */
export const unpaidBills = (db: ClinicDb) =>
  selectAll((from, to) =>
    db.rpc("unpaid_bills").order("issue_date").order("invoice_id").range(from, to),
  );
