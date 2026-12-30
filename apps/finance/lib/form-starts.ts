// An empty quote, invoice or bill for a form. The same on the server and on a device without
// internet, so nothing here may need the server.
import type { BillValues } from "@/components/buying/bill-form";
import type { SaleValues } from "@/components/selling/sale-form";
import type { loadBillBasics } from "./bill-form";
import type { loadSaleBasics } from "./sale-form";
import { numberStyle } from "./show";

export type SaleBasics = Awaited<ReturnType<typeof loadSaleBasics>>;
export type BillBasics = Awaited<ReturnType<typeof loadBillBasics>>;

export function daysAfter(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** A quantity or percentage for an input: 2.5, or 2,5 where people write it so. */
export const plainNumber = (n: number, country: string) =>
  String(Number(n)).replace(".", numberStyle(country).decimal);

/** An empty one, for today. */
export function newSale(
  {
    today,
    selling,
    form,
  }: Pick<SaleBasics, "today" | "form"> & {
    selling: Pick<SaleBasics["selling"], "pay_days" | "prices_with_tax">;
  },
  contact?: string,
): SaleValues {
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

export function newBill({ today, form }: BillBasics, contact?: string): BillValues {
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
