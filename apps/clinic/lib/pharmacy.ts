// The pharmacy (docs/clinic-plan.md, H9): what waits, what is on the shelf, and how many to give.
import { rows } from "@corex/product/queries";
import type { BadgeProps } from "@corex/ui/components/badge";
import type { ClinicDb } from "./supabase";

type Variant = BadgeProps["variant"];

export type Stock = {
  id: string;
  name: string;
  form: string;
  price_minor: number | null;
  currency: string | null;
  low_at: number;
  active: boolean;
  /** What can still be given; past its date is counted apart. */
  in_stock: number;
  promised: number;
  past_date: number;
  first_expiry: string | null;
  used_30_days: number;
  counted_at: string | null;
};
export const loadStock = async (db: ClinicDb, id?: string): Promise<Stock[]> =>
  rows(await db.rpc("medicine_stock", id ? { p_medicine_id: id } : {}));

/** Days before its last day when a medicine is used first. */
export const SOON_DAYS = 60;

export type StockState = "out" | "past" | "low" | "soon" | "enough";
const ORDER: StockState[] = ["out", "past", "low", "soon", "enough"];
export const STOCK_STATE: Record<StockState, { label: string; variant: Variant }> = {
  out: { label: "Order now", variant: "danger" },
  past: { label: "Past its date", variant: "danger" },
  low: { label: "Low", variant: "warning" },
  soon: { label: "Use first", variant: "warning" },
  enough: { label: "Enough", variant: "brand" },
};

