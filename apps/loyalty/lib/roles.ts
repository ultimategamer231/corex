// Loyalty roles (docs/loyalty-plan.md). Guests have no role: they never sign in.
export const ROLES = ["owner", "manager", "waiter"] as const;
export type Role = (typeof ROLES)[number];

/** Settings, staff and the stamp card. */
export const OWNER: readonly Role[] = ["owner"];
/** Everything except settings, staff and changing the card. */
export const MANAGER: readonly Role[] = ["owner", "manager"];
/** Everyone who adds stamps and gives rewards. */
export const STAFF: readonly Role[] = ["owner", "manager", "waiter"];

export function hasAnyRole(roles: readonly string[], allowed: readonly Role[]): boolean {
  return allowed.some((r) => roles.includes(r));
}

/** `staffWord` is what this kind of business calls the people who serve ("Waiter"). */
export function roleLabel(roles: readonly string[], staffWord = "Waiter"): string {
  const labels: Record<Role, string> = { owner: "Owner", manager: "Manager", waiter: staffWord };
  const known = ROLES.filter((r) => roles.includes(r));
  return known.map((r) => labels[r]).join(", ") || "Member";
}
