// The features a client can choose (docs/clinic-plan.md, CLN-09). The list and what each one
// needs are in the database (`feature_list()`); the words are here.
export const FEATURES = {
  online_booking: {
    group: "Patients",
    label: "Online booking",
    detail: "Patients book from a phone",
  },
  booking_deposit: {
    group: "Patients",
    label: "Booking deposit",
    detail: "A small payment holds the time. Needs online booking.",
  },
  patient_cards: {
    group: "Patients",
    label: "Patient cards",
    detail: "Printed card with a code to scan",
  },
  whatsapp_reminders: {
    group: "Patients",
    label: "WhatsApp reminders",
    detail: "The day before an appointment",
  },
  sms_messages: { group: "Patients", label: "SMS messages", detail: "For phones without WhatsApp" },
  lab_tests: { group: "Care", label: "Lab tests", detail: "Doctor asks, lab answers" },
  treatment_plans: {
    group: "Care",
    label: "Treatment plans",
    detail: "Care over several visits, paid in parts",
  },
  wards: {
    group: "Care",
    label: "Wards and beds",
    detail: "Admitted patients, medicines and nights",
  },
  pharmacy: {
    group: "Care",
    label: "Pharmacy stock",
    detail: "Deliveries, dates and what is left",
  },
  consultation_fee_first: {
    group: "Money",
    label: "Consultation fee first",
    detail: "Pay before seeing the doctor. Never for an emergency.",
  },
  product_sales: {
    group: "Money",
    label: "Product sales",
    detail: "Sell without a visit, with a receipt",
  },
} as const;

export type FeatureId = keyof typeof FEATURES;
export const FEATURE_IDS = Object.keys(FEATURES) as [FeatureId, ...FeatureId[]];
export const FEATURE_GROUPS = ["Patients", "Care", "Money"] as const;

export const ALWAYS_INCLUDED = [
  "Patient records",
  "Front desk and queue",
  "Appointments",
  "Visits and notes",
  "Prescriptions",
  "Referrals",
  "Bills and receipts",
  "Refunds",
  "Reports",
  "Works without internet",
] as const;

export type FeatureRow = { id: string; bought: boolean; enabled: boolean; needs: string | null };
/** `ask`: not bought. `blocked`: bought, but the feature it needs is off. */
export type FeatureState = "on" | "off" | "blocked" | "ask";

/** The state of every feature; the same rule as `feature_on` in the database. */
export function featureStates(rows: readonly FeatureRow[]): Record<FeatureId, FeatureState> {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const state = (id: string): FeatureState => {
    const row = byId.get(id);
    if (!row?.bought) return "ask";
    if (row.needs && state(row.needs) !== "on") return "blocked";
    return row.enabled ? "on" : "off";
  };
  return Object.fromEntries(FEATURE_IDS.map((id) => [id, state(id)])) as Record<
    FeatureId,
    FeatureState
  >;
}
