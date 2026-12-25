// The front desk as it is now: the copy from the internet, with the work done on this
// computer since. The same sums as the database does later; it decides (HOT-21).
import type { BoardRoom } from "@/lib/board";
import type { NightRow } from "@/lib/calendar";
import { addDays, dayRange, nightsBetween, nightWords } from "@/lib/days";
import type { Job } from "@/lib/jobs";
import { countsFor } from "@/lib/money";
import { foodOn, ordersNow } from "./bar";
import { atTime, dayOf } from "./time";
import type { Copy, CopyBill, CopyStay, DeskCopy, RoomState, Work } from "./types";

/** A copy older than this shows a hotel that no longer exists. */
const TOO_OLD = 36 * 3_600_000;
export const usable = (copy: Copy, now: Date) => now.getTime() - Date.parse(copy.at) < TOO_OLD;

export type DeskBill = CopyBill & {
  charged: number;
  paid: number;
  toCheck: number;
  /** Left to pay now; below zero when the guest paid too much. */
  balance: number;
  /** Nights that are not on the bill yet. */
  coming: number;
};

export type Desk = {
  copy: DeskCopy;
  now: Date;
  today: string;
  rooms: BoardRoom[];
  stays: CopyStay[];
  bills: Map<string, DeskBill>;
  /** Rooms this computer may still give out tonight. */
  kept: BoardRoom[];
};

/** The bill at a moment: nights go on it as the database puts them there (count_nights). */
function billAt(copy: DeskCopy, bill: CopyBill, stays: readonly CopyStay[], now: Date): DeskBill {
  const lines = [...bill.lines];
  let coming = 0;
  for (const s of stays.filter((x) => x.booking === bill.booking && x.status !== "out")) {
    const number = copy.rooms.find((r) => r.id === s.room)?.number ?? "";
    const has = (kind: string, night: string) =>
      lines.some(
        (l) => l.stay === s.id && l.kind === kind && (kind === "day_use" || l.night === night),
      );
    for (const n of s.nights ?? []) {
      const kind = s.day_use ? "day_use" : "night";
      if (has(kind, n.night)) continue;
      const due =
        s.status === "in" &&
        (s.day_use ||
          n.night === s.from ||
          now >= atTime(n.night, copy.rules.late_until, copy.timezone));
      if (due)
        lines.push({
          id: `${s.id} ${n.night}`,
          kind,
          what: s.day_use ? `Day use of room ${number}` : `Night in room ${number}`,
          amount: n.price,
          stay: s.id,
          night: n.night,
          back: false,
          company: s.company?.room ?? false,
        });
      else if (!s.company?.room) coming += n.price;
    }
  }
  const sum = (state: string) =>
    bill.payments.filter((p) => p.state === state).reduce((t, p) => t + p.counts, 0);
  // What a company pays is on its own invoice; it stays here so that nothing counts twice.
  const charged = lines.filter((l) => !l.company).reduce((t, l) => t + l.amount, 0);
  const paid = sum("counted");
  const isNight = (l: CopyBill["lines"][number]) => l.night !== null;
  return {
    ...bill,
    // The nights first, as on paper; what was bought during the stay after them.
    lines: [...lines.filter(isNight), ...lines.filter((l) => !isNight(l))],
    charged,
    paid,
    toCheck: sum("to_check"),
    balance: charged - paid,
    coming,
  };
}

