// What a member's phone shows, and the words around it. Used in the browser too.
import type { Currency } from "@corex/core/money";
import { minutesNow } from "./door";
import { type Statement, type StatementLine, statements } from "./statements";

export type MyPhone = { id: string; label: string; opened_on: string; giving_open: boolean };
export type MyEvent = {
  id: string;
  name: string;
  event_date: string;
  starts_at: string;
  place: string | null;
  reading: string | null;
  cancelled: boolean;
  answer: "yes" | "no" | null;
  part: string | null;
};
export type MyPledge = {
  campaign: string;
  finished: boolean;
  ends_on: string | null;
  currency: Currency;
  promised: number;
  paid: number;
  left_minor: number;
};
export type MyHome = {
  id: string;
  first_name: string;
  last_name: string;
  number: string;
  code: string;
  phone_id: string;
  giving_open: boolean;
  /** The six numbers for the treasurer, while giving is closed on this phone. */
  giving_code: string | null;
  phones: MyPhone[];
  services: { held: number; came: number };
  events: MyEvent[];
  /** Only while giving is open on this phone. */
  pledges: MyPledge[] | null;
};
export type MyGift = {
  id: string;
  given_on: string;
  type: string;
  place: number;
  currency: Currency;
  amount_minor: number;
  method: string;
  reference: string | null;
  status: "waiting" | "confirmed" | "rejected";
  /** In the total: checked, and of a day that is closed. */
  counts: boolean;
  reason: string | null;
};
export type MyGiving = {
  /** The church opened names to its pastors (CHU-14). */
  pastors_see: boolean;
  gifts: MyGift[];
  pledges: MyPledge[];
  types: { id: string; name: string }[];
};

export function greeting(now: Date, timezone: string): string {
  const minutes = minutesNow(now, timezone);
  return minutes < 12 * 60 ? "Good morning" : minutes < 17 * 60 ? "Good afternoon" : "Good evening";
}

/** "482 913": easier to read out loud. */
export const spokenCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** What to call this phone in the member's list. */
export function phoneLabel(agent: string): string {
  if (/iPhone/.test(agent)) return "iPhone";
  if (/iPad/.test(agent)) return "iPad";
  if (/Android/.test(agent)) return /Mobile/.test(agent) ? "Android phone" : "Android tablet";
  return "Computer";
}

/** This year and the one before it; a statement of an older year comes from the treasurer. */
export function yearsToShow(today: string): string[] {
  const year = Number(today.slice(0, 4));
  return [String(year), String(year - 1)];
}

/** The member's own statement: the same sums as the treasurer's (CHU-11). */
export function ownStatement(
  me: Pick<MyHome, "id" | "first_name" | "last_name" | "number">,
  gifts: MyGift[],
): Statement {
  const name = `${me.first_name} ${me.last_name}`;
  const lines = gifts
    .filter((g) => g.counts)
    .map(
      (g) =>
        ({
          member_id: me.id,
          name,
          sorted: name,
          number: me.number,
          type_id: g.type,
          type: g.type,
          place: g.place,
          currency: g.currency,
          amount_minor: g.amount_minor,
        }) satisfies StatementLine,
    );
  const found = statements(lines)[0];
  return {
    ...(found ?? { id: me.id, name, number: me.number, total: { LRD: 0, USD: 0 } }),
    // Something given and taken back again is no line.
    rows: (found?.rows ?? []).filter((r) => r.sums.LRD !== 0 || r.sums.USD !== 0),
  };
}
