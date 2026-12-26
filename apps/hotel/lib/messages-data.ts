// Fills in the messages of lib/messages.ts for real bookings, events, payments and invoices.
// Everything is read as the person who sends it, so a message says nothing its writer may not see.
import { whatsappNumber } from "@corex/core/phone";
import { money } from "@corex/product/format";
import { rows, selectAll, selectIn } from "@corex/product/queries";
import { smsSender } from "@corex/product/sms";
import { cache } from "react";
import { addDays, nightsBetween, nightWords } from "./days";
import { localTime, whenWords } from "./events";
import { getFeatures } from "./feature-state";
import { isKind, longDay, type MessageKind, messageText, roomWords } from "./messages";
import { getSettings } from "./org";
import { getRules, hour } from "./rules";
import { getSession } from "./session";
import { getToday } from "./today";

export type MessageRef = { kind: MessageKind; ref: string };
export type Message = MessageRef & {
  name: string;
  /** The guest, to stop messages. Null for a company. */
  guest: string | null;
  /** Country code and digits, or null when this person gets no messages. */
  number: string | null;
  phone: string | null;
  text: string;
  /** One line about it, for the list. */
  about: string;
  href: string;
};
export const keyOfMessage = (m: MessageRef) => `${m.kind}.${m.ref}`;

export const getMessageTexts = cache(async () => {
  const { supabase } = await getSession();
  const own = rows(await supabase.from("message_texts").select("kind, body, active"));
  return new Map(own.map((t) => [t.kind, t]));
});

/** How messages go out: on the sender's own WhatsApp, through the hotel's SMS account. */
export const getChannels = cache(async () => {
  const { on } = await getFeatures();
  return {
    whatsapp: on.has("whatsapp"),
    sms: on.has("sms") && smsSender() !== null,
    /** Switched on, but Corex did not connect an account yet. */
    smsWaits: on.has("sms") && smsSender() === null,
    any: on.has("whatsapp") || on.has("sms"),
  };
});

/** Everybody who should hear something now, the most urgent first. */
export const getMessageList = cache(async (): Promise<MessageRef[]> => {
  const { supabase } = await getSession();
  const list = await selectAll((from, to) =>
    supabase.rpc("message_list").order("ref_id").order("kind").range(from, to),
  );
  const rank = ["deposit", "event_deposit", "arrival", "event", "confirmed", "thanks"];
  return list
    .sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind) || a.at.localeCompare(b.at))
    .flatMap((r) => (isKind(r.kind) ? [{ kind: r.kind, ref: r.ref_id }] : []));
});

/** The room numbers, which no message may say. */
export const getRoomNumbers = cache(async () => {
  const { supabase } = await getSession();
  return rows(await supabase.from("rooms").select("number").limit(1000)).map((r) => r.number);
});

const STAY = ["confirmed", "arrival", "deposit", "thanks"];
const EVENTS = ["event", "event_deposit", "offer"];

