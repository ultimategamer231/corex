// Turns what somebody typed on a device without internet into the work it sends: the same checks
// and the same amounts as the server actions (lib/typed.ts, lib/sale-schema.ts). The amounts are
// fixed here, so what the person saw is what arrives (FIN-38).
import { type PriceLine, priceLines, type Rounding } from "@corex/core/pricing";
import { fieldErrorsOf } from "@corex/product/errors";
import { formObject } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import type { z } from "zod";
import { words } from "@/words";
import { countAmounts, countSchema } from "../bank/count";
import { billSchema } from "../bill-schema";
import { contactSchema } from "../contact-schema";
import type { InvoiceDoc, PaperData, QuoteDoc } from "../document";
import { timeText } from "../hours";
import { hoursData, hoursSchema } from "../hours-schema";
import { rateArgs, type RateInput } from "../rates";
import { RECEIPT_FIELDS } from "../receipts";
import { linesFor, paymentSchema, type Sale, saleSchema } from "../sale-schema";
import { entrySchema } from "../schemas";
import { countedOf, countSchema as stockSchema } from "../stock-schema";
import { rateOn, type Tax } from "../tax-rates";
import { entryAmounts, FieldError, fieldState, paymentAmounts } from "../typed";
import type { ListContact, Lists } from "./lists";
import { photoPiece, type WorkKind } from "./work";

const E = words.device.errors;

/** What the lists of this device show about a piece of work. */
export type About = {
  /** Of whom, from whom or for whom. */
  who?: string;
  total?: number;
  currency?: string;
  /** For money: "in" or "out". For a bill, quote or invoice: whether it is finished. */
  side?: "in" | "out";
  finish?: boolean;
  /** For hours: "7 h 30 min". */
  time?: string;
  /** What it changes in the profit: the category, and the amount in this currency (cost above zero). */
  profit?: [account: string, amount: number][];
  /** The cash box or bank it moves money in, with a sign. */
  place?: string;
  moves?: number;
};
export type NewWork = {
  id: string;
  kind: WorkKind;
  data: Record<string, unknown>;
  about: About;
  /** A finished quote or invoice as the customer gets it; the number comes when it is kept. */
  doc?: InvoiceDoc | QuoteDoc;
};
export type Written = { work: NewWork[]; photos: File[] };

const rateIn = (d: RateInput) => {
  const { p_rate, p_rate_divides } = rateArgs(d);
  return p_rate === undefined ? {} : { rate: p_rate, divides: p_rate_divides };
};
const PHOTOS: readonly string[] = photoPiece.shape.type.options;
const photosIn = (form: FormData, maxMb: number) =>
  RECEIPT_FIELDS.flatMap((name) => {
    const file = form.get(name);
    if (!(file instanceof File) || file.size === 0) return [];
    if (file.size > maxMb * 1_000_000 || !PHOTOS.includes(file.type))
      throw new FieldError(name, E.photo(maxMb));
    return [file];
  });

/** What somebody pays for something themselves: the tax they get back is no cost. */
function costOf(whole: number, tax: Tax | undefined, taxAmount: number) {
  const back = Math.round((taxAmount * Number(tax?.claim ?? 100)) / 100);
  return whole - (tax ? back : 0);
}

/** Somebody who was typed in the form gets into the list first, unless the name is there. */
function contactIn(
  lists: Lists,
  { id, name, type }: { id: string; name: string | null; type: "customer" | "vendor" },
): { contact: ListContact | null; first: NewWork[] } {
  if (id !== "new") return { contact: lists.contacts.find((c) => c.id === id) ?? null, first: [] };
  const typed = name ?? "";
  const known = lists.contacts.find((c) => c.name.toLowerCase() === typed.toLowerCase());
  if (known) return { contact: known, first: [] };
  const made: ListContact = {
    id: crypto.randomUUID(),
    name: typed,
    type,
    phone: null,
    email: null,
    address: null,
    tax_number: null,
  };
  return {
    contact: made,
    first: [{ id: made.id, kind: "contact", data: { name: typed, type }, about: { who: typed } }],
  };
}

function priced(
  d: Pick<Sale, "date" | "tax_included">,
  lines: ReturnType<typeof linesFor> & { lines: unknown[] },
  lists: Lists,
  rounding: Rounding,
) {
  const read = lines.lines as {
    description: string;
    quantity: string;
    price: number;
    discount: string;
    tax: string | null;
    note: string | null;
    tax_amount?: number;
  }[];
  const forPricing = read.map((l): PriceLine => ({
    quantity: l.quantity,
    price: l.price,
    discount: l.discount,
    tax: rateOn(
      lists.taxes.find((t) => t.id === l.tax),
      d.date,
    ),
    taxGiven: l.tax_amount ?? null,
  }));
  const sums = priceLines(forPricing, d.tax_included, rounding);
  return {
    sums,
    shown: read.map((l, i) => {
      const tax = forPricing[i]?.tax ?? null;
      return {
        description: l.description,
        note: l.note,
        quantity: Number(l.quantity),
        price: l.price,
        discount: Number(l.discount),
        tax_name: tax?.name ?? null,
        tax_percent: tax ? Number(tax.percent) : null,
        amount: sums.lines[i]?.shown ?? 0,
      };
    }),
  };
}

