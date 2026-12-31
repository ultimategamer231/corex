// Purchase orders: one as a document, and what its form starts with (FIN-106).
import { rows } from "@corex/product/queries";
import type { OrderValues } from "@/components/stock/order-form";
import { forInput } from "./amounts";
import type { BillBasics } from "./form-starts";
import { plainNumber } from "./form-starts";
import { fullName } from "./invoice-name";
import { loadLook } from "./look";
import type { OrderDoc, PaperData } from "./document";
import type { Item } from "./selling";
import type { TypedLine } from "./sale-schema";
import { type Goods, isLow } from "./stock";
import type { FinanceDb } from "./supabase";

/** Orders have one prefix, which no customer ever sees. */
export const orderName = (number: number | null) =>
  number === null ? null : fullName("PO-", number);

export async function loadOrder(db: FinanceDb, id: string) {
  const order = await db
    .from("purchase_orders")
    .select(
      "id, number, contact_id, currency, status, order_date, expected_on, notes, tax_included, total_minor, tax_minor, paper, end_reason, revision, counterparties(name, address, phone, email, tax_number), order_lines(id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id, tax_name, tax_percent, amount_minor, tax_minor, account_id, project_id, branch_id)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  return order && { ...order, lines: order.order_lines.sort((a, b) => a.line_no - b.line_no) };
}
export type Order = NonNullable<Awaited<ReturnType<typeof loadOrder>>>;

/** The letterhead of a draft; one with a number keeps its own. */
async function paperNow(db: FinanceDb, order: Order): Promise<PaperData> {
  const [look, settings] = await Promise.all([
    loadLook(db),
    db
      .from("settings")
      .select("org_name, address, phone, email, letterhead_text, logo_path")
      .maybeSingle()
      .then(rows),
  ]);
  return {
    seller: {
      name: settings?.org_name ?? "",
      address: settings?.address ?? null,
      phone: settings?.phone ?? null,
      email: settings?.email ?? null,
      tagline: settings?.letterhead_text ?? null,
      logo: settings?.logo_path ?? null,
      tax_number: look.tax_number,
    },
    buyer: order.counterparties ?? {
      name: "",
      address: null,
      phone: null,
      email: null,
      tax_number: null,
    },
    look,
    pay: [],
  };
}

/** The order as it goes to the supplier. */
export async function orderDoc(db: FinanceDb, order: Order, country: string): Promise<OrderDoc> {
  const taxes = new Map<string, { name: string; percent: number; on: number; tax: number }>();
  for (const l of order.lines) {
    if (!l.tax_name) continue;
    const key = `${l.tax_name} ${l.tax_percent}`;
    const t = taxes.get(key) ?? { name: l.tax_name, percent: Number(l.tax_percent), on: 0, tax: 0 };
    taxes.set(key, { ...t, on: t.on + l.amount_minor, tax: t.tax + l.tax_minor });
  }
  return {
    kind: "order",
    id: order.id,
    country,
    contact: order.contact_id,
    paper: (order.paper as PaperData | null) ?? (await paperNow(db, order)),
    number: orderName(order.number),
    status: order.status as OrderDoc["status"],
    end_reason: order.end_reason,
    date: order.order_date ?? "",
    due: order.expected_on,
    notes: order.notes,
    currency: order.currency,
    tax_included: order.tax_included,
    total: order.total_minor,
    tax: order.tax_minor,
    lines: order.lines.map((l) => ({
      description: l.description,
      note: l.note,
      quantity: Number(l.quantity),
      price: l.unit_price_minor,
      discount: Number(l.discount_percent),
      tax_name: l.tax_name,
      tax_percent: l.tax_percent === null ? null : Number(l.tax_percent),
      amount: l.amount_minor + (order.tax_included ? l.tax_minor : 0),
    })),
    taxes: [...taxes.values()],
  };
}

const EMPTY: TypedLine = {
  item: null,
  description: "",
  quantity: "1",
  price: "",
  discount: "",
  tax: null,
  account: null,
  note: "",
};

export const newOrder = ({ today, form }: BillBasics, contact = ""): OrderValues => ({
  contact: form.suppliers.some((s) => s.id === contact) ? contact : "",
  currency: form.main,
  date: today,
  expected: "",
  included: false,
  notes: "",
  lines: [EMPTY],
});

/** One that has no number yet, as it is typed in the form. */
export function orderValues(order: Order, { today, form }: BillBasics): OrderValues {
  return {
    contact: order.contact_id,
    currency: order.currency,
    date: order.order_date ?? today,
    expected: order.expected_on ?? "",
    included: order.tax_included,
    notes: order.notes ?? "",
    revision: order.revision,
    lines: order.lines.map((l) => ({
      item: l.item_id,
      description: l.description,
      quantity: plainNumber(l.quantity, form.country),
      price: forInput(l.unit_price_minor, order.currency, form.country),
      discount: Number(l.discount_percent) ? plainNumber(l.discount_percent, form.country) : "",
      tax: l.tax_id,
      account: l.account_id,
      note: l.note ?? "",
      project: l.project_id,
      branch: l.branch_id,
      counted: form.items.some((i) => i.id === l.item_id && i.tracked),
    })),
  };
}

type Price = { item_id: string; price_minor: number; tax_id: string | null; contact_id: string };

/**
 * What is low, up to twice the number at which it is low, less what is on its way; at the price of
 * the last bill. With one supplier for all of it, that one is chosen.
 */
export function lowOrder(
  basics: BillBasics,
  goods: Goods[],
  items: Item[],
  prices: Price[],
): OrderValues {
  const { form } = basics;
  const start = newOrder(basics);
  const lines = goods.filter(isLow).flatMap((g): TypedLine[] => {
    const item = items.find((i) => i.id === g.id);
    const need = 2 * (g.low ?? 0) - g.quantity - g.coming;
    if (!item || need <= 0) return [];
    const price = prices.find((p) => p.item_id === g.id);
    return [
      {
        ...EMPTY,
        item: g.id,
        description: g.name,
        quantity: String(Math.max(1, Math.ceil(need))),
        price: price ? forInput(price.price_minor, form.main, form.country) : "",
        tax: price?.tax_id ?? item.tax_id,
        counted: true,
      },
    ];
  });
  const from = new Set(
    lines.map((l) => prices.find((p) => p.item_id === l.item)?.contact_id ?? ""),
  );
  const [only = ""] = from.size === 1 ? [...from] : [];
  return {
    ...start,
    contact: form.suppliers.some((s) => s.id === only) ? only : "",
    lines: lines.length > 0 ? lines : start.lines,
  };
}
