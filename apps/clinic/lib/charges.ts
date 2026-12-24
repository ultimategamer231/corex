import { personName } from "@corex/product/format";
import { selectAll } from "@corex/product/queries";
import type { ClinicDb } from "./supabase";

type Row = {
  id: string;
  patient_id: string;
  description: string;
  quantity: number;
  unit_price_minor: number;
  currency: string;
  source: string;
  encounter_id: string | null;
  created_at: string;
  patients: {
    patient_number: string;
    first_name: string;
    middle_name: string | null;
    last_name: string;
  } | null;
  queue_entries: {
    status: string;
    encounter_id: string | null;
    emergency_at: string | null;
  } | null;
};

export type OpenCharges = {
  patientId: string;
  patient: string;
  currency: string;
  total: number;
  /** Waits for this payment before seeing the doctor. */
  waiting: boolean;
  since: string;
  items: { id: string; description: string; quantity: number; unit: number; amount: number }[];
};

/**
 * What patients owe for and is on no bill yet: one entry per patient and currency, since
 * dollars and Liberian dollars need separate bills. Whoever is waiting comes first.
 */
export function groupCharges(rows: readonly Row[], feeFirst: boolean): OpenCharges[] {
  const groups = new Map<string, OpenCharges>();
  for (const r of rows) {
    const key = `${r.patient_id} ${r.currency}`;
    const amount = Number(r.unit_price_minor) * r.quantity;
    const entry = r.queue_entries;
    const waiting =
      feeFirst &&
      r.source === "consultation" &&
      entry !== null &&
      entry.status !== "done" &&
      !entry.encounter_id &&
      !entry.emergency_at;
    const group = groups.get(key) ?? {
      patientId: r.patient_id,
      patient: r.patients ? `${personName(r.patients)} (${r.patients.patient_number})` : "Patient",
      currency: r.currency,
      total: 0,
      waiting: false,
      since: r.created_at,
      items: [],
    };
    group.total += amount;
    group.waiting ||= waiting;
    group.items.push({
      id: r.id,
      description: r.description,
      quantity: r.quantity,
      unit: Number(r.unit_price_minor),
      amount,
    });
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) =>
    a.waiting === b.waiting ? a.since.localeCompare(b.since) : a.waiting ? -1 : 1,
  );
}

export async function loadOpenCharges(db: ClinicDb, patientId?: string): Promise<Row[]> {
  return selectAll<Row>((from, to) => {
    let query = db
      .from("charges")
      .select(
        "id, patient_id, description, quantity, unit_price_minor, currency, source, encounter_id, created_at, patients(patient_number, first_name, middle_name, last_name), queue_entries(status, encounter_id, emergency_at)",
      )
      .is("invoice_id", null)
      .is("cancelled_at", null);
    if (patientId) query = query.eq("patient_id", patientId);
    return query.order("created_at").order("id").range(from, to);
  });
}