function sale(kind: "quote" | "invoice", d: Sale, lists: Lists): NewWork[] {
  const { selling } = lists;
  if (!selling) throw new FieldError("form", E.notHere);
  const read = linesFor(d.lines, d.currency, lists.country);
  if ("wrong" in read) throw new FieldError("lines", read.wrong);
  const finish = d.then === "finish";
  if (finish && read.lines.length === 0) throw new FieldError("lines", words.selling.errors.lines);
  const { contact, first } = contactIn(lists, {
    id: d.party_id,
    name: d.party_name,
    type: "customer",
  });
  if (!contact) throw new FieldError("party_id", words.selling.errors.customer);
  const { sums, shown } = priced(d, read, lists, selling.settings.tax_rounding);
  const paper: PaperData = { ...selling.paper, buyer: contact };
  const shared = {
    id: d.id,
    country: lists.country,
    contact: contact.id,
    paper,
    currency: d.currency,
    tax_included: d.tax_included,
    total: sums.total,
    tax: sums.tax,
    lines: shown,
    taxes: sums.taxes.map((t) => ({ ...t, percent: Number(t.percent) })),
    number: null,
    date: d.date,
    due: d.until,
    reference: d.reference,
    notes: d.notes,
  };
  const doc: InvoiceDoc | QuoteDoc =
    kind === "quote"
      ? { ...shared, kind, status: finish ? "sent" : "draft" }
      : {
          ...shared,
          kind,
          status: finish ? "issued" : "draft",
          void_reason: null,
          paid: 0,
          credited: 0,
          open: sums.total,
          settled: [],
          mark: null,
        };
  const data = {
    contact: contact.id,
    currency: d.currency,
    date: d.date,
    [kind === "quote" ? "until" : "due"]: d.until,
    notes: d.notes ?? "",
    reference: d.reference,
    tax_included: d.tax_included,
    lines: read.lines,
    finish,
    total: sums.total,
    ...(kind === "invoice" ? rateIn(d) : {}),
  };
  const about: About = { who: contact.name, total: sums.total, currency: d.currency, finish };
  if (kind === "invoice" && finish) {
    // Without a category it counts as a sale, the first in the list.
    const [usual] = selling.categories;
    about.profit = read.lines.map((l, i) => {
      const { shown: amount = 0, tax = 0 } = sums.lines[i] ?? {};
      const { account } = l as { account: string | null };
      return [account ?? usual?.id ?? "", (d.tax_included ? tax : 0) - amount];
    });
  }
  return [...first, { id: d.id, kind, data, about, doc }];
}

