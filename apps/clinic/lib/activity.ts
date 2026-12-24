// The activity history in words: `activity_log` (packages/db/clinic/migrations/0012_reports.sql)
// returns what changed, this file says it in a sentence. It never says anything medical: which
// test, which medicine or why somebody came stays with those who care for the patient (CLN-01).
import type { Activity } from "@corex/product/activity";
import { date, money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { METHODS } from "./clinic";
import type { ClinicDb } from "./supabase";
import { FEATURES, type FeatureId } from "./features";
import { ROLE_LABEL, type Role } from "./roles";

type Fields = Record<string, unknown>;

export type Change = {
  table: string;
  action: string;
  count: number;
  before: Fields | null;
  after: Fields | null;
  reason: string | null;
  record_id: string | null;
  patient_id: string | null;
  patient: string | null;
};

/** What the page can be narrowed to, with the tables behind each. */
export const AREAS = {
  patients: { label: "Patient records", tables: ["patients", "files"] },
  desk: {
    label: "Front desk and appointments",
    tables: [
      "appointments",
      "bookings",
      "queue_entries",
      "doctor_requests",
      "encounters",
      "reminders",
    ],
  },
  money: {
    label: "Bills and payments",
    tables: [
      "payments",
      "refunds",
      "bill_reductions",
      "invoices",
      "deposits",
      "deposit_uses",
      "charges",
    ],
  },
  care: {
    label: "Wards and treatment plans",
    tables: ["admissions", "bed_stays", "beds", "treatment_plans", "plan_parts", "plan_sessions"],
  },
  pharmacy: { label: "Pharmacy stock", tables: ["medicines", "deliveries", "ward_rounds"] },
  setup: {
    label: "Prices, staff and settings",
    tables: [
      "memberships",
      "settings",
      "clinic_rules",
      "features",
      "services",
      "lab_fields",
      "wards",
      "opening_hours",
      "days_off",
      "booking_doctors",
      "announcements",
    ],
  },
} as const satisfies Record<string, { label: string; tables: readonly string[] }>;
export type Area = keyof typeof AREAS;
/** Not changes, so they are listed only when the reader asks for them. */
export const LISTS = { views: "Records opened", sign_ins: "Sign-ins" } as const;
export type List = keyof typeof LISTS;

/** When one step touches several tables, the first of these says what happened. */
const FIRST = [
  "refunds",
  "payments",
  "bill_reductions",
  "deposits",
  "invoices",
  "bookings",
  "admissions",
  "bed_stays",
  "treatment_plans",
  "plan_sessions",
  "doctor_requests",
  "encounters",
  "queue_entries",
  "appointments",
  "patients",
  "deliveries",
  "medicines",
  "memberships",
  "features",
  "clinic_rules",
  "settings",
  "services",
];
/** In one step, a new or voided record says more than the updates that go with it. */
const ACTIONS = ["create", "void", "delete"];

/** The change that says most about a step. */
export function mainChange(changes: Change[]): Change | undefined {
  const place = (order: string[], value: string) => {
    const i = order.indexOf(value);
    return i < 0 ? order.length : i;
  };
  return [...changes].sort(
    (a, b) =>
      place(FIRST, a.table) - place(FIRST, b.table) ||
      place(ACTIONS, a.action) - place(ACTIONS, b.action),
  )[0];
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value : null;
const list = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
const VERB: Record<string, string> = {
  create: "added",
  update: "changed",
  delete: "removed",
  void: "voided",
};
const amountOf = (r: Fields, key = "amount_minor") =>
  money(Number(r[key] ?? 0), text(r.currency) ?? "USD");
const became = (c: Change, key: string) =>
  c.after && c.after[key] && !c.before?.[key] ? c.after[key] : null;

/** Tables whose sentence is only "added / changed / removed" and what it is. */
const THING: Record<string, { one: string; many: string }> = {
  announcements: { one: "the announcement", many: "announcements" },
  beds: { one: "the bed", many: "beds" },
  booking_doctors: { one: "the days of a doctor for online booking", many: "online booking days" },
  days_off: { one: "a day off", many: "days off" },
  files: { one: "a file", many: "files" },
  lab_fields: { one: "what a test measures", many: "lines of what a test measures" },
  medicines: { one: "the medicine", many: "medicines" },
  opening_hours: { one: "the opening hours", many: "opening hours" },
  plan_parts: { one: "a payment of a treatment plan", many: "payments of a treatment plan" },
  reminders: { one: "a reminder", many: "reminders" },
  services: { one: "the price of", many: "prices" },
  wards: { one: "the ward", many: "wards" },
};

function moneyText(c: Change): string {
  const r = c.after ?? c.before ?? {};
  const who = c.patient ?? "a patient";
  const status = text(c.after?.status);
  switch (c.table) {
    case "payments": {
      const method = METHODS[r.method as keyof typeof METHODS] ?? "";
      const payment = `${amountOf(r)}${method ? ` ${method.toLowerCase()}` : ""} from ${who}`;
      return c.action === "void" || status === "void"
        ? `cancelled a payment of ${payment}`
        : `took ${payment}`;
    }
    case "refunds":
      if (c.action === "create") return `asked for a refund of ${amountOf(r)} for ${who}`;
      if (status === "approved") return `approved a refund of ${amountOf(r)} for ${who}`;
      if (status === "refused") return `refused a refund of ${amountOf(r)} for ${who}`;
      if (status === "withdrawn") return `took back a refund request for ${who}`;
      return `changed a refund for ${who}`;
    case "bill_reductions":
      return `${r.kind === "discount" ? "gave a discount" : "took something off the bill"} of ${who}`;
    case "deposits":
      if (c.action === "create") return `noted a deposit of ${amountOf(r)} for ${who}`;
      if (became(c, "returned_at"))
        return `gave ${amountOf(r, "returned_minor")} of a deposit back to ${who}`;
      if (status === "confirmed" && c.before?.status !== "confirmed")
        return `confirmed a deposit of ${amountOf(r)} for ${who}`;
      if (status === "not_found") return `could not find a deposit of ${amountOf(r)} for ${who}`;
      return `changed a deposit of ${who}`;
    default: {
      const n = c.after?.number ?? c.before?.number;
      const bill = typeof n === "number" ? `bill No. ${n}` : "a bill";
      if (c.count > 1) return `made ${list(c.count, "bill")}`;
      if (c.action === "void" || status === "void") return `voided ${bill} for ${who}`;
      if (status === "issued" && c.before?.status !== "issued" && c.before?.status !== "paid")
        return `made ${bill} for ${who}`;
      return `changed ${bill} for ${who}`;
    }
  }
}

function deskText(c: Change, timezone: string): string {
  const who = c.patient ?? "a patient";
  const status = text(c.after?.status);
  const when = text((c.after ?? c.before)?.starts_at);
  const day = when
    ? ` on ${new Intl.DateTimeFormat("en-GB", { timeZone: timezone, day: "numeric", month: "long" }).format(new Date(when))}`
    : "";
  switch (c.table) {
    case "appointments":
      if (c.action === "create") return `booked ${who}${day}`;
      if (status !== c.before?.status) {
        if (status === "cancelled") return `cancelled the appointment of ${who}${day}`;
        if (status === "no_show") return `marked that ${who} did not come${day}`;
      }
      return `changed the appointment of ${who}${day}`;
    case "bookings":
      return c.action === "create"
        ? `booked online: ${text(c.after?.full_name) ?? who}`
        : `checked the online booking of ${text(c.after?.full_name) ?? who}`;
    case "queue_entries":
      if (c.action === "create") return `put ${who} in the queue`;
      if (became(c, "emergency_at")) return `marked ${who} as an emergency`;
      if (status === "done" && !c.after?.encounter_id) return `took ${who} out of the queue`;
      return `moved ${who} on in the queue`;
    case "doctor_requests": {
      const answer = text(c.after?.answer);
      if (c.action === "create") return `sent ${who} to a doctor`;
      if (answer === "accepted") return `accepted ${who}`;
      if (answer === "declined") return `could not see ${who}`;
      return `sent ${who} to another doctor`;
    }
    default:
      if (c.action === "create") return `started a visit with ${who}`;
      return status === "closed" ? `closed the visit of ${who}` : `changed the visit of ${who}`;
  }
}

function careText(c: Change): string {
  const who = c.patient ?? "a patient";
  const status = text(c.after?.status);
  switch (c.table) {
    case "admissions":
      if (c.action === "create") return `asked for a bed for ${who}`;
      if (became(c, "left_at")) return `noted that ${who} left the ward`;
      if (became(c, "leaving_at")) return `said that ${who} can leave`;
      if (became(c, "cancelled_at")) return `cancelled the bed for ${who}`;
      if (became(c, "admitted_at")) return `gave ${who} a bed`;
      return `changed the stay of ${who}`;
    case "bed_stays":
      return `moved ${who} to another bed`;
    case "plan_sessions":
      return `noted a session of the treatment plan of ${who}`;
    default:
      if (c.action === "create") return `wrote a treatment plan for ${who}`;
      if (status !== c.before?.status) {
        if (status === "offered") return `offered ${who} a treatment plan`;
        if (status === "accepted" || status === "active")
          return `noted that ${who} agreed to the treatment plan`;
        if (status === "declined") return `noted that ${who} declined the treatment plan`;
        if (status === "stopped") return `stopped the treatment plan of ${who}`;
        if (status === "finished") return `finished the treatment plan of ${who}`;
      }
      return `changed the treatment plan of ${who}`;
  }
}

function setupText(c: Change): string {
  const r = c.after ?? c.before ?? {};
  switch (c.table) {
    case "memberships": {
      const name = text(r.display_name) ?? "a member";
      const role = ROLE_LABEL[r.role as Role] as string | undefined;
      if (c.action === "create") return `gave ${name} the role ${role ?? "of a member"}`;
      if (c.action === "delete") return `took the role ${role ?? "of a member"} from ${name}`;
      return `changed the account of ${name}`;
    }
    case "features": {
      const feature = FEATURES[r.id as FeatureId] as { label: string } | undefined;
      const label = feature?.label ?? "a feature";
      if (c.after?.enabled !== c.before?.enabled)
        return `switched ${label} ${c.after?.enabled ? "on" : "off"}`;
      return `changed ${label}`;
    }
    case "clinic_rules":
      return "changed how the clinic works";
    default:
      return "changed the clinic settings";
  }
}

function patientText(c: Change): string {
  if (c.count > 1) return `${VERB[c.action] ?? "changed"} ${list(c.count, "patient")}`;
  const r = c.after ?? c.before ?? {};
  const name = [text(r.first_name), text(r.last_name)].filter(Boolean).join(" ") || "a patient";
  if (c.action === "create") return `registered ${name}`;
  if (became(c, "died_on")) return `noted that ${name} has died`;
  return `changed the record of ${name}`;
}

/** What someone did, as the rest of a sentence that starts with their name. */
export function sentence(c: Change, timezone = "UTC"): string {
  const verb = VERB[c.action] ?? "changed";
  if (c.action === "login") return "signed in";
  if (c.action === "view") {
    const who = c.patient ?? "a patient";
    if (c.table === "encounters") return `opened a visit of ${who}`;
    if (c.table === "admissions") return `opened the stay of ${who} in the ward`;
    return `opened the record of ${who}`;
  }
  switch (c.table) {
    case "payments":
    case "refunds":
    case "bill_reductions":
    case "deposits":
    case "invoices":
      return moneyText(c);
    case "appointments":
    case "bookings":
    case "queue_entries":
    case "doctor_requests":
    case "encounters":
      return deskText(c, timezone);
    case "admissions":
    case "bed_stays":
    case "treatment_plans":
    case "plan_sessions":
      return careText(c);
    case "patients":
      return patientText(c);
    case "memberships":
    case "features":
    case "clinic_rules":
    case "settings":
      return setupText(c);
    case "charges":
      // What it was for can say what somebody has, so only that there is something to pay.
      return c.count === 1 && c.patient
        ? `${verb} something to pay for ${c.patient}`
        : `${verb} ${list(c.count, "line")} to pay`;
    case "deliveries": {
      const from = text(c.after?.supplier);
      return `added a delivery of medicines${from ? ` from ${from}` : ""}`;
    }
    case "ward_rounds":
      return "brought medicines to a ward";
  }
  const thing = THING[c.table];
  if (!thing) return `${verb} ${list(c.count, "record")} (${c.table.replaceAll("_", " ")})`;
  if (c.count > 1) return `${verb} ${list(c.count, thing.one, thing.many)}`;
  const name = text((c.after ?? c.before)?.title) ?? text((c.after ?? c.before)?.name);
  return `${verb} ${thing.one}${name ? ` ${name}` : ""}`;
}

/** The fields worth showing when one record changed; ids, and what is medical, stay out. */
const FIELD: Record<string, Record<string, string>> = {
  patients: {
    first_name: "First name",
    middle_name: "Middle name",
    last_name: "Last name",
    sex: "Sex",
    date_of_birth: "Date of birth",
    phone: "Phone",
    address: "Address",
    next_of_kin_name: "Next of kin",
    next_of_kin_phone: "Phone of the next of kin",
  },
  services: { name: "Name", price_minor: "Price" },
  medicines: { name: "Name", price_minor: "Price", low_at: "Order when only" },
  settings: { org_name: "Name", address: "Address", phone: "Phone", email: "Email" },
  memberships: { display_name: "Name" },
  wards: { name: "Name" },
  beds: { name: "Name" },
};

function shown(key: string, record: Fields): string {
  const value = record[key];
  if (value === null || value === undefined || value === "") return "empty";
  if (key.endsWith("_minor")) return money(Number(value), text(record.currency) ?? "USD");
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return date(value);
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

/** Pages the Admin may open. */
function pageOf(c: Change): string | null {
  const id = text(c.after?.id) ?? text(c.before?.id);
  const bill = c.table === "invoices" ? id : text((c.after ?? c.before)?.invoice_id);
  if (c.count === 1 && bill && c.table !== "charges") return `/billing/${bill}`;
  if (c.table === "deliveries" || c.table === "ward_rounds") return "/pharmacy/changes";
  if (["services", "memberships", "features", "wards", "clinic_rules"].includes(c.table))
    return "/settings";
  if (c.table === "appointments" && id && c.count === 1) return `/appointments/${id}`;
  return c.count === 1 && c.patient_id ? `/patients/${c.patient_id}` : null;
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
  if (row.actor_id) return "Someone who has left";
  // Patients have no account: what they do online comes through the server.
  return main && ["bookings", "appointments", "deposits"].includes(main.table)
    ? "A patient"
    : "The system";
}

/** Why, where somebody had to write it down. */
function reasonOf(c: Change): string | null {
  if (!["refunds", "payments", "bill_reductions", "invoices", "deposits"].includes(c.table))
    return null;
  const r = c.after ?? {};
  return (
    text(c.reason) ??
    text(r.return_reason) ??
    text(r.decision_note) ??
    text(r.reason) ??
    text(r.void_reason)
  );
}

/** A row of the log in words. */
export function describe(row: LogRow, timezone = "UTC"): Activity {
  const main = mainChange((Array.isArray(row.changes) ? row.changes : []) as Change[]);
  return {
    at: row.at,
    who: actor(row, main),
    what: main ? sentence(main, timezone) : "changed something",
    href: main ? pageOf(main) : null,
    reason: main ? reasonOf(main) : null,
    details: main ? differences(main) : [],
  };
}

export const PAGE = 40;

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
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Filters from the page's address; anything unknown is ignored. */
export function activityFilters(params: Record<string, string | undefined>): ActivityFilters {
  const { from, to, before, person, area } = params;
  const isDay = (v?: string) => v !== undefined && DAY.test(v) && !Number.isNaN(Date.parse(v));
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

/** A page of the log, and where the next one starts. `from` and `before` are moments here. */
export async function loadActivity(
  db: ClinicDb,
  timezone: string,
  f: Omit<ActivityFilters, "to"> & { limit?: number } = {},
): Promise<{ entries: Activity[]; older: string | null }> {
  const limit = f.limit ?? PAGE;
  const found = rows(
    await db.rpc("activity_log", {
      p_list: isList(f.area) ? f.area : "changes",
      ...(f.from ? { p_from: f.from } : {}),
      ...(f.before ? { p_before: f.before } : {}),
      ...(f.person ? { p_actor: f.person } : {}),
      ...(f.area && !isList(f.area) ? { p_tables: [...AREAS[f.area].tables] } : {}),
      p_limit: limit + 1,
    }),
  );
  const page = found.slice(0, limit);
  return {
    entries: page.map((r) => describe(r, timezone)),
    older: found.length > limit ? (page.at(-1)?.at ?? null) : null,
  };
}
