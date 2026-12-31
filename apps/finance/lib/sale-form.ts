// Everything the form of a quote or invoice needs to start with.
import { rows } from "@corex/product/queries";
import { todayIso } from "@corex/product/format";
import { forInput } from "./amounts";
import { getBusiness } from "./business";
import { loadLabels } from "./labels";
import { loadCategories, loadCounterparties } from "./finance";
import { daysAfter, plainNumber } from "./form-starts";
import { getSettings } from "./org";
import { loadItemsLeft, loadSellingSettings, loadTaxes } from "./selling";
import { getSession } from "./session";
import type { FinanceDb } from "./supabase";
import type { SaleValues } from "@/components/selling/sale-form";

/** The currencies offered in the forms: the main one first. */
export async function loadCurrencies(): Promise<string[]> {
  const [business, { supabase }] = await Promise.all([getBusiness(), getSession()]);
  const used = await supabase
    .from("currencies")
    .select("code")
    .eq("used", true)
    .order("code")
    .then(rows);
  return [...new Set([business.main_currency, ...used.map((c) => c.code)])];
}

export async function loadSaleBasics(
  db: FinanceDb,
  keep: { contact?: string; currency?: string; labels?: (string | null)[] },
) {
  const [business, settings, selling, contacts, items, taxes, categories, currencies, labels] =
    await Promise.all([
      getBusiness(),
      getSettings(),
      loadSellingSettings(db),
      loadCounterparties(db),
      loadItemsLeft(db),
      loadTaxes(db),
      loadCategories(db),
      loadCurrencies(),
      loadLabels(db, keep.labels),
    ]);
  const income = categories.filter((c) => c.type === "income" && c.active);
  return {
    today: todayIso(settings.timezone),
    selling,
    form: {
      customers: contacts
        .filter((c) => c.id === keep.contact || (c.active && c.type !== "vendor"))
        .map(({ id, name }) => ({ id, name })),
      items: items.filter((i) => i.active),
      taxes,
      // What counts when nobody chooses comes first.
      categories: [...income]
        .sort((a, b) => Number(b.key === "sales") - Number(a.key === "sales"))
        .map(({ id, name }) => ({ id, name })),
      currencies: [...new Set([...currencies, ...(keep.currency ? [keep.currency] : [])])],
      main: business.main_currency,
      country: business.country,
      rounding: selling.tax_rounding,
      labels,
    },
  };
}
const HEAD =
  "status, contact_id, currency, issue_date, reference, tax_included, notes, revision" as const;
const LINES =
  "line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id, account_id" as const;

/** One that is not finished yet; null when it is gone or finished. */
export async function loadDraft(db: FinanceDb, kind: "invoice" | "quote", id: string) {
  const sale = await loadSale(db, kind, id);
  return sale?.status === "draft" ? sale : null;
}

/** A quote or invoice as it is typed in the form. */
export async function loadSale(db: FinanceDb, kind: "invoice" | "quote", id: string) {
  const read =
    kind === "invoice"
      ? await db
          .from("sales_invoices")
          .select(`${HEAD}, until:due_date, lines:sales_lines(${LINES}, project_id, branch_id)`)
          .eq("id", id)
          .maybeSingle()
          .then(rows)
      : await db
          .from("quotes")
          .select(`${HEAD}, until:valid_until, lines:quote_lines(${LINES})`)
          .eq("id", id)
          .maybeSingle()
          .then(rows);
  if (!read) return null;
  const label = (l: object) => ({
    project: "project_id" in l ? (l.project_id as string | null) : null,
    branch: "branch_id" in l ? (l.branch_id as string | null) : null,
  });
  const basics = await loadSaleBasics(db, {
    contact: read.contact_id,
    currency: read.currency,
    labels: read.lines.map(label).flatMap((l) => [l.project, l.branch]),
  });
  const { country } = basics.form;
  const date = read.issue_date ?? basics.today;
  const plain = (n: number) => plainNumber(n, country);
  const start: SaleValues = {
    contact: read.contact_id,
    currency: read.currency,
    date,
    until: read.until ?? daysAfter(date, basics.selling.pay_days),
    reference: read.reference ?? "",
    included: read.tax_included,
    notes: read.notes ?? "",
    revision: read.revision,
    lines: read.lines
      .sort((a, b) => a.line_no - b.line_no)
      .map((l) => ({
        item: l.item_id,
        description: l.description,
        quantity: plain(l.quantity),
        price: forInput(l.unit_price_minor, read.currency, country),
        discount: Number(l.discount_percent) ? plain(l.discount_percent) : "",
        tax: l.tax_id,
        account: l.account_id,
        note: l.note ?? "",
        ...label(l),
      })),
  };
  return { ...basics, start, status: read.status };
}
