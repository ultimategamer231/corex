// The entries that make one figure of a report (FIN-30), a page at a time from the database.
import { rows } from "@corex/product/queries";
import type { Period } from "@corex/product/report-table";
import { readPage } from "../read-page";
import type { Basis, ReportKind } from "../report-request";
import type { FinanceDb } from "../supabase";
import { words } from "@/words";

const W = words.reports;

/** What the database calls the reports whose figures open. */
export const OPENS: Partial<Record<ReportKind, string>> = {
  profit: "profit",
  balance: "balance",
  cash: "cash",
  owed: "customers",
  owing: "suppliers",
  customers: "sales_customer",
  products: "sales_item",
};

export async function entriesBehind(
  db: FinanceDb,
  kind: ReportKind,
  asked: { id: string | null; period: Period; basis: Basis; part: string | null },
  page: number,
) {
  const report = OPENS[kind];
  if (!report) return null;
  const found = await readPage(page, (from, to) =>
    db
      .rpc(
        "entries_behind",
        {
          p_report: report,
          // The database takes nothing as "without a name"; the types do not know that.
          p_id: asked.id as string,
          p_from: asked.period.from,
          p_to: asked.period.to,
          p_basis: asked.basis,
          ...(asked.part ? { p_part: asked.part } : {}),
        },
        { count: "exact" },
      )
      .order("entry_date", { ascending: false })
      .order("entry_no", { ascending: false })
      .range(from, to),
  );
  const list = found.list.map((e) => ({
    ...e,
    memo: e.memo as string | null,
    contact: e.contact as string | null,
    amount: Number(e.amount),
  }));
  return { ...found, list, sum: Number(found.list[0]?.total ?? 0) };
}

/** What the figure is about: an account, a customer, a product or an invoice. */
export async function nameBehind(
  db: FinanceDb,
  kind: ReportKind,
  id: string | null,
): Promise<string | null> {
  if (kind === "customers" || kind === "products") {
    if (!id) return kind === "customers" ? W.noName : W.noProduct;
    const table = kind === "customers" ? "counterparties" : "items";
    return (
      (await db.from(table).select("name").eq("id", id).maybeSingle().then(rows))?.name ?? null
    );
  }
  if (!id) return null;
  if (kind === "owed") {
    const invoice = await db
      .from("sales_invoices")
      .select("number")
      .eq("id", id)
      .maybeSingle()
      .then(rows);
    return invoice ? `${W.invoice} ${invoice.number ?? ""}`.trim() : W.shopCredit;
  }
  if (kind === "owing") {
    const bill = await db.from("bills").select("number").eq("id", id).maybeSingle().then(rows);
    return bill ? `${W.bill} ${bill.number ?? ""}`.trim() : null;
  }
  const account = await db
    .from("chart_accounts")
    .select("name, key")
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  const names: Record<string, string> = kind === "cash" ? W.cashNames : {};
  return account && (names[account.key ?? ""] ?? account.name);
}
