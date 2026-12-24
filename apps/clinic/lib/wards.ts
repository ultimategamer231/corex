// Wards and beds (docs/clinic-plan.md, H7). The rules are in the database: one bed for one
// patient, who may give a bed, each night once. Here is what the screens show.
import { money } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { cache } from "react";
import { dateOf } from "./clinic";
import { getFeatures } from "./feature-state";
import { FRONT_DESK } from "./roles";
import { getSession, memberHas } from "./session";
import type { ClinicDb } from "./supabase";

export const LEAVING = {
  home: "Going home",
  other_hospital: "To another hospital",
  against_advice: "Against medical advice",
  died: "Has died",
} as const;
export type Leaving = keyof typeof LEAVING;
export const LEAVING_IDS = Object.keys(LEAVING) as [Leaving, ...Leaving[]];

/** After the stay: "Went home". */
const LEFT: Record<Leaving, string> = {
  home: "Went home",
  other_hospital: "Went to another hospital",
  against_advice: "Left against medical advice",
  died: "Died",
};
const isLeaving = (how: string | null): how is Leaving => how !== null && how in LEAVING;

/** How the patient leaves, or left; empty while nobody said so. */
export function leavingText(how: string | null, left = false): string {
  if (!isLeaving(how)) return "";
  return left ? LEFT[how] : LEAVING[how];
}

/** On the board, where everybody walks past: no word about how. */
export const leavingBadge = (how: string | null): string | null =>
  isLeaving(how) ? (how === "home" ? "Going home" : "Leaving") : null;

/** The day the patient came is day 1. */
export function dayOfStay(admittedAt: string, today: string, timezone: string): number {
  const from = Date.parse(`${dateOf(admittedAt, timezone)}T00:00:00Z`);
  return Math.max(1, Math.round((Date.parse(`${today}T00:00:00Z`) - from) / 86_400_000) + 1);
}

/** "25 minutes", "3 hours", "2 days": how long somebody waits. */
export function waitText(since: string, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(since)) / 60_000));
  const text = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  if (minutes < 60) return text(Math.max(1, minutes), "minute");
  if (minutes < 48 * 60) return text(Math.floor(minutes / 60), "hour");
  return text(Math.floor(minutes / 1440), "day");
}

/** W2 before W10. */
const byName = new Intl.Collator("en", { numeric: true }).compare;

type Service = { name: string; price_minor: number; currency: string } | null;
export type Bed = { id: string; name: string; ward_id: string; cleaning_since: string | null };
export type Ward = { id: string; name: string; price: string | null; beds: Bed[] };

/** The wards in use with their beds, in the order they were made. */
export async function loadWards(db: ClinicDb): Promise<Ward[]> {
  const [wards, beds] = await Promise.all([
    db
      .from("wards")
      .select("id, name, services(name, price_minor, currency)")
      .eq("active", true)
      .order("created_at")
      .order("id")
      .then(rows),
    selectAll<Bed>((from, to) =>
      db
        .from("beds")
        .select("id, name, ward_id, cleaning_since")
        .eq("active", true)
        .order("id")
        .range(from, to),
    ),
  ]);
  return wards.map((w) => ({
    id: w.id,
    name: w.name,
    price: priceText(w.services),
    beds: beds.filter((b) => b.ward_id === w.id).sort((a, b) => byName(a.name, b.name)),
  }));
}
const priceText = (s: Service) => (s ? money(s.price_minor, s.currency) : null);

const STAY =
  "id, patient_id, encounter_id, doctor_id, ward_id, status, asked_at, admitted_at, leaving, leaving_at, left_at, wards(name), patients(id, patient_number, first_name, middle_name, last_name, date_of_birth), bed_stays(id, from_at, until_at, move_reason, beds(id, name, wards(name)))";

type StayRow = {
  id: string;
  patient_id: string;
  encounter_id: string;
  doctor_id: string;
  ward_id: string;
  status: string;
  asked_at: string;
  admitted_at: string | null;
  leaving: string | null;
  leaving_at: string | null;
  left_at: string | null;
  wards: { name: string } | null;
  patients: {
    id: string;
    patient_number: string;
    first_name: string;
    middle_name: string | null;
    last_name: string;
    date_of_birth: string | null;
  } | null;
  bed_stays: {
    id: string;
    from_at: string;
    until_at: string | null;
    move_reason: string | null;
    beds: { id: string; name: string; wards: { name: string } | null } | null;
  }[];
};

const withBeds = (s: StayRow) => {
  const stays = [...s.bed_stays].sort((a, b) => a.from_at.localeCompare(b.from_at));
  return { ...s, bed_stays: stays, bed: stays.find((x) => !x.until_at)?.beds ?? null };
};
export type Stay = ReturnType<typeof withBeds>;

/** Everybody in a bed or waiting for one, the longest first. */
export async function openStays(db: ClinicDb): Promise<Stay[]> {
  const list = await selectAll<StayRow>((from, to) =>
    db
      .from("admissions")
      .select(STAY)
      .in("status", ["waiting", "in"])
      .order("asked_at")
      .order("id")
      .range(from, to),
  );
  return list.map(withBeds);
}

export async function loadStay(db: ClinicDb, id: string): Promise<Stay | null> {
  const row = rows(await db.from("admissions").select(STAY).eq("id", id).maybeSingle());
  return row ? withBeds(row) : null;
}

/** The stays of one patient, or of one visit, newest first. */
export async function staysOf(
  db: ClinicDb,
  of: { patient: string } | { visit: string },
): Promise<Stay[]> {
  const query = db.from("admissions").select(STAY).neq("status", "cancelled");
  const list = rows(
    await (
      "patient" in of ? query.eq("patient_id", of.patient) : query.eq("encounter_id", of.visit)
    )
      .order("asked_at", { ascending: false })
      .order("id")
      .limit(20),
  );
  return list.map(withBeds);
}

/** The free and clean beds of each ward, `first` on top. */
export function freeBeds(
  wards: readonly Ward[],
  stays: readonly Pick<Stay, "bed">[],
  first?: string,
): Ward[] {
  const taken = new Set(stays.map((s) => s.bed?.id));
  return wards
    .map((w) => ({ ...w, beds: w.beds.filter((b) => !b.cleaning_since && !taken.has(b.id)) }))
    .filter((w) => w.beds.length > 0)
    .sort((a, b) => Number(b.id === first) - Number(a.id === first));
}

/** Patients who need a bed: the number in the menu. */
export const wardsWaiting = cache(async (): Promise<number> => {
  const { supabase, member } = await getSession();
  if (!memberHas(member, FRONT_DESK) || !(await getFeatures()).on.has("wards")) return 0;
  const { count, error } = await supabase
    .from("admissions")
    .select("id", { count: "exact", head: true })
    .eq("status", "waiting");
  if (error) throw new Error(error.message);
  return count ?? 0;
});

/** Puts the nights that passed on the bills; twice counts once (CLN-24). */
export async function refreshNights(db: ClinicDb): Promise<void> {
  const { error } = await db.rpc("refresh_nights");
  if (error) throw new Error(error.message);
}