const READERS: Record<WorkKind, (form: FormData, lists: Lists) => Written | FormState> = {
  money: reads(entrySchema, (d, lists, form) => {
    const place = lists.places.find((p) => p.id === d.account_id);
    if (!place) throw new FieldError("account_id", words.money.errors.account);
    const { amount, parts } = entryAmounts(d, place.currency, lists.country);
    const side = d.type === "income" ? "in" : "out";
    const { contact, first } = d.counterparty_id
      ? contactIn(lists, {
          id: d.counterparty_id,
          name: d.contact_name,
          type: side === "in" ? "customer" : "vendor",
        })
      : { contact: null, first: [] };
    const data = {
      kind: side,
      date: d.date,
      account: d.account_id,
      amount,
      parts,
      contact: contact?.id ?? null,
      memo: d.memo,
      reference: d.reference,
      ...rateIn(d),
    };
    const profit = parts.map((p): [string, number] => {
      const tax = lists.taxes.find((t) => t.id === p.tax);
      const line = { quantity: "1", price: p.amount, tax: rateOn(tax, d.date) };
      const inside = p.tax_amount ?? priceLines([line], true, "line").tax;
      return [p.account, side === "in" ? inside - p.amount : costOf(p.amount, tax, inside)];
    });
    const about: About = {
      who: contact?.name,
      total: amount,
      currency: place.currency,
      side,
      profit,
      place: place.id,
      moves: side === "in" ? amount : -amount,
    };
    return {
      work: [...first, { id: d.id, kind: "money", data, about }],
      photos: photosIn(form, lists.maxMb),
    };
  }),

  count: reads(countSchema, (d, lists) => {
    const box = lists.boxes.find((b) => b.id === d.account);
    const { counted, pieces } = countAmounts(d, box?.currency, lists.country);
    if (counted !== d.seen && !d.reason) throw new FieldError("reason", E.reason);
    const data = {
      account: d.account,
      date: d.day,
      counted,
      seen: d.seen,
      reason: d.reason ?? null,
      pieces,
      ...rateIn(d),
    };
    const about: About = {
      who: box?.name,
      total: counted,
      currency: box?.currency,
      place: d.account,
      moves: counted - d.seen,
    };
    return { work: [{ id: d.id, kind: "count", data, about }], photos: [] };
  }),

  contact: reads(contactSchema, ({ id, remind: _remind, ...d }) => ({
    work: [{ id, kind: "contact", data: d, about: { who: d.name } }],
    photos: [],
  })),

  hours: reads(hoursSchema, (d, lists) => {
    if (!lists.hours) throw new FieldError("form", E.notHere);
    const project = lists.labels?.projects.find((p) => p.id === d.project);
    const who = lists.hours.people?.find((p) => p.id === d.employee)?.name;
    const about: About = {
      who: [who, project?.name].filter(Boolean).join(", ") || undefined,
      time: timeText(d.time),
    };
    return { work: [{ id: d.id, kind: "hours", data: hoursData(d), about }], photos: [] };
  }),

  stock_count: reads(stockSchema, (d, lists) => {
    if (!lists.me.stock) throw new FieldError("form", E.notHere);
    const counted = countedOf(d, lists.country);
    if ("wrong" in counted) throw new FieldError("lines", counted.wrong);
    const data = { date: d.date, note: d.note, lines: counted.lines };
    const about: About = { who: words.stock.counts.filled(counted.lines.length) };
    return { work: [{ id: d.id, kind: "stock_count", data, about }], photos: [] };
  }),

  quote: reads(saleSchema, (d, lists) => ({ work: sale("quote", d, lists), photos: [] })),
  invoice: reads(saleSchema, (d, lists) => ({ work: sale("invoice", d, lists), photos: [] })),

  payment: reads(paymentSchema, (d, lists) => {
    const place = lists.places.find((p) => p.id === d.account_id);
    if (!place) throw new FieldError("account_id", words.money.errors.account);
    const { amount, uses } = paymentAmounts(d, place.currency, lists.country);
    const data = {
      contact: d.customer,
      amount,
      method: d.method,
      account: d.account_id,
      date: d.date,
      uses,
      reference: d.reference,
      ...rateIn(d),
    };
    const about: About = {
      who: lists.contacts.find((c) => c.id === d.customer)?.name,
      total: amount,
      currency: place.currency,
      place: place.id,
      moves: amount,
    };
    return { work: [{ id: d.id, kind: "payment", data, about }], photos: [] };
  }),

  bill: reads(billSchema, (d, lists, form) => {
    const { buying } = lists;
    if (!buying) throw new FieldError("form", E.notHere);
    const read = linesFor(d.lines, d.currency, lists.country, true);
    if ("wrong" in read) throw new FieldError("lines", read.wrong);
    const finish = d.then === "finish";
    if (finish && read.lines.length === 0)
      throw new FieldError("lines", words.selling.errors.lines);
    const { contact, first } = contactIn(lists, {
      id: d.party_id,
      name: d.party_name,
      type: "vendor",
    });
    if (!contact) throw new FieldError("party_id", words.buying.errors.supplier);
    const { sums } = priced(d, read, lists, buying.rounding);
    const data = {
      contact: contact.id,
      currency: d.currency,
      number: d.number,
      date: d.date,
      due: d.until,
      notes: d.notes,
      tax_included: d.tax_included,
      goods_bill: d.goods,
      lines: read.lines,
      finish,
      total: sums.total,
      ...rateIn(d),
    };
    const about: About = { who: contact.name, total: sums.total, currency: d.currency, finish };
    if (finish)
      about.profit = read.lines.flatMap((l, i): [string, number][] => {
        const { shown: amount = 0, tax: taxed = 0 } = sums.lines[i] ?? {};
        const { account, tax } = l as { account: string | null; tax: string | null };
        // Goods for the shelf are no cost before they are sold.
        if (!account) return [];
        const whole = d.tax_included ? amount : amount + taxed;
        return [
          [
            account,
            costOf(
              whole,
              lists.taxes.find((t) => t.id === tax),
              taxed,
            ),
          ],
        ];
      });
    return {
      work: [...first, { id: d.id, kind: "bill", data, about }],
      photos: photosIn(form, lists.maxMb),
    };
  }),
};

/** Checks the form like the server would, and works out the amounts. */
function reads<T>(schema: z.ZodType<T>, work: (d: T, lists: Lists, form: FormData) => Written) {
  return (form: FormData, lists: Lists): Written | FormState => {
    const parsed = schema.safeParse(formObject(form));
    if (!parsed.success)
      return {
        status: "error",
        message: E.check,
        fieldErrors: fieldErrorsOf(parsed.error.issues),
      };
    try {
      return work(parsed.data, lists, form);
    } catch (error) {
      if (!(error instanceof FieldError)) throw error;
      return error.field === "form"
        ? { status: "error", message: error.message }
        : fieldState(error);
    }
  };
}

/** The work, or what is wrong with it. `today` is the day of the business (FIN-43). */
export function writtenIn(
  kind: WorkKind,
  form: FormData,
  lists: Lists,
  today: string,
): Written | FormState {
  const field = kind === "count" ? "day" : "date";
  const day = form.get(field);
  if (typeof day === "string" && day > today)
    return { status: "error", message: "", fieldErrors: { [field]: E.future } };
  return READERS[kind](form, lists);
}
