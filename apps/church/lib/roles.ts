// Church roles (docs/church-plan.md, Who can do what). Members have no role: they never
// sign in.
export const ROLES = ["admin", "pastor", "secretary", "treasurer", "usher", "dept_head"] as const;
export type Role = (typeof ROLES)[number];

/** Settings, users and branches. */
export const HEAD: readonly Role[] = ["admin"];
/** Members, departments, attendance, messages. */
export const OFFICE: readonly Role[] = ["admin", "pastor", "secretary"];
/** Following up people the church met. A department head sees only their own people. */
export const FOLLOWERS: readonly Role[] = [...OFFICE, "dept_head"];
/** Checking in at the door. */
export const DOOR: readonly Role[] = [...OFFICE, "usher"];
/** Seeing how much was given; who gave it is another matter (lib/giving.ts). */
export const MONEY: readonly Role[] = ["admin", "pastor", "treasurer"];
/** Writing money down. */
export const TREASURER: readonly Role[] = ["treasurer"];
/** Counting an offering: two different people, one of them often the secretary. */
export const COUNTERS: readonly Role[] = [...OFFICE, "treasurer"];
export const STAFF: readonly Role[] = ROLES;

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Pastor",
  pastor: "Branch pastor",
  secretary: "Secretary",
  treasurer: "Treasurer",
  usher: "Usher",
  dept_head: "Department head",
};

/** One line per role, where roles are given out. */
export const ROLE_DETAIL: Record<Role, string> = {
  admin: "Sees every branch, approves spending and changes the settings.",
  pastor: "Sees one branch, approves its spending and signs certificates.",
  secretary:
    "Keeps members, departments, events and messages. Can count an offering; sees no other giving.",
  treasurer: "Records giving, pledges and expenses.",
  usher: "Checks people in and writes down guests. Sees names only.",
  dept_head: "Sees the members of their own department, and the people they follow up.",
};

export function hasAnyRole(roles: readonly string[], allowed: readonly Role[]): boolean {
  return allowed.some((r) => roles.includes(r));
}

/** Somebody whose only work here is the door. */
export const isUsherOnly = (roles: readonly string[]) =>
  roles.length > 0 && roles.every((r) => r === "usher");

export function roleLabel(roles: readonly string[]): string {
  return (
    ROLES.filter((r) => roles.includes(r))
      .map((r) => ROLE_LABEL[r])
      .join(", ") || "Member"
  );
}

/** The head pastor has every branch; somebody else with several may not. */
export const allBranches = (roles: readonly string[]) =>
  hasAnyRole(roles, HEAD) ? "All branches" : "All my branches";
