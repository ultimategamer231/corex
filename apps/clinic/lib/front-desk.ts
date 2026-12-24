// What the front desk shows about each patient in the queue (docs/clinic-plan.md, H2). The
// rules themselves are in the database (`send_to_doctor`, `fee_due`, `start_encounter`).
import { money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import type { ClinicDb } from "./supabase";

export type DoctorAnswer = "waiting" | "accepted" | "declined" | "moved";
export type DoctorRequest = {
  id: string;
  doctor_id: string;
  answer: string;
  note: string | null;
  asked_at: string;
};

/** The request that holds the patient now, or the last "no" so somebody else can be asked. */
export function currentRequest(requests: readonly DoctorRequest[]): {
  open: DoctorRequest | null;
  declined: DoctorRequest | null;
} {
  const newest = [...requests].sort((a, b) => b.asked_at.localeCompare(a.asked_at));
  const open = newest.find((r) => r.answer === "waiting" || r.answer === "accepted") ?? null;
  return { open, declined: !open && newest[0]?.answer === "declined" ? newest[0] : null };
}

export type Fee = { text: string; billed: boolean };

/** The consultation fees that keep somebody waiting, by queue entry. */
export async function loadFees(db: ClinicDb): Promise<Map<string, Fee>> {
  const list = rows(await db.rpc("queue_fees"));
  return new Map(
    list.map((f) => [
      f.queue_entry_id,
      { text: money(f.amount_minor, f.currency), billed: f.billed },
    ]),
  );
}

export type NowState = {
  label: string;
  variant: "warning" | "info" | "brand" | "danger" | "neutral";
};

/** One word for where the patient is. */
export function nowState(
  entry: { status: string; encounter_id: string | null; vitals_at: string | null },
  fee?: Fee,
): NowState {
  if (entry.status === "done") return { label: "Left", variant: "neutral" };
  if (entry.encounter_id) return { label: "With doctor", variant: "brand" };
  if (entry.status === "with_nurse") return { label: "With nurse", variant: "info" };
  if (fee) return { label: "Pay first", variant: "danger" };
  if (entry.vitals_at) return { label: "Seen by nurse", variant: "brand" };
  return { label: "Waiting", variant: "warning" };
}

export type DoctorLoad = {
  id: string;
  name: string;
  waiting: number;
  inVisit: number;
  minutes: number;
};

export async function loadDoctors(db: ClinicDb): Promise<DoctorLoad[]> {
  return rows(await db.rpc("doctors_load")).map((d) => ({
    id: d.user_id,
    name: d.display_name,
    waiting: d.waiting,
    inVisit: d.in_visit,
    minutes: d.minutes,
  }));
}

/** "3 waiting, about 45 minutes", "Free now". */
export function loadText({ waiting, inVisit, minutes }: DoctorLoad): string {
  if (waiting === 0 && inVisit === 0) return "Free now";
  const who = waiting > 0 ? `${waiting} waiting` : "In a visit";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const time = [
    hours ? `${hours} hour${hours === 1 ? "" : "s"}` : null,
    rest ? `${rest} minutes` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return time ? `${who}, about ${time}` : who;
}

/** Emergencies first, then whoever came first. */
export function byUrgency<T extends { emergency_at: string | null; arrived_at: string }>(
  entries: readonly T[],
): T[] {
  return [...entries].sort((a, b) => {
    if (Boolean(a.emergency_at) !== Boolean(b.emergency_at)) return a.emergency_at ? -1 : 1;
    const [x, y] = [a.emergency_at ?? a.arrived_at, b.emergency_at ?? b.arrived_at];
    return x.localeCompare(y);
  });
}

/** The patient number inside a scanned card, or null for any other code. */
export function cardNumber(text: string): string | null {
  const t = text.trim();
  // The letters in front are the center's own (settings), then the year and the number.
  return /^[\p{L}\d_-]{1,20}-\d{4}-\d{5}$/u.test(t) ? t : null;
}
