// At the counter: finding the guest, adding the stamp and giving rewards. The rules are in
// the database (LOY-01 to LOY-07); this turns its answers into words.
import type { Currency } from "@corex/core/money";
import { amount, cardSummary, firstName, ordinal, type Snapshot } from "./card";
import type { Words } from "./business";
import { demoInstance } from "./demo";
import { demoPhone } from "./demo-guest";
import type { LoyaltyDb } from "./supabase";

export type Found = {
  guest: Snapshot;
  /** The reward whose own code was scanned, when it was one. */
  rewardId: string | null;
  /** That reward was used before, or its last day has passed. */
  rewardOver: boolean;
};

type FoundRow = Snapshot & { found_reward: string | null; found_reward_status: string | null };

export async function findGuest(db: LoyaltyDb, text: string): Promise<Found | null> {
  const { data, error } = await db.rpc("find_guest", { p_text: text });
  if (error) throw new Error(error.message);
  const row = data as unknown as FoundRow | null;
  if (!row) {
    // The demo keeps a made-up number for each number typed (packages/db/loyalty-demo).
    if (!demoInstance() || !text.startsWith("+") || text.startsWith("+23100")) return null;
    return findGuest(db, await demoPhone(text));
  }
  const { found_reward, found_reward_status, ...guest } = row;
  const usable = guest.rewards.some((r) => r.id === found_reward);
  return {
    guest,
    rewardId: usable ? found_reward : null,
    rewardOver: found_reward !== null && (found_reward_status !== "ready" || !usable),
  };
}

export type SavedVisit = {
  visit_no: number;
  discount_minor: number;
  to_pay_minor?: number;
  completed?: boolean;
  repeated: boolean;
};

/** What the staff member reads after saving, and can say to the guest. */
export function savedMessage(
  saved: SavedVisit,
  guest: Snapshot,
  currency: Currency,
  words: Words,
): string {
  const name = firstName(guest.name);
  const parts = [`${name} has the ${ordinal(saved.visit_no)} stamp.`];
  if (saved.discount_minor > 0 && saved.to_pay_minor !== undefined)
    parts.unshift(`${name} pays ${amount(saved.to_pay_minor, currency)}.`);
  if (saved.completed) parts.push("The card is full, and the next stamp starts a new one.");
  else {
    const next = cardSummary({ ...guest, stamps: saved.visit_no }, currency, words);
    parts.push(`${next.title}.`);
  }
  return parts.join(" ");
}
