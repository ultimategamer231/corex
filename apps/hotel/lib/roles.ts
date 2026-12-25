// Hotel roles (docs/hotel-plan.md, Who can do what). Guests have no role: they never sign in.
export const ROLES = ["admin", "manager", "front_desk", "housekeeper", "restaurant"] as const;
export type Role = (typeof ROLES)[number];

/** Prices, limits, features and users. */
export const OWNER: readonly Role[] = ["admin"];
/** Approving, refunds, repairs, companies and reports. */
export const OFFICE: readonly Role[] = ["admin", "manager"];
/** Rooms, guests, bookings and bills. */
export const DESK: readonly Role[] = ["admin", "manager", "front_desk"];
export const HOUSE: readonly Role[] = ["housekeeper"];
export const BAR: readonly Role[] = ["restaurant"];
/** Everybody who may say that a room is clean, or that something is broken. */
export const CLEANERS: readonly Role[] = [...DESK, ...HOUSE];
export const STAFF: readonly Role[] = ROLES;

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Owner",
  manager: "Manager",
  front_desk: "Front desk",
  housekeeper: "Housekeeper",
  restaurant: "Restaurant",
};

/** One line per role, where roles are given out. */
export const ROLE_DETAIL: Record<Role, string> = {
  admin: "Sees everything, and alone changes prices, limits, features and users.",
  manager:
    "Runs the house: approves discounts, refunds and expenses up to the limit you set. Cannot approve their own.",
  front_desk: "Books, checks in and out, takes payments and closes the day.",
  housekeeper: "Sees rooms to clean and problems on their phone. No names, no money.",
  restaurant: "Makes bills for food and drinks. Sees room numbers, not guests' records.",
};

export function hasAnyRole(roles: readonly string[], allowed: readonly Role[]): boolean {
  return allowed.some((r) => roles.includes(r));
}

export function roleLabel(roles: readonly string[]): string {
  return (
    ROLES.filter((r) => roles.includes(r))
      .map((r) => ROLE_LABEL[r])
      .join(", ") || "Member"
  );
}
