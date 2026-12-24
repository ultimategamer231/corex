// The messages Corex prepares (docs/church-plan.md, C6). The church writes the words once;
// [words in brackets] are filled in for each person.
import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { fillText, unknownWord } from "@corex/product/message-text";
import { hour, longDay, shortDay } from "./door";

/** The messages whose words the church can change. */
export const TEXT_KINDS = ["away", "birthday", "guest", "event", "pledge"] as const;
export type TextKind = (typeof TEXT_KINDS)[number];
export const LIST_KINDS = [...TEXT_KINDS, "broadcast"] as const;
export type ListKind = (typeof LIST_KINDS)[number];

/** Prepared by themselves, every day. */
export const DAILY = ["away", "birthday", "guest"] as const;

type Kind = {
  label: string;
  /** When somebody gets on the list. */
  when: string;
  text: string;
  words: readonly string[];
};

const ALWAYS = ["name", "church"];
export const KIND: Record<TextKind, Kind> = {
  away: {
    label: "We missed you",
    when: "After six weeks away without an excuse",
    text: "Good day [name]. We have missed you at [church]. Is everything well? The pastor would like to pray with you, or visit if you wish. Reply here at any time.",
    words: ALWAYS,
  },
  birthday: {
    label: "Birthdays",
    when: "On the day",
    text: "Happy birthday, [name]! [church] thanks God for your life and prays for a blessed year ahead.",
    words: ALWAYS,
  },
  guest: {
    label: "New guests",
    when: "The day after the first visit",
    text: "Good day [name]. Thank you for worshipping with us at [church] on [day]. We would love to see you again. Reply here if we can pray for you.",
    words: [...ALWAYS, "day"],
  },
  event: {
    label: "Invitations",
    when: "For events, until somebody answers",
    text: "Good day [name]. [church] invites you to [event]: [when]. Can you come? Please reply yes or no.",
    words: [...ALWAYS, "event", "when"],
  },
  pledge: {
    label: "Pledge reminders",
    when: "At most every four weeks",
    text: "Good day [name]. Thank you for your pledge for [campaign]. [left] is left. May God bless you for every gift.",
    words: [...ALWAYS, "campaign", "left"],
  },
};
export const BROADCAST_WORDS = ALWAYS;

export const LIST_LABEL: Record<ListKind, string> = {
  away: KIND.away.label,
  birthday: "Birthday",
  guest: "Thank you to a guest",
  event: "Invitation",
  pledge: "Pledge reminder",
  broadcast: "Written message",
};

export const isListKind = (value: string | undefined): value is ListKind =>
  (LIST_KINDS as readonly string[]).includes(value ?? "");
export const isTextKind = (value: string): value is TextKind =>
  (TEXT_KINDS as readonly string[]).includes(value);

/** A row of `messages_due()`. */
export type DueRow = {
  person: string;
  person_id: string;
  branch_id: string;
  ref_id: string | null;
  name: string;
  phone: string;
  on_date: string | null;
  label: string | null;
  left_minor: number | null;
  currency: Currency | null;
  stop_token: string;
};

export type Wording = {
  text: string;
  church: string;
  /** Only for an invitation. */
  event?: { event_date: string; starts_at: string; place: string | null };
};

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** "Thursday 31 December, 9:00 pm, Main hall" */
const whenWords = (e: NonNullable<Wording["event"]>) =>
  [longDay(e.event_date), hour(e.starts_at), e.place].filter(Boolean).join(", ");

/** The finished words for one person. */
export function messageFor(row: DueRow, { text, church, event }: Wording): string {
  return fillText(text, {
    name: first(row.name),
    church,
    day: row.on_date ? longDay(row.on_date) : "",
    event: row.label ?? "",
    when: event ? whenWords(event) : "",
    campaign: row.label ?? "",
    left: row.left_minor !== null && row.currency ? money(row.left_minor, row.currency) : "",
  });
}

/**
 * A text message cannot always be answered, so it carries a link that stops them (CHU-17).
 * In WhatsApp people simply reply.
 */
export const withStopLink = (text: string, address: string, token: string) =>
  `${text}\nNo more messages: ${address}/stop/${token}`;

/** Why somebody is on the list. */
export function reasonFor(kind: ListKind, row: DueRow, today: string): string {
  switch (kind) {
    case "away":
      return row.on_date ? `Last seen ${shortDay(row.on_date)}` : "Not seen yet";
    case "birthday":
      return row.on_date === today ? "Birthday today" : `Birthday ${shortDay(row.on_date ?? "")}`;
    case "guest":
      return `${row.label ?? "Guest"}, ${shortDay(row.on_date ?? "")}`;
    case "event":
      return "No answer yet";
    case "pledge":
      return row.left_minor !== null && row.currency
        ? `${money(row.left_minor, row.currency)} left`
        : "";
    case "broadcast":
      return "Not sent yet";
  }
}

/** The first [word] that nothing fills in, or null. */
export const unknownIn = (kind: ListKind, text: string) =>
  unknownWord(text, kind === "broadcast" ? BROADCAST_WORDS : KIND[kind].words);

export type MessageList = {
  kind: string;
  ref_id: string | null;
  branch_id: string;
  name: string | null;
  on_date: string | null;
  people: number;
};

/** The number on one tab, over all branches somebody looks at. */
export const peopleOn = (lists: MessageList[], kind: ListKind, ref: string | null = null) =>
  lists.filter((l) => l.kind === kind && l.ref_id === ref).reduce((n, l) => n + l.people, 0);

export const listHref = (kind: ListKind, ref?: string | null) =>
  `/messages?list=${kind}${ref ? `&ref=${ref}` : ""}`;
