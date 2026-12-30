import { rows, selectAll } from "@corex/product/queries";
import { ActionError } from "@/lib/action";
import { forInput } from "./amounts";
import type { FinanceDb } from "./supabase";
import type { LineRow } from "./starting";
import type { ReadAccount } from "./starting-files";

/** The chart for the form: customers and suppliers come from their documents instead. */
export async function loadStartingAccounts(db: FinanceDb) {
  const all: ReadAccount[] = await selectAll((from, to) =>
    db
      .from("chart_accounts")
      .select("id, code, name, key, currency")
      .eq("active", true)
      .order("code")
      .order("id")
      .range(from, to),
  );
  const customers = all.find((a) => a.key === "customers")?.id;
  const suppliers = all.find((a) => a.key === "suppliers")?.id;
  if (!customers || !suppliers) throw new ActionError("No account for customers or suppliers");
  const offered = all.filter((a) => a.key !== "customers" && a.key !== "suppliers");
  return { all, offered, customers, suppliers, opening: offered.find((a) => a.key === "opening") };
}

/** The starting balances in the books, if there are any. */
export async function loadStart(db: FinanceDb) {
  return db
    .from("starting_balances")
    .select("id, entry_id")
    .is("taken_back_at", null)
    .maybeSingle()
    .then(rows);
}

/** What cash boxes and banks already started with: it is entered here too, and counted once. */
export async function knownStart(
  db: FinanceDb,
  c: { main: string; country: string },
): Promise<LineRow[]> {
  const lines = await selectAll((from, to) =>
    db
      .from("journal_lines")
      .select(
        "entry_id, line_no, account_id, currency, debit_minor, credit_minor, base_debit_minor, base_credit_minor, journal_entries!inner(source_kind, kind), chart_accounts!inner(key)",
      )
      .eq("journal_entries.source_kind", "money_account")
      .eq("journal_entries.kind", "opening")
      .order("entry_id")
      .order("line_no")
      .range(from, to),
  );
  return lines
    .filter((l) => l.chart_accounts.key !== "opening")
    .map((l) => ({
      key: `known-${l.entry_id}-${l.line_no}`,
      account: l.account_id,
      currency: l.currency,
      debit: l.debit_minor > 0 ? forInput(l.debit_minor, l.currency, c.country) : "",
      credit: l.credit_minor > 0 ? forInput(l.credit_minor, l.currency, c.country) : "",
      worth:
        l.currency === c.main
          ? ""
          : forInput(l.base_debit_minor + l.base_credit_minor, c.main, c.country),
    }));
}
