// The activity log in words: `activity_log` (packages/db/hotel/migrations/0012_reports.sql)
// returns what changed, this file says it in a sentence. Names come from the records of today,
// so a guest who asked to be forgotten is in no sentence. ID numbers are never in the log.
import type { Activity } from "@corex/product/activity";
import { money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { expenseName } from "./cash";
import { addDays, isDay, shortDay } from "./days";
import { localTime } from "./events";
import { FEATURES, type FeatureId } from "./features";
import { KIND, type MessageKind } from "./messages";
import { methodName } from "./money";
import { ROLE_LABEL, type Role } from "./roles";
import type { HotelDb } from "./supabase";

type Fields = Record<string, unknown>;

export type Change = {
  table: string;
  action: string;
  count: number;
  before: Fields | null;
  after: Fields | null;
  record_id: string | null;
  booking_id: string | null;
  booking: string | null;
  /** The guest or the company it is about. */
  guest: string | null;
  room: string | null;
  bill_id: string | null;
  bill: string | null;
  order: string | null;
  event_id: string | null;
  event: string | null;
};

/** What the page can be narrowed to, with the tables behind each. */
export const AREAS = {
  bookings: {
    label: "Bookings and stays",
    tables: ["bookings", "booking_rooms", "guest_links"],
  },
  guests: { label: "Guests", tables: ["guests", "guest_ids"] },
  money: {
    label: "Bills, payments and discounts",
    tables: ["bills", "bill_lines", "bill_payments", "requests", "extras", "rates"],
  },
  box: {
    label: "Expenses and the cash box",
    tables: ["expenses", "cash_counts", "closed_days"],
  },
  house: { label: "House", tables: ["rooms", "repairs", "found_things"] },
  food: { label: "Restaurant", tables: ["orders", "order_items", "menu_items"] },
  halls: { label: "Halls and events", tables: ["events", "halls", "event_packages"] },
  companies: { label: "Companies", tables: ["companies", "company_prices"] },
  messages: { label: "Messages", tables: ["messages", "message_texts"] },
  setup: {
    label: "Prices, staff and settings",
    tables: [
      "room_types",
      "seasons",
      "rules",
      "settings",
      "features",
      "memberships",
      "desk_computers",
      "announcements",
      "files",
    ],
  },
} as const satisfies Record<string, { label: string; tables: readonly string[] }>;
export type Area = keyof typeof AREAS;
/** Not changes, so they are listed only when the reader asks for them. */
export const LISTS = { views: "ID numbers opened", sign_ins: "Sign-ins" } as const;
export type List = keyof typeof LISTS;

/** When one step touches several tables, the first of these says what happened. */
const FIRST = [
  "requests",
  "closed_days",
  "cash_counts",
  "expenses",
  "events",
  "booking_rooms",
  "bookings",
  "orders",
  "bill_payments",
  "bill_lines",
  "order_items",
  "bills",
  "companies",
  "company_prices",
  "repairs",
  "found_things",
  "messages",
  "guests",
  "guest_ids",
  "guest_links",
  "memberships",
  "features",
  "rules",
  "settings",
  "room_types",
  "rooms",
];
/** In one step, a new or removed record says more than the updates that go with it. */
const ACTIONS = ["create", "delete"];

/** The change that says most about a step. */
export function mainChange(changes: Change[]): Change | undefined {
  const place = (order: string[], value: string) => {
    const i = order.indexOf(value);
    return i < 0 ? order.length : i;
  };
  // A new booking brings its rooms; the booking itself is the news.
  const booked = changes.find((c) => c.table === "bookings" && c.action === "create");
  if (booked && !changes.some((c) => c.table === "requests")) return booked;
  return [...changes].sort(
    (a, b) =>
      place(FIRST, a.table) - place(FIRST, b.table) ||
      place(ACTIONS, a.action) - place(ACTIONS, b.action),
  )[0];
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;
const many = (n: number, one: string, more = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : more}`;
const VERB: Record<string, string> = { create: "added", update: "changed", delete: "removed" };
const amountOf = (r: Fields, key = "amount_minor") =>
  money(Math.abs(Number(r[key] ?? 0)), text(r.currency) ?? "USD");
/** What it is now, when it was something else before. */
const now = (c: Change, key: string) =>
  c.after?.[key] !== c.before?.[key] ? text(c.after?.[key]) : null;
const rec = (c: Change): Fields => c.after ?? c.before ?? {};

const roomOf = (c: Change) => (c.room ? `room ${c.room}` : "a room");
const guestOf = (c: Change) => c.guest ?? "a guest";
const billOf = (c: Change) => {
  const who = c.guest ? ` of ${c.guest}` : "";
  return `the bill ${c.bill ?? c.order ?? ""}${who}`.replace("bill  ", "bill ");
};

function bookingText(c: Change): string {
  const r = rec(c);
  const who = guestOf(c);
  if (c.table === "bookings") {
    if (c.action === "create")
      return r.source === "walk_in" ? `took in ${who}` : `booked for ${who}`;
    return `changed the booking of ${who}`;
  }
  if (c.table === "guest_links") return `made a booking link for ${who}`;
  const rooms = c.count > 1 ? many(c.count, "room") : roomOf(c);
  switch (now(c, "status")) {
    case "in":
      return `checked ${who} into ${rooms}`;
    case "out":
      return `checked ${who} out of ${rooms}`;
    case "cancelled":
      return c.count > 1 ? `cancelled ${rooms} of ${who}` : `cancelled a room of ${who}`;
    case "no_show":
      return `marked that ${who} did not come`;
    case "booked":
      return c.action === "create"
        ? `booked a room for ${who}`
        : `took back the check-in of ${who}`;
  }
  if (now(c, "room_id")) return `gave ${who} ${roomOf(c)}`;
  const until = now(c, "until_date");
  if (until && isDay(until)) return `changed the stay of ${who} to ${shortDay(until)}`;
  return `changed the stay of ${who}`;
}

const ASKED: Record<string, string> = {
  refund: "a refund",
  discount: "a discount",
  cancel_line: "taking something off",
};

function moneyText(c: Change): string {
  const r = rec(c);
  switch (c.table) {
    case "requests": {
      const what = `${ASKED[text(r.kind) ?? ""] ?? "something"}${r.amount_minor ? ` of ${amountOf(r)}` : ""}`;
      const state = c.action === "create" ? null : text(r.state);
      if (state === "approved") return `allowed ${what} on ${billOf(c)}`;
      if (state === "refused") return `refused ${what} on ${billOf(c)}`;
      return `asked for ${what} on ${billOf(c)}`;
    }
    case "bill_payments": {
      const how = methodName(text(r.method) ?? "").toLowerCase();
      if (c.action === "update") {
        if (now(c, "state") === "counted") return `found ${amountOf(r)} ${how} for ${billOf(c)}`;
        if (now(c, "state") === "not_found")
          return `could not find ${amountOf(r)} ${how} for ${billOf(c)}`;
        return `changed a payment on ${billOf(c)}`;
      }
      if (r.kind === "refund") return `gave ${amountOf(r)} ${how} back on ${billOf(c)}`;
      if (r.kind === "correction") return `took back a payment of ${amountOf(r)} on ${billOf(c)}`;
      return `took ${amountOf(r)} ${how} for ${billOf(c)}`;
    }
    case "bill_lines": {
      if (c.count > 1) return `wrote ${many(c.count, "line")} on ${billOf(c)}`;
      const what = text(r.what) ?? "something";
      if (r.reverses_id) return `took "${what}" off ${billOf(c)}`;
      if (r.kind === "discount") return `gave a discount on ${billOf(c)}`;
      return `put "${what}" on ${billOf(c)}`;
    }
    case "bills":
      if (now(c, "sent_at")) return `sent the invoice ${c.bill ?? ""} to ${guestOf(c)}`;
      if (now(c, "left_open_at")) return `let ${guestOf(c)} leave with an open bill`;
      return `${c.action === "create" ? "opened" : "changed"} ${billOf(c)}`;
    case "rates":
      return `set the rate to L$${Number(r.lrd_per_usd ?? 0)} for US$1`;
    default:
      return `${VERB[c.action] ?? "changed"} the extra ${text(r.name) ?? ""}`.trim();
  }
}

function boxText(c: Change): string {
  const r = rec(c);
  if (c.table === "cash_counts")
    return c.action === "create"
      ? "counted the cash"
      : now(c, "note")
        ? "wrote down why the cash is different"
        : "changed the count of the cash";
  if (c.table === "closed_days") return `closed ${shortDay(text(r.day) ?? "")}`;
  const what = `${amountOf(r)} for ${text(r.what) ?? expenseName(text(r.kind) ?? "")}`;
  if (r.reverses_id && c.action === "create") return `took back the expense of ${what}`;
  switch (now(c, "state")) {
    case "waiting":
      return `asked for ${what}`;
    case "approved":
      return `approved ${what}`;
    case "refused":
      return `refused ${what}`;
    case "paid":
      return `paid ${what}`;
  }
  return `changed the expense of ${what}`;
}

function houseText(c: Change): string {
  const r = rec(c);
  if (c.table === "rooms") {
    if (c.count > 1) return `${VERB[c.action] ?? "changed"} ${many(c.count, "room")}`;
    const room = `room ${text(r.number) ?? ""}`;
    if (c.action === "create") return `added ${room}`;
    if (c.after?.active === false && c.before?.active) return `removed ${room}`;
    const state = now(c, "state");
    if (state === "clean") return `marked ${room} as clean`;
    if (state === "cleaning") return `started to clean ${room}`;
    if (state === "dirty") return `marked ${room} to be cleaned`;
    return `changed ${room}`;
  }
  const where = c.room ? `room ${c.room}` : (text(r.place) ?? "the house");
  const what = text(r.what) ?? "something";
  if (c.table === "repairs") {
    if (c.action === "create") return `reported a problem in ${where}: ${what}`;
    if (now(c, "done_at")) return `finished the repair in ${where}: ${what}`;
    if (now(c, "until_date")) return `closed ${where} for a repair`;
    return `changed the repair in ${where}: ${what}`;
  }
  if (c.action === "create") return `found ${what} in ${where}`;
  if (now(c, "state") === "back") return `gave ${what} back`;
  if (now(c, "state")) return `gave ${what} away`;
  return `changed where ${what} is kept`;
}

function foodText(c: Change): string {
  const r = rec(c);
  if (c.table === "menu_items") {
    if (c.count > 1) return `${VERB[c.action] ?? "changed"} ${many(c.count, "line")} of the menu`;
    const name = text(r.name) ?? "something";
    if (c.action === "update" && c.after?.sold_out !== c.before?.sold_out)
      return `marked ${name} as ${c.after?.sold_out ? "sold out" : "there again"}`;
    if (c.after?.active === false) return `took ${name} off the menu`;
    return c.action === "create" ? `put ${name} on the menu` : `changed ${name} on the menu`;
  }
  const order = `the restaurant bill ${c.order ?? ""}`.trim();
  if (c.table === "order_items") {
    if (c.count === 1 && r.reverses_id) return `took ${text(r.name) ?? "something"} off ${order}`;
    return `added to ${order}`;
  }
  switch (now(c, "state")) {
    case "on_room":
      return `put ${order} on room ${text(r.room_number) ?? ""}`.trim();
    case "billed":
      return `closed ${order}`;
    case "cancelled":
      return `cancelled ${order}`;
    case "open":
      return `opened ${order}, ${text(r.place) ?? ""}`;
  }
  return `changed ${order}`;
}

function eventText(c: Change): string {
  const name = c.event ?? "an event";
  if (c.action === "create") return `booked a hall for ${name}`;
  if (now(c, "status") === "cancelled") return `cancelled ${name}`;
  if (now(c, "status") === "booked") return `confirmed ${name}`;
  return `changed ${name}`;
}

function messageText(c: Change): string {
  const kind = KIND[text(rec(c).kind) as MessageKind] as { label: string } | undefined;
  const what = `"${kind?.label ?? "Message"}"`;
  if (c.table === "message_texts") return `changed the text ${what}`;
  const who = guestOf(c);
  if (c.action === "delete") return `put ${what} for ${who} back on the list`;
  if (rec(c).status === "skipped") return `skipped ${what} for ${who}`;
  return `sent ${what} to ${who}`;
}

function setupText(c: Change): string {
  const r = rec(c);
  switch (c.table) {
    case "memberships": {
      const name = text(r.display_name) ?? "a user";
      const role = ROLE_LABEL[r.role as Role] as string | undefined;
      if (c.action === "create") return `gave ${name} the role ${role ?? "of a user"}`;
      if (c.action === "delete") return `took the role ${role ?? "of a user"} from ${name}`;
      if (now(c, "status"))
        return `${r.status === "active" ? "let" : "suspended"} ${name}${r.status === "active" ? " in again" : ""}`;
      return `changed the account of ${name}`;
    }
    case "features": {
      const feature = FEATURES[r.id as FeatureId] as { label: string } | undefined;
      const label = feature?.label ?? "a feature";
      return c.after?.enabled === c.before?.enabled
        ? `changed ${label}`
        : `switched ${label} ${c.after?.enabled ? "on" : "off"}`;
    }
    case "rules":
      return "changed the rules of the house";
    case "settings":
      return "changed the hotel's settings";
    default:
      return r.removed_at ? "removed a front desk computer" : "added a front desk computer";
  }
}

/** Tables whose sentence is only "added / changed / removed" and what it is. */
const THING: Record<string, { one: string; many: string }> = {
  announcements: { one: "the announcement", many: "announcements" },
  company_prices: { one: "an agreed price of", many: "agreed prices" },
  event_packages: { one: "the package", many: "packages" },
  files: { one: "a file", many: "files" },
  halls: { one: "the hall", many: "halls" },
  room_types: { one: "the room type", many: "room types" },
  seasons: { one: "the season", many: "seasons" },
};

const AREA_OF = new Map<string, Area>(
  (Object.keys(AREAS) as Area[]).flatMap((a) => AREAS[a].tables.map((t): [string, Area] => [t, a])),
);

/** What someone did, as the rest of a sentence that starts with their name. */
export function sentence(c: Change): string {
  const verb = VERB[c.action] ?? "changed";
  if (c.action === "login") return "signed in";
  if (c.action === "view") return `opened the ID number of ${guestOf(c)}`;
  switch (c.table) {
    case "guests":
      return `${c.action === "create" ? "added" : "changed"} the guest ${c.guest ?? ""}`.trim();
    case "guest_ids":
      return `${c.action === "delete" ? "removed" : "saved"} the ID number of ${guestOf(c)}`;
    case "companies":
      return `${verb} the company ${c.guest ?? ""}`.trim();
    case "events":
      return eventText(c);
    case "desk_computers":
      return setupText(c);
    case "desk_entries":
      return c.action === "create"
        ? "sent work that was done without internet"
        : "settled work that was done without internet";
  }
  const thing = THING[c.table];
  if (thing) {
    if (c.count > 1) return `${verb} ${many(c.count, thing.many, thing.many)}`;
    const name = text(rec(c).name) ?? text(rec(c).title) ?? c.guest;
    return `${verb} ${thing.one}${name ? ` ${name}` : ""}`;
  }
  switch (AREA_OF.get(c.table)) {
    case "bookings":
      return bookingText(c);
    case "money":
      return moneyText(c);
    case "box":
      return boxText(c);
    case "house":
      return houseText(c);
    case "food":
      return foodText(c);
    case "messages":
      return messageText(c);
    case "setup":
      return setupText(c);
    default:
      return `${verb} ${many(c.count, "record")} (${c.table.replaceAll("_", " ")})`;
  }
}

/** The fields worth showing when one record changed; ids and personal details stay out. */
const FIELD: Record<string, Record<string, string>> = {
  room_types: {
    name: "Name",
    price_minor: "A night",
    weekend_minor: "A weekend night",
    day_use_minor: "Day use",
    sleeps: "Guests",
  },
  rooms: { number: "Number", floor: "Floor" },
  menu_items: { name: "Name", price_minor: "Price", part: "Part of the menu" },
  extras: { name: "Name", price_minor: "Price" },
  halls: { name: "Name", people: "People", hour_minor: "An hour", day_minor: "A day" },
  event_packages: { name: "Name", price_minor: "Price" },
  company_prices: { price_minor: "Price", until_date: "Until" },
  seasons: { name: "Name", from_date: "From", until_date: "Until", percent: "Percent" },
  booking_rooms: { from_date: "From", until_date: "Until" },
  rules: {
    front_discount_percent: "Discount the front desk may give, %",
    manager_discount_percent: "Discount the Manager may give, %",
    manager_expense_usd_minor: "Expenses the Manager may approve",
    late_percent: "Leaving late costs, % of a night",
    free_cancel_days: "Days before arrival to cancel for free",
    tax_name: "Tax",
    tax_percent: "Tax, %",
    kept_rooms: "Walk-in rooms kept for the front desk computer",
    online_pay_to: "Where guests send a deposit",
  },
  settings: { org_name: "Name", address: "Address", phone: "Phone", email: "Email" },
  memberships: { display_name: "Name" },
};

function shown(key: string, record: Fields): string {
  const value = record[key];
  if (value === null || value === undefined || value === "") return "empty";
  if (key.endsWith("_minor")) return money(Number(value), text(record.currency) ?? "USD");
  if (typeof value === "string" && isDay(value)) return shortDay(value);
  const s = typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
  return s.length > 160 ? `${s.slice(0, 160)}...` : s;
}

export function differences(c: Change): Activity["details"] {
  const { before, after } = c;
  const fields = FIELD[c.table];
  if (c.count !== 1 || !before || !after || !fields) return [];
  return Object.entries(fields).flatMap(([key, label]) =>
    key in after && before[key] !== after[key]
      ? [{ label, from: shown(key, before), to: shown(key, after) }]
      : [],
  );
}

/** The page of the record, where there is one. */
function pageOf(c: Change): string | null {
  if (c.bill_id && AREA_OF.get(c.table) === "money") return `/bills/${c.bill_id}`;
  if (c.event_id) return `/halls/${c.event_id}`;
  if (c.booking_id) return `/bookings/${c.booking_id}`;
  const id = text(c.after?.id);
  if (c.count === 1 && id && c.table === "orders") return `/orders/${id}`;
  if (c.count === 1 && id && c.table === "companies") return `/companies/${id}`;
  if (c.count === 1 && id && c.table === "guests" && c.guest) return `/guests/${id}`;
  const pages: Record<string, string> = {
    expenses: "/expenses",
    cash_counts: "/close",
    closed_days: "/close",
    repairs: "/repairs",
    found_things: "/found",
    menu_items: "/menu",
    room_types: "/prices",
    seasons: "/prices",
    halls: "/prices",
    event_packages: "/prices",
  };
  return pages[c.table] ?? (AREA_OF.get(c.table) === "setup" ? "/settings" : null);
}

type LogRow = {
  at: string;
  actor_id: string | null;
  actor_name: string | null;
  /** `Change[]`, which the database can only describe as JSON. */
  changes: unknown;
};

function actor(row: LogRow, main: Change | undefined): string {
  if (row.actor_name) return row.actor_name;
  if (row.actor_id) return "Somebody who left";
  // Guests have no account: what they do on the booking page comes through the server.
  return main && ["bookings", "guest_links", "bill_payments"].includes(main.table)
    ? "A guest"
    : "The system";
}

/** Why, where somebody had to write it down. */
function reasonOf(c: Change): string | null {
  const r = c.after ?? {};
  if (c.table === "bill_lines" && r.kind === "discount") return text(r.what);
  // Only what belongs to this step, not a reason from an earlier one.
  const of = (key: string) => (c.action === "create" || now(c, key) ? text(r[key]) : null);
  return (
    of("decided_note") ??
    of("reason") ??
    of("left_open_reason") ??
    of("done_note") ??
    of("closed_note") ??
    (c.table === "cash_counts" || c.table === "closed_days" ? of("note") : null)
  );
}

/** A row of the log in words. */
export function describe(row: LogRow): Activity {
  const main = mainChange((Array.isArray(row.changes) ? row.changes : []) as Change[]);
  return {
    at: row.at,
    who: actor(row, main),
    what: main ? sentence(main) : "changed something",
    href: main ? pageOf(main) : null,
    reason: main ? reasonOf(main) : null,
    details: main ? differences(main) : [],
  };
}

const PAGE = 40;

export type ActivityFilters = {
  /** A day. */
  from?: string;
  to?: string;
  /** Older than this moment. */
  before?: string;
  person?: string;
  area?: Area | List;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Filters from the page's address; anything unknown is ignored. */
export function activityFilters(params: Record<string, string | undefined>): ActivityFilters {
  const { from, to, before, person, area } = params;
  return {
    ...(isDay(from) ? { from } : {}),
    ...(isDay(to) ? { to } : {}),
    ...(before && !Number.isNaN(Date.parse(before)) ? { before } : {}),
    ...(person && UUID.test(person) ? { person } : {}),
    ...(area && (Object.hasOwn(AREAS, area) || Object.hasOwn(LISTS, area))
      ? { area: area as Area | List }
      : {}),
  };
}

const isList = (area?: Area | List): area is List => !!area && Object.hasOwn(LISTS, area);

/** The first and the last moment of a calendar day where the hotel is. */
export function dayBounds(day: string, timezone: string): { start: string; end: string } {
  const midnight = (d: string) => {
    const wall = Date.parse(`${d}T00:00:00Z`);
    const there = localTime(new Date(wall), timezone);
    return new Date(2 * wall - Date.parse(`${there.day}T${there.time}:00Z`)).toISOString();
  };
  return { start: midnight(day), end: midnight(addDays(day, 1)) };
}

/** A page of the log, and where the next one starts. `from` and `before` are moments here. */
export async function loadActivity(
  db: HotelDb,
  f: Omit<ActivityFilters, "to">,
): Promise<{ entries: Activity[]; older: string | null }> {
  const found = rows(
    await db.rpc("activity_log", {
      p_list: isList(f.area) ? f.area : "changes",
      ...(f.from ? { p_from: f.from } : {}),
      ...(f.before ? { p_before: f.before } : {}),
      ...(f.person ? { p_actor: f.person } : {}),
      ...(f.area && !isList(f.area) ? { p_tables: [...AREAS[f.area].tables] } : {}),
      p_limit: PAGE + 1,
    }),
  );
  const page = found.slice(0, PAGE);
  return {
    entries: page.map(describe),
    older: found.length > PAGE ? (page.at(-1)?.at ?? null) : null,
  };
}
