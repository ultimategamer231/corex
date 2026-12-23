import type { ShellNavItem } from "@corex/ui/shell";
import {
  Award,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  ChartColumn,
  Clock,
  HandCoins,
  LayoutDashboard,
  MessageCircle,
  Network,
  Receipt,
  ScanLine,
  Settings,
  Sprout,
  Target,
  UserPlus,
  Users,
} from "lucide-react";
import {
  COUNTERS,
  DOOR,
  FOLLOWERS,
  hasAnyRole,
  HEAD,
  isUsherOnly,
  MONEY,
  OFFICE,
  type Role,
  TREASURER,
} from "./roles";

type Item = Omit<ShellNavItem, "primary"> & {
  roles?: readonly Role[];
  /** Who gets it at the bottom of a phone. */
  bottom?: readonly Role[];
};

const PEOPLE = "People";
const MONEY_GROUP = "Money";
const LIFE = "Church life";
const OFFICE_WORK = "Office";

const ITEMS: Item[] = [
  { href: "/", label: "Dashboard", icon: <LayoutDashboard />, exact: true, bottom: COUNTERS },
  {
    href: "/members",
    label: "Members",
    group: PEOPLE,
    icon: <Users />,
    roles: COUNTERS,
    bottom: COUNTERS,
  },
  {
    href: "/attendance",
    label: "Attendance",
    group: PEOPLE,
    icon: <CalendarCheck />,
    roles: OFFICE,
    bottom: OFFICE,
  },
  {
    href: "/door",
    label: "At the door",
    shortLabel: "Door",
    group: PEOPLE,
    icon: <ScanLine />,
    roles: DOOR,
    bottom: DOOR,
  },
  { href: "/departments", label: "Departments", group: PEOPLE, icon: <Network />, roles: OFFICE },
  {
    href: "/soul-winning",
    label: "Soul-winning",
    group: PEOPLE,
    icon: <Sprout />,
    roles: FOLLOWERS,
    bottom: ["dept_head"],
  },
  {
    href: "/giving",
    label: "Giving",
    group: MONEY_GROUP,
    icon: <HandCoins />,
    roles: COUNTERS,
    bottom: TREASURER,
  },
  {
    href: "/pledges",
    label: "Pledges",
    group: MONEY_GROUP,
    icon: <Target />,
    roles: MONEY,
  },
  {
    href: "/expenses",
    label: "Expenses",
    group: MONEY_GROUP,
    icon: <Receipt />,
    roles: MONEY,
    bottom: TREASURER,
  },
  { href: "/events", label: "Events", group: LIFE, icon: <CalendarDays />, roles: OFFICE },
  { href: "/messages", label: "Messages", group: LIFE, icon: <MessageCircle />, roles: OFFICE },
  { href: "/bible", label: "Bible", group: LIFE, icon: <BookOpen />, bottom: ["dept_head"] },
  { href: "/certificates", label: "Certificates", group: LIFE, icon: <Award />, roles: OFFICE },
  {
    href: "/reports",
    label: "Reports",
    group: OFFICE_WORK,
    icon: <ChartColumn />,
    roles: COUNTERS,
  },
  { href: "/settings", label: "Settings", group: OFFICE_WORK, icon: <Settings />, roles: HEAD },
];

/** A department head who is not in the office has one department, not a list of them. */
const MINE: Item = {
  href: "/departments",
  label: "My department",
  group: PEOPLE,
  icon: <Network />,
  bottom: ["dept_head"],
};

/** An usher's phone has the door and nothing else, one press each. */
const USHER: ShellNavItem[] = [
  { href: "/door", label: "Check in", icon: <ScanLine />, exact: true, primary: true },
  { href: "/door/guests", label: "Guests", icon: <UserPlus />, primary: true },
  { href: "/door/today", label: "Today", icon: <Clock />, primary: true },
];

/** What waits for this person, by the page where it does. */
export type Waiting = Record<string, ShellNavItem["waiting"]>;

/** The navigation for the member's roles. */
export function navFor(roles: readonly string[], waiting: Waiting = {}): ShellNavItem[] {
  if (isUsherOnly(roles)) return USHER;
  const mine = roles.includes("dept_head") && !hasAnyRole(roles, OFFICE);
  // In the place of the list, so the group's heading is not shown twice.
  return ITEMS.map((i) => (mine && i.href === MINE.href ? MINE : i))
    .filter((i) => !i.roles || hasAnyRole(roles, i.roles))
    .map(({ roles: _roles, bottom, ...item }) => ({
      ...item,
      waiting: waiting[item.href],
      primary: bottom !== undefined && hasAnyRole(roles, bottom),
    }));
}
