// Everything the form of a bill needs to start with.
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import type { BillValues } from "@/components/buying/bill-form";
import { forInput } from "./amounts";
import { getBusiness } from "./business";
import { type Bill, billName, loadBuyingCategories } from "./buying";
import { maxReceiptBytes } from "./files";
import { loadCounterparties } from "./finance";
import { loadLabels } from "./labels";
import { daysAfter, plainNumber } from "./form-starts";
import { getSettings } from "./org";
import { loadCurrencies } from "./sale-form";
import { loadItems, loadSellingSettings, loadTaxes } from "./selling";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";

/** What a draft has already, so its form still offers it. */
type Kept = Pick<Bill, "id" | "contact_id" | "currency"> & {
  lines: Pick<Bill["lines"][number], "account_id" | "project_id" | "branch_id">[];
};

export async function loadBillBasics(
  db: FinanceDb,
  { office, show, keep }: { office: boolean; show: Show; keep?: Kept },
) {
  const today = todayIso((await getSettings()).timezone);
  const [business, selling, contacts, items, taxes, categories, currencies, labels, goods] =
    await Promise.all([
      getBusiness(),
      loadSellingSettings(db),
      loadCounterparties(db),
      loadItems(db),
      loadTaxes(db),
      loadBuyingCategories(
        db,
        office,
        keep?.lines.map((l) => l.account_id),
      ),
      loadCurrencies(),
      loadLabels(
        db,
        keep?.lines.flatMap((l) => [l.project_id, l.branch_id]),
        { costs: true },
      ),
      db
        .from("bills")
        .select("id, number, bill_date, total_minor, currency, counterparties(name)")
        .neq("status", "void")
        .gte("bill_date", daysAfter(today, -183))
        .order("bill_date", { ascending: false })
        .order("id")
        .limit(100)
        .then(rows),
    ]);
  return {
    today,
    form: {
      suppliers: contacts
        .filter((c) => c.id === keep?.contact_id || (c.active && c.type !== "customer"))
        .map(({ id, name }) => ({ id, name })),
      items: items.filter((i) => i.active),
      taxes,
      categories,
      currencies: [...new Set([...currencies, ...(keep ? [keep.currency] : [])])],
      main: business.main_currency,
      country: business.country,
      rounding: selling.tax_rounding,
      labels,
      goods: goods
        .filter((g) => g.id !== keep?.id)
        .map((g) => ({
          id: g.id,
          name: [
            g.counterparties?.name,
            billName(g.number),
            show.money(g.total_minor, g.currency),
          ].join(", "),
        })),
      maxMb: maxReceiptBytes() / 1_000_000,
    },
  };
}
type Basics = Awaited<ReturnType<typeof loadBillBasics>>;

/** A bill for goods that came already: their quantities stand, the price is that of the order. */
export async function billOfDelivery(
  db: FinanceDb,
  id: string,
  { today, form }: Basics,
): Promise<BillValues | null> {
  const delivery = await db
    .from("deliveries")
    .select(
      "id, contact_id, currency, status, delivery_lines(id, line_no, item_id, description, quantity, unit_price_minor, discount_percent, bill_id, order_lines(tax_id, account_id, note, project_id, branch_id))",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!delivery || delivery.status === "void") return null;
  const { country } = form;
  const lines = delivery.delivery_lines
    .filter((l) => l.bill_id === null)
    .sort((a, b) => a.line_no - b.line_no);
  if (lines.length === 0) return null;
  return {
    contact: delivery.contact_id,
    currency: delivery.currency,
    number: "",
    date: today,
    until: "",
    // The prices of a delivery are kept without tax.
    included: false,
    notes: "",
    goods: "",
    lines: lines.map((l) => ({
      item: l.item_id,
      description: l.description,
      quantity: plainNumber(l.quantity, country),
      price: forInput(l.unit_price_minor, delivery.currency, country),
      discount: Number(l.discount_percent) ? plainNumber(l.discount_percent, country) : "",
      tax: l.order_lines?.tax_id ?? null,
      account: l.order_lines?.account_id ?? null,
      note: l.order_lines?.note ?? "",
      project: l.order_lines?.project_id ?? null,
      branch: l.order_lines?.branch_id ?? null,
      delivery: l.id,
      counted: form.items.some((i) => i.id === l.item_id && i.tracked),
    })),
  };
}

/** One that is not in the books yet, as it is typed in the form. */
export function billValues(bill: Bill, { today, form }: Basics): BillValues {
  const { country } = form;
  return {
    contact: bill.contact_id,
    currency: bill.currency,
    number: bill.number ?? "",
    date: bill.bill_date ?? today,
    until: bill.due_date ?? "",
    included: bill.tax_included,
    notes: bill.notes ?? "",
    goods: bill.goods_bill_id ?? "",
    revision: bill.revision,
    lines: bill.lines.map((l) => ({
      item: l.item_id,
      description: l.description,
      quantity: plainNumber(l.quantity, country),
      price: forInput(l.unit_price_minor, bill.currency, country),
      discount: Number(l.discount_percent) ? plainNumber(l.discount_percent, country) : "",
      tax: l.tax_id,
      account: l.account_id,
      note: l.note ?? "",
      taxAmount: l.tax_typed ? forInput(l.tax_minor, bill.currency, country) : "",
      claim:
        Number(l.claim_percent) === Number(form.taxes.find((t) => t.id === l.tax_id)?.claim ?? 100)
          ? ""
          : plainNumber(l.claim_percent, country),
      project: l.project_id,
      branch: l.branch_id,
      delivery: l.delivery_line_id,
      counted: form.items.some((i) => i.id === l.item_id && i.tracked),
    })),
  };
}
