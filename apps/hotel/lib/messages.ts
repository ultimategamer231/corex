// The messages Corex Hotel writes (HOT-19). The hotel can change the words; [words in
// brackets] are filled in for each guest. None of them is a room number, an ID number or
// another guest, and the database refuses a message that names a room.
import { fillText, unknownWord } from "@corex/product/message-text";

export const LIST_KINDS = [
  "confirmed",
  "arrival",
  "deposit",
  "event_deposit",
  "event",
  "thanks",
] as const;
export const HAND_KINDS = ["receipt", "invoice", "offer"] as const;
export const KINDS = [...LIST_KINDS, ...HAND_KINDS] as const;
export type MessageKind = (typeof KINDS)[number];
export const isKind = (kind: string | undefined): kind is MessageKind =>
  (KINDS as readonly string[]).includes(kind ?? "");
export const isListKind = (kind: MessageKind) => (LIST_KINDS as readonly string[]).includes(kind);

type Kind = {
  label: string;
  /** On the list: why this guest hears something. */
  badge: string;
  urgent?: boolean;
  when: string;
  text: string;
  words: readonly string[];
};

const ALWAYS = ["name", "hotel"];
const STAY = [...ALWAYS, "booking", "rooms", "arrival", "leaving", "nights", "time", "price"];
const EVENT = [...ALWAYS, "event", "booking", "hall", "when", "people", "price", "left"];

export const KIND: Record<MessageKind, Kind> = {
  confirmed: {
    label: "Booking confirmed",
    badge: "New booking",
    when: "After somebody books, or when the deposit came",
    text: "Hello [name], this is [hotel]. Your booking [booking] is confirmed: [rooms], from [arrival] to [leaving], [nights], [price]. You can arrive from [time]. Thank you.",
    words: STAY,
  },
  arrival: {
    label: "Arrives tomorrow",
    badge: "Arrives tomorrow",
    when: "The day before the guest arrives",
    text: "Hello [name], this is [hotel].\n\nWe expect you tomorrow, [arrival], from [time]. You booked [rooms] for [nights], [price].\n\nBooking [booking]. Please write to us when you know your time. Thank you.",
    words: STAY,
  },
  deposit: {
    label: "Deposit is missing",
    badge: "Deposit is missing",
    urgent: true,
    when: "While rooms wait for a deposit",
    text: "Hello [name], this is [hotel]. We keep [rooms] for you, from [arrival] to [leaving]. Please send [deposit] before [until], so that nobody else gets them. Booking [booking]. Thank you.",
    words: [...STAY, "deposit", "until"],
  },
  event_deposit: {
    label: "Deposit for a hall is missing",
    badge: "Deposit is missing",
    urgent: true,
    when: "While a hall waits for a deposit",
    text: "Hello [name], this is [hotel]. We keep [hall] for [event], [when]. Please send [deposit] before [until], so that nobody else gets it. Booking [booking]. Thank you.",
    words: [...EVENT, "deposit", "until"],
  },
  event: {
    label: "Event in the next days",
    badge: "Event soon",
    when: "Three days before an event",
    text: "Hello [name], this is [hotel]. Everything is ready for [event]: [hall], [when], [people]. [left] Please write to us if something changed. Booking [booking]. Thank you.",
    words: EVENT,
  },
  thanks: {
    label: "Thank you",
    badge: "Has left",
    when: "The day after the guest leaves",
    text: "Hello [name], thank you for staying at [hotel]. We hope to see you again. If something was not right, please tell us here.",
    words: [...ALWAYS, "booking"],
  },
  receipt: {
    label: "Receipt",
    badge: "Receipt",
    when: "By hand, after a payment",
    text: "Hello [name], [hotel] received [amount] on [day]. Receipt [receipt]. [left] Thank you.",
    words: [...ALWAYS, "amount", "day", "receipt", "left"],
  },
  invoice: {
    label: "Invoice of a company",
    badge: "Invoice",
    when: "By hand, when the month is over",
    text: "Hello [name], this is [hotel]. The invoice [invoice] for [month] is ready: [amount]. Please pay it before [day]. We send the file with this message. Thank you.",
    words: [...ALWAYS, "invoice", "month", "amount", "day"],
  },
  offer: {
    label: "Offer for an event",
    badge: "Offer",
    when: "By hand, on the page of an event",
    text: "Hello [name], this is [hotel]. This is our offer for [event]: [hall], [when], [people], [price]. We send the paper with this message. Booking [booking]. Thank you.",
    words: EVENT,
  },
};

/** The words for one guest: the hotel's own, or the standard text. */
export const messageText = (
  kind: MessageKind,
  own: string | null | undefined,
  words: Record<string, string>,
) =>
  // A word can be empty, so two spaces become one.
  fillText(own ?? KIND[kind].text, words)
    .replace(/ {2,}/g, " ")
    .trim();

/** The first [word] this kind of message cannot fill in, or null. */
export const unknownIn = (kind: MessageKind, text: string) => unknownWord(text, KIND[kind].words);

const escape = (text: string) => text.replace(/[^a-zA-Z0-9 ]/g, "\\$&");
/** The room number a text names, or null. The same rule as `check_message` in the database. */
export function roomIn(text: string, numbers: readonly string[]): string | null {
  return (
    numbers.find((n) =>
      new RegExp(`\\broom\\s+(no\\.?\\s*|number\\s*)?${escape(n)}\\b`, "i").test(text),
    ) ?? null
  );
}

const long = new Intl.DateTimeFormat("en-GB", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
/** "Saturday 16 January" */
export const longDay = (day: string) => long.format(new Date(`${day}T00:00:00Z`)).replace(",", "");

/** "1 room (Standard)", "3 rooms (Deluxe, Standard)" */
export const roomWords = (count: number, types: string) =>
  `${count === 1 ? "1 room" : `${count} rooms`} (${types})`;