/** The messages with their words filled in, in the same order. What is gone is left out. */
export async function writeMessages(refs: readonly MessageRef[]): Promise<Message[]> {
  if (refs.length === 0) return [];
  const { supabase } = await getSession();
  const [{ orgName: hotel, timezone, baseCurrency: currency }, rules, texts, today] =
    await Promise.all([getSettings(), getRules(), getMessageTexts(), getToday()]);
  const of = (kinds: string[]) => refs.filter((r) => kinds.includes(r.kind)).map((r) => r.ref);
  const [bookings, events, payments] = await Promise.all([
    selectIn(of(STAY), (ids) => supabase.from("booking_list").select("*").in("id", ids)),
    selectIn(of(EVENTS), (ids) => supabase.from("event_list").select("*").in("id", ids)),
    selectIn(of(["receipt"]), (ids) =>
      supabase
        .from("bill_payments")
        .select("id, amount_minor, whole_minor, currency, receipt, day, bill_id")
        .in("id", ids),
    ),
  ]);
  // The deposit the booking page asks for: the first night of every room.
  const online = bookings.filter((b) => b.hold_until && b.source === "online" && b.id);
  const [firstNights, bills] = await Promise.all([
    selectIn(
      online.map((b) => b.id ?? ""),
      (ids) =>
        supabase
          .from("booking_rooms")
          .select("booking_id, booking_nights (night, price_minor)")
          .in("booking_id", ids),
      50,
    ),
    selectIn([...payments.map((p) => p.bill_id), ...of(["invoice"])], (ids) =>
      supabase
        .from("bill_list")
        .select(
          "id, number, guest_id, company_id, balance_minor, coming_minor, currency, month, due",
        )
        .in("id", ids),
    ),
  ]);
  const [guests, firms] = await Promise.all([
    selectIn(
      [
        ...bookings.map((b) => b.guest_id),
        ...events.map((e) => e.guest_id),
        ...bills.map((b) => b.guest_id),
      ].filter((g): g is string => g !== null),
      (ids) => supabase.from("guests").select("id, name, phone, messages_ok").in("id", ids),
    ),
    selectIn(
      bills.flatMap((b) => b.company_id ?? []),
      (ids) =>
        supabase.from("companies").select("id, name, contact, phone, pay_days").in("id", ids),
    ),
  ]);
  const guestBy = new Map(guests.map((g) => [g.id, g]));
  const firmBy = new Map(firms.map((c) => [c.id, c]));
  const bookingBy = new Map(bookings.map((b) => [b.id, b]));
  const eventBy = new Map(events.map((e) => [e.id, e]));

  const moment = (at: string) => {
    const { day, time } = localTime(at, timezone);
    return `${longDay(day)}, ${time}`;
  };
  const payTo = rules.online_pay_to ? ` to ${rules.online_pay_to}` : "";
  const left = (minor: number, c: string) =>
    minor > 0 ? `${money(minor, c)} is left to pay.` : "Everything is paid.";

  const write = ({ kind, ref }: MessageRef): Message | null => {
    const finish = (
      who: { guest?: string | null; firm?: string | null },
      about: string,
      href: string,
      words: Record<string, string>,
    ): Message | null => {
      const guest = who.guest ? guestBy.get(who.guest) : undefined;
      const firm = who.firm ? firmBy.get(who.firm) : undefined;
      if (!guest && !firm) return null;
      const name = guest?.name ?? firm?.contact ?? firm?.name ?? "";
      const phone = guest ? guest.phone : (firm?.phone ?? null);
      return {
        kind,
        ref,
        name: guest?.name ?? firm?.name ?? "",
        guest: guest?.id ?? null,
        phone,
        number: guest && !guest.messages_ok ? null : whatsappNumber(phone),
        about,
        href,
        text: messageText(kind, texts.get(kind)?.body, { ...words, name, hotel }),
      };
    };

    const b = bookingBy.get(ref);
    if (b && STAY.includes(kind)) {
      const [from, until] = [b.from_date ?? "", b.until_date ?? ""];
      const nights = b.day_use ? "the day" : nightWords(nightsBetween(from, until));
      const rooms = roomWords(b.rooms ?? 1, b.types ?? "");
      const first = firstNights
        .filter((r) => r.booking_id === ref)
        .reduce(
          (sum, r) =>
            sum +
            ([...r.booking_nights].sort((x, y) => x.night.localeCompare(y.night))[0]?.price_minor ??
              0),
          0,
        );
      return finish({ guest: b.guest_id }, `${rooms}, ${nights}`, `/bookings/${ref}`, {
        booking: b.number ?? "",
        rooms,
        nights,
        arrival: longDay(from),
        leaving: longDay(until),
        time: hour(b.arrives_at ?? rules.check_in_from),
        price: b.company_name ? `paid by ${b.company_name}` : money(b.total_minor, currency),
        deposit: `${first > 0 ? `a deposit of ${money(first, currency)}` : "a deposit"}${payTo}`,
        until: b.hold_until ? moment(b.hold_until) : "",
      });
    }
    const e = eventBy.get(ref);
    if (e && EVENTS.includes(kind)) {
      const c = e.currency ?? "USD";
      const when = whenWords(e.starts_at ?? "", e.ends_at ?? "", timezone);
      return finish({ guest: e.guest_id }, `${e.name}, ${when}`, `/halls/${ref}`, {
        booking: e.number ?? "",
        event: e.name ?? "",
        hall: e.hall_name ?? "",
        when,
        people: e.people === 1 ? "1 person" : `${e.people} people`,
        price: money(e.total_minor, c),
        left: e.company_id
          ? `${e.company_name} pays.`
          : left((e.total_minor ?? 0) - (e.paid_minor ?? 0), c),
        deposit: `a deposit${payTo}`,
        until: e.hold_until ? moment(e.hold_until) : "",
      });
    }
    const p = payments.find((x) => x.id === ref);
    const bill = bills.find((x) => x.id === (p?.bill_id ?? ref));
    if (!bill) return null;
    if (kind === "receipt" && p) {
      const amount = money(p.whole_minor ?? p.amount_minor, p.currency);
      return finish(
        { guest: bill.guest_id, firm: bill.company_id },
        `${amount}, receipt ${p.receipt}`,
        `/bills/${bill.id}`,
        {
          amount,
          day: longDay(p.day),
          receipt: p.receipt,
          // A payment for several invoices says nothing about one of them.
          left: p.whole_minor
            ? ""
            : left((bill.balance_minor ?? 0) + (bill.coming_minor ?? 0), bill.currency ?? "USD"),
        },
      );
    }
    if (kind === "invoice" && bill.company_id && bill.month) {
      const month = invoiceMonth(bill.month);
      const days = firmBy.get(bill.company_id)?.pay_days ?? 30;
      return finish({ firm: bill.company_id }, `${bill.number}, ${month}`, `/bills/${bill.id}`, {
        invoice: bill.number ?? "",
        month,
        amount: money(bill.balance_minor, bill.currency ?? "USD"),
        day: longDay(bill.due ?? addDays(today, days)),
      });
    }
    return null;
  };
  return refs.map(write).filter((m): m is Message => m !== null);
}

const months = new Intl.DateTimeFormat("en-GB", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const invoiceMonth = (day: string) => months.format(new Date(`${day}T00:00:00Z`));
