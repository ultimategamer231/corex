// The messages guests get. The owner writes them once in Settings; [words in brackets] are
// filled in for each guest.
import type { Currency } from "@corex/core/money";
import { firstName, type Gift, giftName, validity } from "./card";
import { MESSAGE_KINDS, type MessageKind, type Options } from "./options";

/** A row of `messages_due()`. Reward fields are null for "miss_you". */
export type DueMessage = {
  guest_id: string;
  name: string;
  phone: string;
  code: string;
  stop_token: string;
  kind: string;
  reward_id: string | null;
  reward_kind: string | null;
  percent: number | null;
  amount_minor: number | null;
  item: string | null;
  reward_code: string | null;
  valid_until: string | null;
  last_visit: string | null;
};

export const KIND_LABEL: Record<MessageKind, string> = {
  reward: "A reward is ready",
  birthday: "Birthday treat",
  miss_you: "Has not come for three weeks",
};

const EVERYWHERE = ["name", "business", "visit", "code"];
/** What the owner may use in each text. */
export const PLACEHOLDERS: Record<MessageKind, readonly string[]> = {
  reward: [...EVERYWHERE, "reward", "days"],
  birthday: [...EVERYWHERE, "reward", "days"],
  miss_you: EVERYWHERE,
};

const BRACKETS = /\[([^\][]*)\]/g;

/** The first [word] in a text that nothing fills in, or null. */
export function unknownPlaceholder(kind: MessageKind, text: string): string | null {
  for (const [whole, word] of text.matchAll(BRACKETS)) {
    if (!PLACEHOLDERS[kind].includes((word ?? "").trim().toLowerCase())) return whole;
  }
  return null;
}

export const isMessageKind = (value: string): value is MessageKind =>
  (MESSAGE_KINDS as readonly string[]).includes(value);

const rewardOf = (row: DueMessage): Gift | null =>
  row.reward_kind
    ? {
        kind: row.reward_kind as Gift["kind"],
        percent: row.percent,
        amount_minor: row.amount_minor,
        item: row.item,
        max_minor: null,
      }
    : null;

type Context = {
  options: Options;
  orgName: string;
  currency: Currency;
  today: string;
  address: string;
};

const daysOf = (row: DueMessage, today: string) =>
  row.valid_until
    ? validity({ valid_from: today, valid_until: row.valid_until }, today).toLowerCase()
    : "";

/** The finished text for one guest, with the link that stops messages (LOY-09). */
export function messageText(row: DueMessage, context: Context): string {
  const { options, orgName, currency, today, address } = context;
  const kind = isMessageKind(row.kind) ? row.kind : "miss_you";
  const reward = rewardOf(row);
  const words: Record<string, string> = {
    name: firstName(row.name),
    business: orgName,
    visit: options.words.visit,
    code: row.reward_code ?? row.code,
    reward: reward ? giftName(reward, currency) : "",
    days: daysOf(row, today),
  };
  const text = options[`wording_${kind}`].replace(
    BRACKETS,
    (whole, word: string) => words[word.trim().toLowerCase()] ?? whole,
  );
  return `${text}\nStop messages: ${address}/stop/${row.stop_token}`;
}

/** Why this guest is on the list: "50% off, 20 days left". */
export function messageReason(row: DueMessage, currency: Currency, today: string): string {
  const reward = rewardOf(row);
  if (!reward) return KIND_LABEL.miss_you;
  const what = `${giftName(reward, currency)}, ${daysOf(row, today)}`;
  return row.kind === "birthday" ? `${KIND_LABEL.birthday}: ${what}` : what;
}
