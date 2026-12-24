// The stamp card in words: what a reward is called, how long it lasts, and the line at the
// top of a guest's page. No server imports; the guest's page and the staff screens share it.
import { formatMoney, type Currency } from "@corex/core/money";
import type { Words } from "./business";

export type Gift = {
  kind: "percent" | "amount" | "item";
  percent: number | null;
  amount_minor: number | null;
  item: string | null;
  max_minor: number | null;
};

/** A reward on the card: on this visit the guest gets this. */
export type Step = Gift & { visit_no: number };

export type Reward = Gift & {
  id: string;
  source: "card" | "birthday" | "referral";
  visit_no: number | null;
  code: string;
  valid_from: string;
  valid_until: string;
};

/** What guest_snapshot() in the database returns. */
export type Snapshot = {
  id: string;
  name: string;
  code: string;
  /** For the link the guest passes on; staff never look it up. */
  invite_code: string;
  birthday_month: number | null;
  consent: boolean;
  today: string;
  stamps: number;
  card_size: number;
  min_bill_minor: number;
  referral_item: string | null;
  steps: Step[];
  rewards: Reward[];
  last_visit: string | null;
  visits: number;
  can_stamp_today: boolean;
  rated_today: boolean;
};

export const amount = (minor: number, currency: Currency) =>
  formatMoney({ amountMinor: BigInt(minor), currency });

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/** 5 becomes "5th". */
export function ordinal(n: number): string {
  const rest = n % 100;
  const ending = rest >= 11 && rest <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${ending}`;
}

/** "50% off", "US$5.00 off" or the item as the owner wrote it. */
export function giftName(gift: Gift, currency: Currency): string {
  if (gift.kind === "percent") return `${gift.percent}% off`;
  if (gift.kind === "amount") return `${amount(gift.amount_minor ?? 0, currency)} off`;
  return gift.item ?? "Gift";
}

/** For the small circle on the card: "50%", "-5" or a gift icon (null). */
export function giftMark(gift: Gift): string | null {
  return gift.kind === "percent" ? `${gift.percent}%` : null;
}

/** "Up to US$15.00 off your bill", or null when the owner set no limit. */
export function giftLimit(
  gift: Gift,
  currency: Currency,
  words: Pick<Words, "bill">,
): string | null {
  return gift.kind === "percent" && gift.max_minor
    ? `Up to ${amount(gift.max_minor, currency)} off your ${words.bill}`
    : null;
}

/** Inside a sentence about a visit: "is half price", "is 90% off", "comes with free dessert". */
export function giftSentence(gift: Gift, currency: Currency): string {
  if (gift.kind === "percent" && gift.percent === 50) return "is half price";
  if (gift.kind !== "item") return `is ${giftName(gift, currency)}`;
  const item = gift.item ?? "a gift";
  return `comes with ${item.charAt(0).toLowerCase()}${item.slice(1)}`;
}

export function stepSentence(step: Step, currency: Currency, words: Pick<Words, "visit">): string {
  return `the ${ordinal(step.visit_no)} ${words.visit} ${giftSentence(step, currency)}`;
}

/** The next reward on the card, or null when only plain stamps are left. */
export function nextStep(card: Pick<Snapshot, "steps" | "stamps">): Step | null {
  return card.steps.find((s) => s.visit_no > card.stamps) ?? null;
}

/** Whole days from one YYYY-MM-DD date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

export function isUsableToday(reward: Reward, today: string): boolean {
  return reward.valid_from <= today && today <= reward.valid_until;
}

/** "Last day today", "12 days left", or "From next week" style text before it starts. */
export function validity(
  reward: Pick<Reward, "valid_from" | "valid_until">,
  today: string,
): string {
  const starts = daysBetween(today, reward.valid_from);
  if (starts > 0) return starts === 1 ? "Starts tomorrow" : `Starts in ${starts} days`;
  const left = daysBetween(today, reward.valid_until);
  if (left <= 0) return "Last day today";
  return left === 1 ? "1 day left" : `${left} days left`;
}

/** Rewards on the card first (the bigger event), then treats, soonest to end first. */
export function sortRewards(rewards: Reward[]): Reward[] {
  const rank = (r: Reward) => (r.source === "card" ? 0 : 1);
  return [...rewards].sort(
    (a, b) => rank(a) - rank(b) || a.valid_until.localeCompare(b.valid_until),
  );
}

/** What the guest reads first on their page. */
export function headline(card: Snapshot, currency: Currency, words: Words): string {
  const name = firstName(card.name);
  const ready = card.rewards.find((r) => r.source === "card" && isUsableToday(r, card.today));
  if (ready) {
    const gift = giftSentence(ready, currency);
    // Someone who has today's stamp already comes back for the reward.
    return card.can_stamp_today
      ? `Today ${gift}, ${name}`
      : `${name}, your next ${words.visit} ${gift}`;
  }
  const step = nextStep(card);
  if (!step) return `Hi ${name}`;
  const more = step.visit_no - 1 - card.stamps;
  if (more <= 0) return `Hi ${name}, your next ${words.visit} ${giftSentence(step, currency)}`;
  if (card.stamps === 0) return `Welcome, ${name}`;
  return more === 1
    ? `Hi ${name}, one more and then a reward`
    : `Hi ${name}, ${more} more until your reward`;
}

/** The title and line on the card itself. */
export function cardSummary(
  card: Pick<Snapshot, "steps" | "stamps" | "card_size">,
  currency: Currency,
  words: Pick<Words, "visit" | "visits" | "bill">,
): { title: string; detail: string } {
  const step = nextStep(card);
  if (!step) {
    const left = card.card_size - card.stamps;
    return {
      title: "Almost a full card",
      detail: `${left} more ${left === 1 ? words.visit : words.visits}, then a new card`,
    };
  }
  const away = step.visit_no - card.stamps;
  if (away === 1)
    return {
      title: `Next ${words.visit}: ${giftName(step, currency)}`,
      detail: giftLimit(step, currency, words) ?? `Your ${ordinal(step.visit_no)} ${words.visit}`,
    };
  return {
    title: `${giftName(step, currency)} on ${words.visit} ${step.visit_no}`,
    detail: `${away - 1} more ${away === 2 ? "stamp" : "stamps"} to unlock it`,
  };
}

/** The discount as the database works it out (LOY-04), to show before saving. */
export function discountOn(gift: Gift, billMinor: bigint): bigint {
  const least = (a: bigint, b: bigint) => (a < b ? a : b);
  if (gift.kind === "amount") return least(BigInt(gift.amount_minor ?? 0), billMinor);
  if (gift.kind !== "percent") return 0n;
  // Half a cent rounds up, as in the database.
  const off = (billMinor * BigInt(gift.percent ?? 0) * 2n + 100n) / 200n;
  return least(off, gift.max_minor ? BigInt(gift.max_minor) : billMinor);
}