/** What staying longer than agreed costs, as late_fee() in 0004_money.sql. */
export function lateFee(
  copy: DeskCopy,
  s: CopyStay,
  bill: Pick<CopyBill, "lines"> | undefined,
  now: Date,
): { amount: number; what: string } | null {
  const { rules, timezone } = copy;
  const today = dayOf(now, timezone, rules.day_starts);
  const reach = today > s.from ? today : s.from;
  const price = (s.nights ?? []).filter((n) => n.night <= reach).at(-1)?.price ?? 0;
  const already = (bill?.lines ?? [])
    .filter((l) => l.stay === s.id && l.kind === "late")
    .reduce((t, l) => t + l.amount, 0);
  if (s.day_use) {
    if (!s.leave_by || now <= new Date(s.leave_by)) return null;
    const amount = Math.max(0, s.night_price - price - already);
    return amount > 0 ? { amount, what: "Stayed longer than day use" } : null;
  }
  if (s.from >= today && s.until > today) return null;
  const longer = Math.max(0, nightsBetween(s.until, today));
  const percent =
    now <= atTime(today, rules.check_out_until, timezone)
      ? 0
      : now < atTime(today, rules.late_until, timezone)
        ? rules.late_percent
        : s.until > today
          ? 0
          : 100;
  const amount = Math.max(0, price * longer + Math.round((price * percent) / 100) - already);
  if (amount === 0) return null;
  const until = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  return {
    amount,
    what: `${longer > 0 ? `Stayed ${nightWords(longer)} longer` : "Late check-out"}, until ${until}`,
  };
}

/** Somebody who should come today, or should have come earlier and still can. */
const comesNow = (s: CopyStay, today: string) =>
  s.status === "booked" && s.from <= today && (s.day_use ? s.from === today : s.until > today);

/**
 * The desk now. Every line of work is used once: one that the copy already contains, because
 * it was sent just before the copy was made, changes nothing.
 */
