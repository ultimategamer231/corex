// The two faces of the books: the owner's words, or the accountant's. A person chooses which
// one they see; it changes the menu and the home page, never what they may do.
import { hasAnyRole, isReader, MANAGER, OWNER } from "./roles";

export type View = "owner" | "accountant" | "staff";

/** Remembered per role, so the next person on this device starts with their own. */
export const VIEW_COOKIE = "finance-view";
export const FOLD_COOKIE = "finance-menu";

const roleKey = (roles: readonly string[]) => (hasAnyRole(roles, OWNER) ? "owner" : "accountant");

/** Whether this person can change between the two. */
export const canSwitch = (roles: readonly string[]) => hasAnyRole(roles, MANAGER);

export function viewFor(roles: readonly string[], cookie: string | undefined): View {
  // An outside accountant has the words of the accountant.
  if (isReader(roles)) return "accountant";
  if (!canSwitch(roles)) return "staff";
  const role = roleKey(roles);
  if (cookie === `${role}:owner`) return "owner";
  if (cookie === `${role}:accountant`) return "accountant";
  return role;
}

export const viewCookie = (roles: readonly string[], view: View) => `${roleKey(roles)}:${view}`;
