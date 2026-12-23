import type { ShellNavItem } from "@corex/ui/shell";
import { Clock, Gift, Stamp } from "lucide-react";
import { hasAnyRole, type Role } from "./roles";

type Item = ShellNavItem & { roles?: readonly Role[] };

const ITEMS: Item[] = [
  {
    href: "/stamp",
    label: "Add a stamp",
    shortLabel: "Stamp",
    group: "At the counter",
    icon: <Stamp />,
    primary: true,
  },
  {
    href: "/redeem",
    label: "Give a reward",
    shortLabel: "Reward",
    group: "At the counter",
    icon: <Gift />,
    primary: true,
  },
  { href: "/today", label: "Today", group: "At the counter", icon: <Clock />, primary: true },
];

/** The menu for the member's roles; waiters see only what they use. */
export function navFor(roles: readonly string[]): ShellNavItem[] {
  return ITEMS.filter((i) => !i.roles || hasAnyRole(roles, i.roles)).map(
    ({ roles: _roles, ...item }) => item,
  );
}
