// The guest list of the owner and managers (the `guest_list` view).
import type { Currency } from "@corex/core/money";
import { type Gift, giftName } from "./card";
import type { Words } from "./business";
import type { Database, LoyaltyDb } from "./supabase";

type Row = Database["loyalty"]["Views"]["guest_list"]["Row"];
/** Columns of a view are nullable in the generated types; these never are. */
type Always = "id" | "code" | "name" | "consent" | "created_at" | "stamps" | "card_size" | "visits";
export type GuestRow = Omit<Row, Always> & { [K in Always]: NonNullable<Row[K]> };

export const SHOW = {
  all: "All guests",
  next: "Next visit has a reward",
  away: "Not here for 3 weeks",
  new: "Joined this month",
  silent: "Said no to messages",
} as const;
export type Show = keyof typeof SHOW;

export const isShow = (value: unknown): value is Show =>
  typeof value === "string" && Object.hasOwn(SHOW, value);

/** Characters with a meaning in a PostgREST filter are dropped from the search text. */
export function cleanSearch(text: string): string {
  return text
    .replace(/[,()%*\\:."'_]/g, " ")
    .trim()
    .slice(0, 60);
}

/** Digits as they are stored: "0770 001" finds "+231770001...". */
function phonePart(term: string): string | null {
  const digits = term.replace(/[\s+-]/g, "");
  return /^\d{3,}$/.test(digits) ? digits.replace(/^0/, "") : null;
}

function daysBefore(today: string, days: number): string {
  return new Date(Date.parse(today) - days * 86_400_000).toISOString().slice(0, 10);
}

export function guestQuery(
  db: LoyaltyDb,
  { search, show, today }: { search: string; show: Show; today: string },
) {
  let query = db.from("guest_list").select("*", { count: "exact" });
  const term = cleanSearch(search);
  if (term) {
    const phone = phonePart(term);
    query = query.or(phone ? `phone.like.*${phone}*` : `name.ilike.*${term}*,code.ilike.*${term}*`);
  }
  if (show === "next") query = query.eq("next_in", 1);
  if (show === "away") query = query.lte("last_visit", daysBefore(today, 21));
  if (show === "new") query = query.gte("created_at", `${today.slice(0, 7)}-01`);
  if (show === "silent") query = query.eq("consent", false);
  return query
    .order("last_visit", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .order("id");
}

/** "50% off next visit" or "3 visits to 50% off". */
export function nextReward(
  guest: Pick<
    GuestRow,
    "next_in" | "next_kind" | "next_percent" | "next_amount_minor" | "next_item"
  >,
  currency: Currency,
  words: Pick<Words, "visit" | "visits">,
): string {
  if (guest.next_in === null) return "Full card soon";
  const gift = giftName(
    {
      kind: guest.next_kind as Gift["kind"],
      percent: guest.next_percent,
      amount_minor: guest.next_amount_minor,
      item: guest.next_item,
      max_minor: null,
    },
    currency,
  );
  if (guest.next_in === 1) return `${gift} next ${words.visit}`;
  return `${guest.next_in - 1} more to ${gift}`;
}
