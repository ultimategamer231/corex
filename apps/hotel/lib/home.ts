import { BAR, hasAnyRole, HOUSE, OFFICE, type Role } from "./roles";

/** Where somebody starts after signing in. */
export function homeFor(roles: readonly string[]): string {
  if (hasAnyRole(roles, OFFICE)) return "/";
  if (hasAnyRole(roles, ["front_desk"] satisfies Role[])) return "/today";
  if (hasAnyRole(roles, HOUSE)) return "/clean";
  if (hasAnyRole(roles, BAR)) return "/orders/new";
  return "/settings";
}
