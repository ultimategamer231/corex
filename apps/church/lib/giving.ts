// Giving (docs/church-plan.md, C4): the words and sums around it.
// Used in the browser too. Liberian and US dollars never meet in one number (CHU-07).
import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { shortDay } from "./door";
import type { Database } from "./supabase";

type Functions = Database["church"]["Functions"];
type Row<F extends keyof Functions> = Functions[F]["Returns"] extends (infer R)[] ? R : never;
/** The generated types do not know which columns of a function can be empty. */
type Empty<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };

export type Gift = Empty<
  Row<"gift_list">,
  "day_id" | "member_id" | "name" | "number" | "reference" | "reason"
>;
export type Correction = Empty<
  Row<"correction_list">,
  "day_id" | "name" | "decided_by" | "decided_at"
>;
export type GivingTotal = Row<"giving_totals">;

export type GivingType = { id: string; name: string; active: boolean };

export const METHOD = {
  orange_money: "Orange Money",
  mtn_momo: "MTN Mobile Money",
  bank: "Bank",
} as const;
export type Method = keyof typeof METHOD;
export const methodWord = (method: string) =>
  method === "cash" ? "cash" : (METHOD[method as Method] ?? method);

export const CURRENCY_NAME: Record<Currency, string> = {
  LRD: "Liberian dollars",
  USD: "US dollars",
};

/** Liberian dollars first, as on every table here. */
export const inOrder = (currencies: readonly Currency[]): Currency[] =>
  (["LRD", "USD"] as const).filter((c) => currencies.includes(c));

/** Minor units as somebody would type them: 1250 is "12.50". */
export const typed = (minor: number) => (minor / 100).toFixed(2);

/** What one person counted, by "<type>:<currency>". */
export type Lines = Record<string, number>;
export const lineKey = (type: string, currency: string) => `${type}:${currency}`;

export function sumLines(lines: Lines, currency: Currency): number {
  return Object.entries(lines)
    .filter(([key]) => key.endsWith(`:${currency}`))
    .reduce((sum, [, amount]) => sum + amount, 0);
}

/** "L$400.00 and US$25.00"; empty when there is nothing. */
export function amounts(list: { currency: string; amount: number }[]): string {
  return inOrder(["LRD", "USD"])
    .map((currency) => ({
      currency,
      amount: list.filter((l) => l.currency === currency).reduce((sum, l) => sum + l.amount, 0),
    }))
    .filter((l) => l.amount !== 0)
    .map((l) => money(l.amount, l.currency))
    .join(" and ");
}

/** The lines two people did not count the same, in words. */
export function differentWords(keys: string[], types: GivingType[]): string {
  return keys
    .map((key) => {
      const [type = "", currency = ""] = key.split(":");
      const name = types.find((t) => t.id === type)?.name ?? "Another type";
      return `${name} in ${CURRENCY_NAME[currency as Currency] ?? currency}`;
    })
    .join(", ");
}

export type CountState = {
  mine: Lines | null;
  agreed: boolean;
  /** Only once two people agree, and only for those who may know it. */
  total: Lines | null;
  counts: { name: string | null; me: boolean; at: string; times: number }[];
  different: string[];
};

/** Envelopes that look written down twice: same person, type and amount on one day. */
export function lookTwice(gifts: Gift[]): Set<string> {
  const seen = new Map<string, string>();
  const twice = new Set<string>();
  for (const g of gifts) {
    if (g.status === "rejected" || g.status === "cancelled") continue;
    const who = g.member_id ?? g.name?.trim().toLowerCase();
    if (!who) continue;
    const key = [who, g.given_on, g.type_id, g.currency, g.amount_minor].join("|");
    const first = seen.get(key);
    if (first) twice.add(first).add(g.id);
    else seen.set(key, g.id);
  }
  return twice;
}

/** "13 Dec, tithes: L$500.00 less" */
export function correctionTitle(
  c: Pick<Correction, "about" | "type" | "currency" | "amount_minor">,
) {
  const amount = money(Math.abs(c.amount_minor), c.currency);
  return `${shortDay(c.about)}, ${c.type.toLowerCase()}: ${amount} ${c.amount_minor < 0 ? "less" : "more"}`;
}

/** What a correction changes, for the person who approves it. */
export function correctionDetail(c: Pick<Correction, "kind" | "name" | "changes_total">): string {
  const whose = c.name ? ` of ${c.name}` : "";
  switch (c.kind) {
    case "payment":
      return `A payment${whose}.`;
    case "envelope":
      return `An envelope${whose}. ${c.changes_total ? "The count changes too." : "The count stays the same."}`;
    case "left_out":
      return `An envelope${whose} that was left out. ${c.changes_total ? "The count changes too." : "The count stays the same."}`;
    default:
      return "The count of that day.";
  }
}

export const CORRECTION_STATUS = {
  waiting: { label: "Waiting for approval", tone: "warning" },
  approved: { label: "Approved", tone: "brand" },
  refused: { label: "Refused", tone: "neutral" },
  withdrawn: { label: "Taken back", tone: "neutral" },
} as const;

export const GIFT_STATUS = {
  waiting: { label: "To check", tone: "warning" },
  confirmed: { label: "Checked", tone: "brand" },
  rejected: { label: "Rejected", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
} as const;
