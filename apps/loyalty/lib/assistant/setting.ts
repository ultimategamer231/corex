// What the assistant may know: the business, its menu, and the asking guest's own card.
import type { Currency } from "@corex/core/money";
import { cardSummary, giftSentence, isUsableToday, type Snapshot, validity } from "../card";
import type { MenuItem } from "../menu";
import type { Options } from "../options";
import type { Setting } from "./types";

function cardSentence(guest: Snapshot, currency: Currency, options: Options): string {
  const { words } = options;
  const ready = guest.rewards.find((r) => isUsableToday(r, guest.today));
  const stamps = `You have ${guest.stamps} of ${guest.card_size} stamps.`;
  if (ready) {
    const gift = giftSentence(ready, currency);
    return `${stamps} You also have a reward: your ${words.visit} ${gift}. Show code ${ready.code}. ${validity(ready, guest.today)}.`;
  }
  const { title, detail } = cardSummary(guest, currency, words);
  return `${stamps} ${title}. ${detail}.`;
}

export function assistantSetting(
  business: { orgName: string; currency: Currency; options: Options },
  menu: MenuItem[],
  guest: Snapshot | null,
): Setting {
  return {
    orgName: business.orgName,
    currency: business.currency,
    words: business.options.words,
    menu,
    card: guest ? cardSentence(guest, business.currency, business.options) : null,
  };
}

/** The line under the question box: who answers, in plain words. */
export function assistantNote(kind: "demo" | "live" | "built-in", options: Options): string {
  const menu = options.words.menu.toLowerCase();
  if (kind === "demo") return "Demo answers from a sample menu";
  return kind === "live"
    ? `Written by AI from our ${menu}. Check anything important with your ${options.words.staff.toLowerCase()}.`
    : `Automatic answers from our ${menu}`;
}
