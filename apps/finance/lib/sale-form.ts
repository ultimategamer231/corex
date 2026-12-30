// Everything the form of a quote or invoice needs to start with.
import { rows } from "@corex/product/queries";
import { todayIso } from "@corex/product/format";
import { forInput } from "./amounts";
import { getBusiness } from "./business";
import { loadCategories, loadCounterparties } from "./finance";
import { getSettings } from "./org";
import { loadItems, loadSellingSettings, loadTaxes } from "./selling";
import { numberStyle } from "./show";
import { getSession } from "./session";
import type { FinanceDb } from "./supabase";
import type { SaleValues } from "@/components/selling/sale-form";

export function daysAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** A quantity or percentage for an input: 2.5, or 2,5 where people write it so. */
export const plainNumber = (n: number, country: string) =>
  String(Number(n)).replace(".", numberStyle(country).decimal);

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

export async function loadSaleBasics(db: FinanceDb, keep: { contact?: string; currency?: string }) {
  const [business, settings, selling, contacts, items, taxes, categories, currencies] =
    await Promise.all([
      getBusiness(),
      getSettings(),
      loadSellingSettings(db),
      loadCounterparties(db),
      loadItems(db),
      loadTaxes(db),
      loadCategories(db),
      loadCurrencies(),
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
    },
  };
}
type Basics = Awaited<ReturnType<typeof loadSaleBasics>>;

/** An empty one, for today. */
export function newSale({ today, selling, form }: Basics, contact?: string): SaleValues {
  return {
    contact: form.customers.find((c) => c.id === contact)?.id ?? "",
    currency: form.main,
    date: today,
    until: daysAfter(today, selling.pay_days),
    reference: "",
    included: selling.prices_with_tax,
    notes: "",
    lines: [
      {
        item: null,
        description: "",
        quantity: "1",
        price: "",
        discount: "",
        // With one tax only, that is the one almost everything has.
        tax:
          (form.taxes.filter((t) => t.active).length === 1 &&
            form.taxes.find((t) => t.active)?.id) ||
          null,
        account: null,
        note: "",
      },
    ],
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
          .select(`${HEAD}, until:due_date, lines:sales_lines(${LINES})`)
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
  const basics = await loadSaleBasics(db, { contact: read.contact_id, currency: read.currency });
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
      })),
  };
  return { ...basics, start, status: read.status };
}
