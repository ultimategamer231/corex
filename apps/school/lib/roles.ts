import type { Edition } from "./env";

// School roles (SPEC.md 7.1). The Principal exists in High Schools only.
export const ROLES = [
  "super_admin",
  "principal",
  "registrar",
  "instructor",
  "teacher",
  "bursar",
  "student",
  "parent",
] as const;
export type Role = (typeof ROLES)[number];

const COLLEGE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  principal: "Principal",
  registrar: "Registrar",
  instructor: "Instructor",
  teacher: "Teacher",
  bursar: "Bursar",
  student: "Student",
  parent: "Parent",
};

/** What people see; the stored role names are the same in both editions. */
export const ROLE_LABEL: Record<Edition, Record<Role, string>> = {
  college: COLLEGE_LABEL,
  highschool: { ...COLLEGE_LABEL, super_admin: "Admin", bursar: "Finance Admin" },
};

/** Roles an administrator can give in each edition. */
export const EDITION_ROLES = {
  college: ["super_admin", "registrar", "instructor", "bursar", "student"],
  highschool: ["super_admin", "principal", "registrar", "teacher", "bursar", "student", "parent"],
} as const satisfies Record<Edition, readonly Role[]>;

/** Staff who look up any student. */
export const OFFICE: readonly Role[] = ["super_admin", "principal", "registrar", "bursar"];
export const REGISTRAR: readonly Role[] = ["super_admin", "registrar"];
export const TEACHING: readonly Role[] = ["instructor", "teacher"];
/** See every grade; who approves them depends on the school's rules (lib/rules.ts). */
export const GRADES_OFFICE: readonly Role[] = ["super_admin", "principal", "registrar"];
/** See fees, invoices and payments; who changes them depends on the school's rules. */
export const MONEY: readonly Role[] = ["super_admin", "principal", "bursar"];
/** May change fees, invoices and payments unless the school's rules say otherwise. */
export const BURSAR: readonly Role[] = ["super_admin", "bursar"];
/** Write announcements. */
export const ANNOUNCERS: readonly Role[] = ["super_admin", "principal", "registrar"];

/** Add dates to the school calendar, which everyone sees. */
export const CALENDAR_EDITORS: readonly Role[] = ["super_admin", "principal", "registrar"];

export function hasAnyRole(roles: readonly string[], allowed: readonly Role[]): boolean {
  return allowed.some((r) => roles.includes(r));
}

export function roleLabel(roles: readonly string[], edition: Edition): string {
  const known = ROLES.filter((r) => roles.includes(r));
  return known.map((r) => ROLE_LABEL[edition][r]).join(", ") || "Member";
}