const daysUntil = (day: string, today: string) =>
  Math.round((Date.parse(`${day}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);
export const endsSoon = (m: Pick<Stock, "first_expiry">, today: string) =>
  m.first_expiry !== null && daysUntil(m.first_expiry, today) <= SOON_DAYS;
/** Not yet promised to a patient. */
export const freeStock = (m: Pick<Stock, "in_stock" | "promised">) =>
  Math.max(0, m.in_stock - m.promised);
export const isLow = (m: Pick<Stock, "in_stock" | "promised" | "low_at">) =>
  freeStock(m) <= m.low_at;

/** What the pharmacist does first about a medicine. */
export function stockState(m: Stock, today: string): StockState {
  if (freeStock(m) * 2 <= m.low_at) return "out";
  if (m.past_date > 0) return "past";
  if (isLow(m)) return "low";
  return endsSoon(m, today) ? "soon" : "enough";
}

/** The ones that need somebody first, then by name. */
export const byNeed = (stock: Stock[], today: string): Stock[] =>
  [...stock].sort(
    (a, b) =>
      ORDER.indexOf(stockState(a, today)) - ORDER.indexOf(stockState(b, today)) ||
      a.name.localeCompare(b.name),
  );

/** "24 tablets", "1 bottle". */
export function countText(n: number, form: string): string {
  const one = form.toLowerCase();
  if (n === 1) return `1 ${one}`;
  const many = /(s|x|ch|sh)$/.test(one)
    ? `${one}es`
    : /[^aeiou]y$/.test(one)
      ? `${one.slice(0, -1)}ies`
      : `${one}s`;
  return `${n.toLocaleString("en-US")} ${many}`;
}

/** Counted one by one; a bottle or a tube is one for the whole time. */
const SINGLE = /^(tablet|capsule|pill|sachet|suppositor|vial|ampoule|injection)/i;
const TIMES: [RegExp, number][] = [
  [/every 4 hours/i, 6],
  [/every 6 hours|four times/i, 4],
  [/every 8 hours|three times|before meals|after meals/i, 3],
  [/every 12 hours|morning and evening|twice/i, 2],
  [/once|at night|every morning|every evening|daily/i, 1],
];

/** How many a prescription needs, or null when only a person can tell. */
export function suggestQuantity(
  line: { dose: string; how_often: string; days: number | null },
  form: string | null,
): number | null {
  if (!form) return null;
  if (!SINGLE.test(form)) return 1;
  const each = /^\s*(\d{1,2})(?![\d.,/]|\s*(mg|ml|g|mcg|units?)\b)/i.exec(line.dose)?.[1];
  const often = /only when/i.test(line.how_often)
    ? undefined
    : TIMES.find(([words]) => words.test(line.how_often))?.[1];
  if (!each || !often || !line.days) return null;
  const total = Number(each) * often * line.days;
  return total > 0 && total <= 10_000 ? total : null;
}

export type LineState = "new" | "to_pay" | "ready" | "refund" | "given" | "elsewhere";
export type PharmacyLine = {
  item_id: string;
  encounter_id: string;
  patient_id: string;
  patient_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  date_of_birth: string | null;
  has_allergies: boolean;
  allergy_notes: string | null;
  doctor_name: string | null;
  medicine: string;
  dose: string;
  how_often: string;
  days: number | null;
  note: string | null;
  written_at: string;
  stopped: boolean;
  dispensing_id: string | null;
  medicine_id: string | null;
  stock_name: string | null;
  form: string | null;
  quantity: number | null;
  amount_minor: number | null;
  currency: string | null;
  state: LineState;
  given_at: string | null;
  before_paying: boolean;
};
export const pharmacyList = async (
  db: ClinicDb,
  list: "open" | "done",
  since?: string,
): Promise<PharmacyLine[]> =>
  rows(await db.rpc("pharmacy_list", { p_list: list, ...(since ? { p_since: since } : {}) })).map(
    (r) => ({ ...r, state: r.state as LineState }),
  );

/** The rows by what `key` says, in the order they came. */
export function groupBy<T>(list: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of list) {
    const k = key(row);
    const group = out.get(k);
    if (group) group.push(row);
    else out.set(k, [row]);
  }
  return out;
}

/** One patient's visit at the counter. */
export type Counter = { encounter: string; lines: PharmacyLine[]; state: CounterState };
export type CounterState = "ready" | "new" | "refund" | "to_pay";
const COUNTER: CounterState[] = ["ready", "new", "refund", "to_pay"];
export const COUNTER_STATE: Record<CounterState, { label: string; variant: Variant }> = {
  ready: { label: "Ready to give", variant: "brand" },
  new: { label: "New", variant: "info" },
  refund: { label: "Money goes back", variant: "warning" },
  to_pay: { label: "Pays first", variant: "warning" },
};

/** Lines grouped by visit: whoever can be served now comes first, then who came first. */
export function counters(lines: PharmacyLine[]): Counter[] {
  const visits = groupBy(lines, (l) => l.encounter_id);
  return [...visits]
    .map(([encounter, list]) => ({
      encounter,
      lines: list,
      state:
        COUNTER.find((s) => list.some((l) => (l.stopped ? s === "refund" : l.state === s))) ??
        "to_pay",
    }))
    .sort(
      (a, b) =>
        COUNTER.indexOf(a.state) - COUNTER.indexOf(b.state) ||
        (a.lines[0]?.written_at ?? "").localeCompare(b.lines[0]?.written_at ?? ""),
    );
}
/** Somebody the pharmacist can help now. */
export const canServe = (c: Counter) => c.state === "ready" || c.state === "new";

export type WardLine = {
  ward_id: string;
  ward_name: string;
  bed_name: string;
  item_id: string;
  patient_id: string;
  patient_number: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  has_allergies: boolean;
  allergy_notes: string | null;
  medicine: string;
  dose: string;
  how_often: string;
  note: string | null;
  times: string[] | null;
  medicine_id: string | null;
  stock_name: string | null;
  form: string | null;
  brought_at: string | null;
  brought_quantity: number | null;
  brought_total: number;
};
export const pharmacyWards = async (db: ClinicDb, ward?: string): Promise<WardLine[]> =>
  rows(await db.rpc("pharmacy_wards", ward ? { p_ward_id: ward } : {}));

/** What the pharmacy did with a medicine, for the doctor who wrote it. */
export const DISPENSED: Record<string, { label: string; variant: Variant }> = {
  to_pay: { label: "Not paid yet", variant: "warning" },
  ready: { label: "Ready at the pharmacy", variant: "info" },
  refund: { label: "Money goes back", variant: "warning" },
  given: { label: "Given", variant: "brand" },
  elsewhere: { label: "Buys it elsewhere", variant: "neutral" },
};
