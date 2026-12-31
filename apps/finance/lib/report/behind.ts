// The entries that make one figure of a report (FIN-30), a page at a time from the database.
import { rows } from "@corex/product/queries";
import { readPage } from "../read-page";
import { isPlaces, type ReportKind, resultWords } from "../report-request";
import { type BehindRequest, OPENS } from "./behind-request";
import type { FinanceDb } from "../supabase";
import { NO_PLACE, placeName } from "./places";
import { words } from "@/words";

const W = words.reports;

export async function entriesBehind(
  db: FinanceDb,
  kind: ReportKind,
  asked: BehindRequest,
  page: number,
) {
  const report = OPENS[kind];
  if (!report && !isPlaces(kind)) return null;
  const found = await readPage(page, (from, to) =>
    (isPlaces(kind)
      ? db.rpc(
          "entries_of_place",
          {
            p_by: kind === "projects" ? "project" : "branch",
            p_place: (asked.place === NO_PLACE ? null : asked.place) as string,
            p_account_id: asked.id as string,
            p_from: asked.period.from,
            p_to: asked.period.to,
            p_basis: asked.basis,
          },
          { count: "exact" },
        )
      : db.rpc(
          "entries_behind",
          {
            p_report: report ?? "",
            // The database takes nothing as "without a name"; the types do not know that.
            p_id: asked.id as string,
            p_from: asked.period.from,
            p_to: asked.period.to,
            p_basis: asked.basis,
            ...(asked.part ? { p_part: asked.part } : {}),
          },
          { count: "exact" },
        )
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
  { id, place }: Pick<BehindRequest, "id" | "place">,
  organization: string,
): Promise<string | null> {
  if (isPlaces(kind)) {
    const [name, account] = await Promise.all([
      placeName(db, kind, place ?? NO_PLACE),
      id
        ? db.from("chart_accounts").select("name").eq("id", id).maybeSingle().then(rows)
        : { name: resultWords(organization).good },
    ]);
    return name && account && `${name}: ${account.name}`;
  }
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
