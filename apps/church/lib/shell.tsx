import type { ShellNavItem } from "@corex/ui/shell";
import { LayoutDashboard, Settings } from "lucide-react";
import { hasAnyRole, HEAD, type Role } from "./roles";

type Item = Omit<ShellNavItem, "primary"> & {
  roles?: readonly Role[];
  /** Who gets it at the bottom of a phone. */
  bottom?: readonly Role[];
};

const OFFICE_WORK = "Office";

const ITEMS: Item[] = [
  { href: "/", label: "Dashboard", icon: <LayoutDashboard />, exact: true, bottom: ["admin"] },
  { href: "/settings", label: "Settings", group: OFFICE_WORK, icon: <Settings />, roles: HEAD },
];

/** The navigation for the member's roles. */
export function navFor(roles: readonly string[]): ShellNavItem[] {
  return ITEMS.filter((i) => !i.roles || hasAnyRole(roles, i.roles)).map(
    ({ roles: _roles, bottom, ...item }) => ({
      ...item,
      primary: bottom !== undefined && hasAnyRole(roles, bottom),
    }),
  );
}
