import type { FeatureId } from "./features";

// Roles (SPEC.md 8.1, docs/clinic-plan.md). People see "Doctor"; the stored role is
// `clinician`.
export const ROLES = [
  "admin",
  "clinician",
  "nurse",
  "receptionist",
  "lab",
  "pharmacist",
  "cashier",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  clinician: "Doctor",
  nurse: "Nurse",
  receptionist: "Receptionist",
  lab: "Lab",
  pharmacist: "Pharmacist",
  cashier: "Cashier",
};

/** What each role is for, where the Admin chooses one. */
export const ROLE_DETAIL: Record<Role, string> = {
  admin: "Settings, users and reports. Sees no medical notes.",
  clinician: "Visits, notes and everything medical. Takes no money.",
  nurse: "Vital signs, the queue and the care in the wards. Does not see the doctor's notes.",
  receptionist: "Patients, appointments and the queue.",
  lab: "Tests that were asked for, and their results.",
  pharmacist: "Prescriptions to give out, and the medicine stock.",
  cashier: "Bills, payments and receipts.",
};

/** Roles with work only while a feature is on. */
export const ROLE_FEATURE: Partial<Record<Role, FeatureId>> = {
  lab: "lab_tests",
  pharmacist: "pharmacy",
};

/** The roles an Admin can give, with the features that are on. */
export function rolesFor(on: ReadonlySet<FeatureId>): Role[] {
  return ROLES.filter((r) => {
    const needs = ROLE_FEATURE[r];
    return !needs || on.has(needs);
  });
}

export const ADMIN: readonly Role[] = ["admin"];
/** Notes and full history. */
export const CLINICIAN: readonly Role[] = ["clinician"];
/** Vitals, intake and patient attachments. */
export const CLINICAL: readonly Role[] = ["clinician", "nurse"];
/** Tests to do and their results: the Lab, and the doctors who asked. */
export const LAB_VIEW: readonly Role[] = ["lab", "clinician"];
export const LAB: readonly Role[] = ["lab"];
/** What a test measures and its normal values. */
export const LAB_SETUP: readonly Role[] = ["lab", "admin"];
/** Gives medicines out and looks after the stock. */
export const PHARMACIST: readonly Role[] = ["pharmacist"];
/** The stock: the Admin sets prices and sees the counts, never who got what. */
export const PHARMACY_VIEW: readonly Role[] = ["pharmacist", "admin"];
/** Patients, appointments and the queue. */
export const FRONT_DESK: readonly Role[] = ["receptionist", "clinician", "nurse"];
/** Who is in which bed. Why somebody is there stays with doctors and nurses. */
export const WARDS_VIEW: readonly Role[] = ["admin", ...FRONT_DESK];
/** Asks the patients for an answer to a treatment plan. */
export const RECEPTION: readonly Role[] = ["receptionist"];
/** Bills, payments and receipts. */
export const BILLING: readonly Role[] = ["cashier"];
/** Look at bills and refunds: the Admin decides, the Cashier does the rest. */
export const BILL_VIEW: readonly Role[] = ["cashier", "admin"];
/** Money and visits: the Admin and the Cashier. */
export const REPORTS_MONEY: readonly Role[] = ["admin", "cashier"];
/** The Lab and the Pharmacist have a report about their own work. */
export const REPORTS: readonly Role[] = [...REPORTS_MONEY, "lab", "pharmacist"];
/** Look at the patient list and the appointments: not the Lab or the Pharmacist. */
export const PATIENT_LIST: readonly Role[] = [
  "admin",
  "clinician",
  "nurse",
  "receptionist",
  "cashier",
];

export function hasAnyRole(roles: readonly string[], allowed: readonly Role[]): boolean {
  return allowed.some((r) => roles.includes(r));
}

export function roleLabel(roles: readonly string[]): string {
  const known = ROLES.filter((r) => roles.includes(r));
  return known.map((r) => ROLE_LABEL[r]).join(", ") || "Member";
}
