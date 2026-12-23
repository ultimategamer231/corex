import type { ShellNavItem } from "@corex/ui/shell";
import {
  ChartColumn,
  Clock,
  Gift,
  LayoutDashboard,
  MessageCircle,
  QrCode,
  Settings,
  SlidersHorizontal,
  Stamp,
  Star,
  Users,
} from "lucide-react";
import { hasAnyRole, MANAGER, OWNER, type Role } from "./roles";

type Item = Omit<ShellNavItem, "primary"> & {
  roles?: readonly Role[];
  /** Who gets it at the bottom of a phone: managers, waiters, or both. */
  bottom?: "managers" | "waiters" | "all";
};

const COUNTER = "At the counter";
const SETUP = "Set up";

const ITEMS: Item[] = [
  {
    href: "/",
    label: "Dashboard",
    icon: <LayoutDashboard />,
    exact: true,
    roles: MANAGER,
    bottom: "managers",
  },
  {
    href: "/guests",
    label: "Guests",
    icon: <Users />,
    roles: MANAGER,
    bottom: "managers",
  },
  {
    href: "/messages",
    label: "Messages",
    icon: <MessageCircle />,
    roles: MANAGER,
    bottom: "managers",
  },
  { href: "/ratings", label: "Ratings", icon: <Star />, roles: MANAGER },
  { href: "/reports", label: "Reports", icon: <ChartColumn />, roles: MANAGER },
  {
    href: "/stamp",
    label: "Add a stamp",
    shortLabel: "Stamp",
    group: COUNTER,
    icon: <Stamp />,
    bottom: "all",
  },
  {
    href: "/redeem",
    label: "Give a reward",
    shortLabel: "Reward",
    group: COUNTER,
    icon: <Gift />,
    bottom: "waiters",
  },
  { href: "/today", label: "Today", group: COUNTER, icon: <Clock />, bottom: "waiters" },
  { href: "/card", label: "Stamp card", group: SETUP, icon: <SlidersHorizontal />, roles: MANAGER },
  { href: "/tables", label: "QR codes", group: SETUP, icon: <QrCode />, roles: MANAGER },
  { href: "/settings", label: "Settings", group: SETUP, icon: <Settings />, roles: OWNER },
];

/** The menu for the member's roles; waiters see only what they use. */
export function navFor(roles: readonly string[]): ShellNavItem[] {
  const who = hasAnyRole(roles, MANAGER) ? "managers" : "waiters";
  return ITEMS.filter((i) => !i.roles || hasAnyRole(roles, i.roles)).map(
    ({ roles: _roles, bottom, ...item }) => ({
      ...item,
      primary: bottom === "all" || bottom === who,
    }),
  );
}
