// Everything the form of a bill needs to start with.
import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import type { BillValues } from "@/components/buying/bill-form";
import { forInput } from "./amounts";
import { getBusiness } from "./business";
import { type Bill, billName, loadBuyingCategories } from "./buying";
import { maxReceiptBytes } from "./files";
import { loadCounterparties } from "./finance";
import { getSettings } from "./org";
import { daysAfter, loadCurrencies, plainNumber } from "./sale-form";
import { loadItems, loadSellingSettings, loadTaxes } from "./selling";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";

export async function loadBillBasics(
  db: FinanceDb,
  { office, show, keep }: { office: boolean; show: Show; keep?: Bill },
) {
  const today = todayIso((await getSettings()).timezone);
  const [business, selling, contacts, items, taxes, categories, currencies, goods] =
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

export function newBill({ today, form }: Basics, contact?: string): BillValues {
  return {
    contact: form.suppliers.find((c) => c.id === contact)?.id ?? "",
    currency: form.main,
    number: "",
    date: today,
    until: "",
    included: false,
    notes: "",
    goods: "",
    lines: [
      {
        item: null,
        description: "",
        quantity: "1",
        price: "",
        discount: "",
        tax: null,
        account: null,
        note: "",
      },
    ],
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
    })),
  };
}
