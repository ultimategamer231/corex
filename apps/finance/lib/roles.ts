// Finance roles (SPEC.md 9.1).
export const ROLES = ["owner", "admin", "accountant", "staff", "auditor"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  accountant: "Accountant",
  staff: "Staff",
  auditor: "Auditor",
};

/** Owner / Admin: settings, users, payroll approval and payment. */
export const OWNER: readonly Role[] = ["owner", "admin"];
/** What an Admin cannot do for the Owner: `require_owner()` in the database. */
export const OWNER_ONLY: readonly Role[] = ["owner"];
/** Owner, Admin or Accountant: everything except users and payroll approval. */
export const MANAGER: readonly Role[] = ["owner", "admin", "accountant"];
/** Everyone who reads the books: also an outside accountant, who changes nothing and has a last day. */
export const READERS: readonly Role[] = ["owner", "admin", "accountant", "auditor"];
/** Everyone who records entries. */
export const RECORDERS: readonly Role[] = ["owner", "admin", "accountant", "staff"];

export function hasAnyRole(roles: readonly string[], allowed: readonly Role[]): boolean {
  return allowed.some((r) => roles.includes(r));
}

/** An outside accountant or auditor: never together with another role (readers in the database). */
export const isReader = (roles: readonly string[]) => roles.includes("auditor");

export function roleLabel(roles: readonly string[]): string {
  const known = ROLES.filter((r) => roles.includes(r));
  return known.map((r) => ROLE_LABEL[r]).join(", ") || "Member";
}