export function deskNow(copy: DeskCopy, work: readonly Work[], now: Date): Desk {
  const { rules, timezone } = copy;
  const stays = copy.stays.map((s) => ({ ...s }));
  const bills = new Map(
    copy.bills.map((b) => [b.booking, { ...b, lines: [...b.lines], payments: [...b.payments] }]),
  );
  const state = new Map(copy.rooms.map((r) => [r.id, r.state]));
  const problems = new Map(copy.rooms.map((r) => [r.id, r.open_problems]));
  const kept = new Set(copy.kept);
  const find = (d: { booking: string; stay: string | null }) =>
    stays.find((s) => (d.stay === null ? s.booking === d.booking : s.id === d.stay));
  const orders = copy.bar ? ordersNow(copy.bar, work) : [];
  // Food of a guest on one day that the company pays, from this device.
  const eaten = new Map<string, number>();
  const inside = (room: string) => stays.some((s) => s.room === room && s.status === "in");

  for (const w of work) {
    const at = new Date(w.at);
    switch (w.kind) {
      case "check_in": {
        const s = find(w.data);
        if (s?.status !== "booked") break;
        s.status = "in";
        s.waiting = false;
        s.room = w.data.room;
        s.leave_by = (
          s.day_use
            ? new Date(at.getTime() + rules.day_use_hours * 3_600_000)
            : atTime(s.until, rules.check_out_until, timezone)
        ).toISOString();
        break;
      }
      case "walk_in": {
        const { data: d } = w;
        kept.delete(d.room);
        if (stays.some((s) => s.booking === d.booking)) break;
        const from = dayOf(at, timezone, rules.day_starts);
        const until = addDays(from, 1);
        stays.push({
          id: d.booking,
          booking: d.booking,
          number: "New",
          guest: d.name,
          phone: d.phone,
          room: d.room,
          from,
          until,
          day_use: false,
          status: "in",
          waiting: false,
          leave_by: atTime(until, rules.check_out_until, timezone).toISOString(),
          arrives_at: null,
          adults: d.adults,
          children: d.children,
          night_price: d.told,
          nights: [{ night: from, price: d.told }],
          local: true,
        });
        bills.set(d.booking, {
          id: d.booking,
          booking: d.booking,
          currency: copy.currency,
          open_rooms: 1,
          lines: [],
          payments: [],
        });
        break;
      }
      case "payment": {
        const { data: d } = w;
        const bill = bills.get(d.booking);
        if (!bill || bill.payments.some((p) => p.id === w.id || p.receipt === d.receipt)) break;
        bill.payments.push({
          id: w.id,
          receipt: d.receipt,
          method: d.method,
          currency: d.currency,
          amount: d.amount,
          counts: countsFor(d.amount, d.currency, bill.currency, d.rate) ?? 0,
          state: d.method === "cash" ? "counted" : "to_check",
          at: w.at,
        });
        break;
      }
      case "extra": {
        const { data: d } = w;
        const bill = bills.get(d.booking);
        if (!bill || bill.lines.some((l) => l.id === w.id)) break;
        const company = stays.find((s) => s.booking === d.booking)?.company;
        const name = copy.extras.find((x) => x.id === d.extra)?.name ?? d.what ?? "";
        bill.lines.push({
          id: w.id,
          kind: "extra",
          what: d.count > 1 ? `${d.count} x ${name}` : name,
          amount: d.told,
          stay: null,
          night: null,
          back: false,
          company: d.extra !== null && (company?.extras.includes(d.extra) ?? false),
        });
        break;
      }
      case "order": {
        const { stay: room, order: id } = w.data;
        const s = stays.find((x) => x.id === room);
        const bill = bills.get(s?.booking ?? "");
        const order = orders.find((o) => o.id === id && o.end?.stay === room);
        if (!s || !bill || !order) break;
        const day = dayOf(at, timezone, rules.day_starts);
        const key = `${s.id} ${day}`;
        const limit = day === copy.day ? s.company?.food_left : s.company?.food_a_day;
        const lines = foodOn(order, s.id, s.company, (limit ?? Infinity) - (eaten.get(key) ?? 0));
        eaten.set(
          key,
          lines.reduce((t, l) => t + (l.company ? l.amount : 0), eaten.get(key) ?? 0),
        );
        bill.lines.push(...lines);
        break;
      }
      case "late": {
        const s = find(w.data);
        const bill = s && bills.get(s.booking);
        const fee = s?.status === "in" ? lateFee(copy, s, bill, at) : null;
        if (s && bill && fee)
          bill.lines.push({
            id: w.id,
            kind: "late",
            what: fee.what,
            amount: fee.amount,
            stay: s.id,
            night: null,
            back: false,
            company: s.company?.room ?? false,
          });
        break;
      }
      case "check_out": {
        const s = find(w.data);
        if (s?.status !== "in") break;
        const bill = bills.get(s.booking);
        // The nights until now stay on the bill after the guest has left.
        if (bill) {
          bill.lines = billAt(copy, bill, [s], at).lines;
          bill.open_rooms -= 1;
        }
        s.status = "out";
        state.set(s.room, "dirty");
        break;
      }
      case "clean":
        if (!inside(w.data.room)) state.set(w.data.room, w.data.state);
        break;
      case "problem":
        if (w.data.room) problems.set(w.data.room, (problems.get(w.data.room) ?? 0) + 1);
        break;
      default:
    }
  }

  const today = dayOf(now, timezone, rules.day_starts);
  const rooms = copy.rooms.map((r): BoardRoom => {
    const s = stays.find((x) => x.room === r.id && x.status === "in");
    const next = stays.find((x) => x.room === r.id && comesNow(x, today));
    return {
      ...r,
      state: state.get(r.id) ?? r.state,
      open_problems: problems.get(r.id) ?? r.open_problems,
      stay_id: s?.id ?? null,
      stay_booking: s?.booking ?? null,
      stay_guest: s?.guest ?? null,
      stay_until: s?.until ?? null,
      stay_day_use: s?.day_use ?? null,
      leave_by: s?.leave_by ?? null,
      next_id: next?.id ?? null,
      next_booking: next?.booking ?? null,
      next_number: next?.number ?? null,
      next_guest: next?.guest ?? null,
      next_from: next?.from ?? null,
      next_until: next?.until ?? null,
      next_day_use: next?.day_use ?? null,
      next_at: next?.arrives_at ?? null,
      next_waiting: next?.waiting ?? null,
      kept_why: kept.has(r.id) && copy.day === today ? null : "Needs the internet",
    };
  });
  return {
    copy,
    now,
    today,
    rooms,
    stays: stays.filter((s) => s.status !== "out"),
    bills: new Map([...bills].map(([id, b]) => [id, billAt(copy, b, stays, now)])),
    // A kept room is kept for one night only.
    kept:
      copy.day === today
        ? rooms.filter((r) => kept.has(r.id) && !r.stay_id && !r.next_id && !r.repair_id)
        : [],
  };
}

