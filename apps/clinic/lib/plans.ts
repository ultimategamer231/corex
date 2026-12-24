// Treatment plans (docs/clinic-plan.md, H5): care over several visits, billed only after the
// patient says yes (CLN-19).
import { whatsappLink, whatsappNumber } from "@corex/core/phone";
import { money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import type { BadgeProps } from "@corex/ui/components/badge";
import type { ClinicDb } from "./supabase";

export const PLAN_STATUS: Record<string, { label: string; variant: BadgeProps["variant"] }> = {
  offered: { label: "Waiting for an answer", variant: "warning" },
  thinking: { label: "Thinks about it", variant: "warning" },
  accepted: { label: "Accepted", variant: "brand" },
  declined: { label: "Said no", variant: "neutral" },
  finished: { label: "Finished", variant: "neutral" },
  stopped: { label: "Stopped", variant: "neutral" },
};
/** Still something to do for somebody. */
export const OPEN_PLANS = ["offered", "thinking", "accepted"];

export type PlanItem = {
  id: string;
  position: number;
  kind: string;
  description: string;
  note: string | null;
  quantity: number;
  unit_price_minor: number;
  given_at: string | null;
};
export type PlanSession = {
  id: string;
  item_id: string;
  number: number;
  done_at: string | null;
  charge_id: string | null;
  appointments: {
    id: string;
    starts_at: string;
    clinician_id: string;
    status: string;
  } | null;
};
export type Plan = {
  id: string;
  patient_id: string;
  encounter_id: string;
  doctor_id: string;
  currency: string;
  status: string;
  answered_at: string | null;
  pay_how: string | null;
  sent_at: string | null;
  finished_at: string | null;
  stopped_at: string | null;
  stop_reason: string | null;
  created_at: string;
  plan_items: PlanItem[];
  plan_sessions: PlanSession[];
};
export const PLAN_COLUMNS =
  "id, patient_id, encounter_id, doctor_id, currency, status, answered_at, pay_how, sent_at, finished_at, stopped_at, stop_reason, created_at, " +
  "plan_items(id, position, kind, description, note, quantity, unit_price_minor, given_at), " +
  "plan_sessions(id, item_id, number, done_at, charge_id, appointments(id, starts_at, clinician_id, status))";

/** A plan as the database returns it, with its rows in the order of the doctor. */
export function sorted<T extends Plan>(plan: T): T {
  const place = new Map(plan.plan_items.map((i) => [i.id, i.position]));
  return {
    ...plan,
    plan_items: [...plan.plan_items].sort((a, b) => a.position - b.position),
    plan_sessions: [...plan.plan_sessions].sort(
      (a, b) => (place.get(a.item_id) ?? 0) - (place.get(b.item_id) ?? 0) || a.number - b.number,
    ),
  };
}

export async function patientPlans(
  db: ClinicDb,
  patientId: string,
  { openOnly = false } = {},
): Promise<Plan[]> {
  let query = db.from("treatment_plans").select(PLAN_COLUMNS).eq("patient_id", patientId);
  if (openOnly) query = query.in("status", OPEN_PLANS);
  const found = await query.order("created_at", { ascending: false }).order("id").limit(20);
  return (rows(found) as unknown as Plan[]).map(sorted);
}

export const planTotal = (items: Pick<PlanItem, "quantity" | "unit_price_minor">[]): number =>
  items.reduce((sum, i) => sum + i.quantity * Number(i.unit_price_minor), 0);

/** "Physiotherapy session (PHYS)" is "Physiotherapy session" for people. */
export const plainName = (description: string) => description.replace(/ \([^()]*\)$/, "");

/** "6 times Physiotherapy session, Back support belt". */
export const planSummary = (items: Pick<PlanItem, "quantity" | "description">[]): string =>
  items
    .map((i) => `${i.quantity > 1 ? `${i.quantity} times ` : ""}${plainName(i.description)}`)
    .join(", ");

export type SessionState = "done" | "here" | "booked" | "open";
export function sessionState(s: PlanSession): SessionState {
  if (s.done_at) return "done";
  if (s.appointments?.status === "checked_in") return "here";
  return s.appointments?.status === "booked" ? "booked" : "open";
}

export const doneCount = (sessions: PlanSession[]) => sessions.filter((s) => s.done_at).length;

/** The session to do now: the one the patient came for, else the first one left. */
export const nextSession = (sessions: PlanSession[]): PlanSession | undefined =>
  sessions.find((s) => sessionState(s) === "here") ?? sessions.find((s) => !s.done_at);

// Paying in parts ----------------------------------------------------------------------

export const MAX_PARTS = 12;

/** The same day some months later, or the last day of a shorter month. */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Equal payments, one a month, in whole dollars when possible; the first takes the rest. */
export function splitParts(
  total: number,
  count: number,
  today: string,
): { due_on: string; amount_minor: number }[] {
  const whole = Math.floor(total / count / 100) * 100;
  const each = whole > 0 ? whole : Math.floor(total / count);
  return Array.from({ length: count }, (_, i) => ({
    due_on: addMonths(today, i),
    amount_minor: i === 0 ? total - each * (count - 1) : each,
  }));
}

/** WhatsApp with the offer already typed, or null without a usable number. */
export function offerLink(
  phone: string | null,
  {
    patient,
    org,
    plan,
  }: { patient: string; org: string; plan: Pick<Plan, "currency" | "plan_items"> },
): string | null {
  const number = whatsappNumber(phone);
  if (!number) return null;
  const lines = plan.plan_items.map(
    (i) =>
      `${i.quantity} x ${plainName(i.description)}: ${money(i.quantity * Number(i.unit_price_minor), plan.currency)}`,
  );
  return whatsappLink(
    number,
    [
      `Good day ${patient}, this is the treatment plan from ${org}:`,
      ...lines,
      `Total: ${money(planTotal(plan.plan_items), plan.currency)}`,
      "Nothing is billed until you say yes. Reply here or call us with any question.",
    ].join("\n"),
  );
}
