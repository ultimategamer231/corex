import { rows } from "@corex/product/queries";
import { todayIso } from "@corex/product/format";
import type { MoneyPlace } from "@/components/money/fields";
import type { Choice } from "@/components/money/options";
import { forInput } from "./amounts";
import { getBusiness } from "./business";
import { maxReceiptBytes } from "./files";
import { loadLabels } from "./labels";
import { loadAccounts, loadCategories, loadCounterparties, loadStaffMoney } from "./finance";
import { getSettings } from "./org";
import { loadTaxes } from "./selling";
import type { FinanceDb } from "./supabase";
import { words } from "@/words";

/** Where money can come from or go to. Money with staff only where it makes sense (FIN-72). */
export async function loadPlaces(db: FinanceDb, staff: boolean): Promise<MoneyPlace[]> {
  const [own, held] = await Promise.all([loadAccounts(db), staff ? loadStaffMoney(db) : []]);
  return [
    ...own
      .filter((a) => a.active)
      .map(({ id, name, currency, type }) => ({ id, name, currency, type, staff: false })),
    ...held.map((h) => ({
      id: h.id,
      name: h.person,
      currency: h.currency,
      type: "staff",
      staff: true,
    })),
  ];
}

/** The box this person used last, so most people never have to choose it. */
export async function usualPlace(db: FinanceDb, userId: string, places: MoneyPlace[]) {
  const last = rows(
    await db
      .from("money_entries")
      .select("account_id")
      .eq("created_by", userId)
      .eq("for_kind", "direct")
      .order("created_at", { ascending: false })
      .limit(1),
  );
  const own = places.filter((p) => !p.staff);
  return own.find((p) => p.id === last[0]?.account_id)?.id ?? own[0]?.id ?? "";
}

export async function loadFormBasics() {
  const [business, settings] = await Promise.all([getBusiness(), getSettings()]);
  return {
    main: business.main_currency,
    country: business.country,
    today: todayIso(settings.timezone),
  };
}

/**
 * What money can also be for: money of the owner, a loan, something the business keeps. It is
 * neither earned nor spent, and only the office sees it.
 */
async function loadOtherPlaces(db: FinanceDb) {
  const data = rows(
    await db
      .from("chart_accounts")
      .select("id, name, key, active")
      .in("type", ["asset", "liability", "equity"])
      .in("section", ["keep", "other", "loans", "owner"])
      .order("code"),
  );
  const own = ["value_lost_so_far", "opening", "kept_profit"];
  return data.filter((c) => !own.includes(c.key ?? ""));
}

export async function loadMoneyChoices(db: FinanceDb, kind: "in" | "out", keep: string[] = []) {
  const [categories, others, contacts, taxes, labels] = await Promise.all([
    loadCategories(db),
    loadOtherPlaces(db),
    loadCounterparties(db),
    loadTaxes(db),
    loadLabels(db, keep, { costs: kind === "out" }),
  ]);
  const wanted = kind === "in" ? "income" : "cost";
  return {
    categories: categories
      .filter((c) => c.type === wanted && (c.active || keep.includes(c.id)))
      .map(({ id, name }): Choice => ({ id, name }))
      .concat(
        others
          .filter((c) => c.active || keep.includes(c.id))
          .map(({ id, name }) => ({ id, name, group: words.money.notEarned })),
      ),
    people: contacts
      .filter(
        (c) =>
          keep.includes(c.id) || (c.active && c.type !== (kind === "in" ? "vendor" : "customer")),
      )
      .map(({ id, name }): Choice => ({ id, name })),
    taxes: taxes.filter((t) => t.active || keep.includes(t.id)),
    maxMb: maxReceiptBytes() / 1_000_000,
    labels,
  };
}

/** One entry with everything its page and its correction need. */
export async function loadEntry(db: FinanceDb, id: string) {
  const [entry, next] = await Promise.all([
    db
      .from("money_entries")
      .select(
        "id, kind, for_kind, entry_date, account_id, to_account_id, amount_minor, currency, rate, rate_divides, base_minor, to_amount_minor, to_currency, fee_minor, contact_id, memo, reference, status, void_reason, voided_at, replaces_id, account:accounts!money_entries_account_id_fkey(name), to_account:accounts!money_entries_to_account_id_fkey(name), money_entry_parts(line_no, account_id, amount_minor, tax_id, tax_name, tax_percent, tax_minor, cost_tax_minor, project_id, branch_id, chart_accounts(name, type)), tax_payments(return_id), counterparties(name), money_files(file_id), sales_payments(allocations(invoice_id))",
      )
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    db.from("money_entries").select("id").eq("replaces_id", id).maybeSingle().then(rows),
  ]);
  if (!entry) return null;
  return {
    ...entry,
    kind: entry.kind as "in" | "out" | "transfer",
    parts: entry.money_entry_parts.sort((a, b) => a.line_no - b.line_no),
    invoiceId: entry.sales_payments?.allocations[0]?.invoice_id,
    replacedBy: next?.id,
  };
}
export type EntryDetails = NonNullable<Awaited<ReturnType<typeof loadEntry>>>;

export const typed = (minor: number | null, currency: string | null, country: string) =>
  minor === null || currency === null ? "" : forInput(Number(minor), currency, country);