/** The nights of the calendar with the guests who came or left since. */
export function nightsNow(desk: Desk): NightRow[] {
  const { copy } = desk;
  const row = (room: string, night: string, s: CopyStay): NightRow => ({
    room_id: room,
    night,
    kind: "booking",
    booking_room_id: s.id,
    booking_rooms: {
      booking_id: s.booking,
      status: s.status,
      guest_name: s.guest,
      day_use: s.day_use,
      bookings: {
        number: s.number,
        hold_until: s.waiting ? "waiting" : null,
        guests: { name: s.guest, phone: s.phone },
      },
    },
  });
  const known = new Map(desk.stays.map((s) => [s.id, s]));
  const rows = copy.nights.flatMap((n): NightRow[] => {
    if (n.kind === "kept")
      return desk.kept.some((r) => r.id === n.room)
        ? [
            {
              room_id: n.room,
              night: n.night,
              kind: "kept",
              booking_room_id: null,
              booking_rooms: null,
            },
          ]
        : [];
    const s = n.stay ? known.get(n.stay) : undefined;
    if (s) return [row(s.room, n.night, s)];
    return [
      {
        room_id: n.room,
        night: n.night,
        kind: n.kind,
        booking_room_id: n.stay,
        booking_rooms: n.stay
          ? {
              // Without a stay in the copy there is no booking to open.
              booking_id: "",
              status: copy.stays.some((x) => x.id === n.stay) ? "out" : (n.status ?? "booked"),
              guest_name: n.name,
              day_use: false,
              bookings: {
                number: "",
                hold_until: n.waiting ? "waiting" : null,
                guests: { name: n.name ?? "", phone: null },
              },
            }
          : null,
      },
    ];
  });
  for (const s of desk.stays.filter((x) => x.local))
    rows.push(...dayRange(s.from, nightsBetween(s.from, s.until)).map((d) => row(s.room, d, s)));
  return rows.sort((a, b) => a.room_id.localeCompare(b.room_id) || a.night.localeCompare(b.night));
}

/** The cleaning list with what was cleaned on this device, and the rooms guests left. */
export function jobsNow(cleaning: readonly Job[], work: readonly Work[], desk?: Desk): Job[] {
  const said = new Map<string, RoomState>();
  for (const w of work) if (w.kind === "clean") said.set(w.data.room, w.data.state);
  if (!desk)
    return cleaning
      .map((j) => {
        const state = said.get(j.room_id);
        return state ? { ...j, state, mine: true } : j;
      })
      .filter((j) => j.state !== "clean");
  const old = new Map(cleaning.map((j) => [j.room_id, j]));
  return desk.rooms
    .filter((r) => (r.stay_id ? leavesToday(r, desk.today) : r.state !== "clean"))
    .map((r) => ({
      room_id: r.id,
      number: r.number,
      type_name: r.type_name,
      floor: r.floor,
      state: r.stay_id ? "dirty" : r.state,
      mine: said.has(r.id) || (old.get(r.id)?.mine ?? false),
      busy: r.stay_id !== null,
      needed_by: r.next_id ? (r.next_at ?? desk.copy.rules.check_in_from) : null,
      open_problems: r.open_problems,
    }))
    .sort((a, b) => (a.needed_by ?? "99").localeCompare(b.needed_by ?? "99"));
}
const leavesToday = (r: BoardRoom, today: string) =>
  r.stay_day_use === true || (r.stay_until ?? "") <= today;

/** The last number this computer wrote on a receipt, as far as anybody here knows. */
export const lastReceipt = (copy: DeskCopy, work: readonly Work[], remembered: number): number =>
  Math.max(
    copy.computer.last_receipt,
    remembered,
    ...work.map((w) =>
      w.kind === "payment" ? Number(/^D\d+-(\d+)$/.exec(w.data.receipt)?.[1] ?? 0) : 0,
    ),
  );

export const receiptNumber = (computer: number, n: number) =>
  `D${computer}-${String(n).padStart(4, "0")}`;

/** May this room leave now? The last one of a booking only when everything is paid. */
export const mustPay = (bill: DeskBill | undefined): number =>
  bill && bill.open_rooms <= 1 ? Math.max(0, bill.balance) : 0;
