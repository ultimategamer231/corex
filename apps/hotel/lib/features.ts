// The features a hotel can choose (docs/hotel-plan.md, HOT-14). The list and what each one
// needs are in the database (table `features`); the words are here.
export const FEATURES = {
  online_booking: {
    group: "Guests",
    label: "Booking page",
    detail: "Guests book from their phone, without an account",
  },
  booking_deposit: {
    group: "Guests",
    label: "Booking deposit",
    detail: "Counts after you found the money. Needs the booking page.",
  },
  whatsapp: {
    group: "Guests",
    label: "WhatsApp messages",
    detail: "The text is ready, you press send. Free.",
  },
  sms: { group: "Guests", label: "SMS messages", detail: "For phones without WhatsApp" },
  offline_walk_ins: {
    group: "Guests",
    label: "Walk-ins without internet",
    detail: "A few free rooms each night are kept for the front desk",
  },
  id_numbers: {
    group: "Guests",
    label: "ID number at check-in",
    detail: "Every time somebody opens it is written down",
  },
  restaurant: {
    group: "House",
    label: "Restaurant and bar",
    detail: "A menu and bills, paid now or put on the room",
  },
  repairs: { group: "House", label: "Repairs", detail: "Who fixes a problem and what it cost" },
  lost_found: {
    group: "House",
    label: "Lost and found",
    detail: "What was left behind and who got it back",
  },
  companies: {
    group: "Money",
    label: "Company accounts",
    detail: "Agreed prices and one invoice each month",
  },
  halls: {
    group: "Money",
    label: "Halls and events",
    detail: "A hall by the hour or the day, packages and deposits",
  },
} as const;

export type FeatureId = keyof typeof FEATURES;
export const FEATURE_IDS = Object.keys(FEATURES) as [FeatureId, ...FeatureId[]];
export const FEATURE_GROUPS = ["Guests", "House", "Money"] as const;

export const ALWAYS_INCLUDED = [
  "Room board",
  "Calendar",
  "Bookings and walk-ins",
  "Guests and past stays",
  "Bills and receipts",
  "Refunds",
  "Housekeeping on a phone",
  "Closing the day",
  "Expenses",
  "Reports",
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
