import type { ShellNavItem } from "@corex/ui/shell";
import {
  BedDouble,
  BookOpenCheck,
  Building2,
  CalendarDays,
  ChartColumn,
  CircleAlert,
  ClipboardCheck,
  ConciergeBell,
  History,
  LayoutDashboard,
  ListChecks,
  MessageCircle,
  PackageSearch,
  PartyPopper,
  ReceiptText,
  Settings,
  SprayCan,
  Tags,
  Undo2,
  Users,
  UtensilsCrossed,
  Wallet,
  Wrench,
} from "lucide-react";
import type { FeatureId } from "./features";
import { BAR, DESK, hasAnyRole, HOUSE, OFFICE, OWNER, type Role } from "./roles";

type Item = Omit<ShellNavItem, "primary"> & {
  roles: readonly Role[];
  /** Who gets it at the bottom of a phone. */
  bottom?: readonly Role[];
  /** Only while this feature is on, or one of them. */
  feature?: FeatureId | readonly FeatureId[];
};

const ROOMS = "Rooms";
const HOUSE_WORK = "House";
const FOOD = "Restaurant";
const MONEY = "Money";
const OFFICE_WORK = "Office";

const ITEMS: Item[] = [
  {
    href: "/",
    label: "Dashboard",
    shortLabel: "Home",
    icon: <LayoutDashboard />,
    exact: true,
    roles: OFFICE,
    bottom: OFFICE,
  },
  {
    href: "/today",
    label: "Front desk",
    icon: <ConciergeBell />,
    roles: DESK,
    bottom: ["front_desk"],
  },
  {
    href: "/rooms",
    label: "Room board",
    shortLabel: "Rooms",
    group: ROOMS,
    icon: <BedDouble />,
    roles: DESK,
    bottom: DESK,
  },
  {
    href: "/calendar",
    label: "Calendar",
    group: ROOMS,
    icon: <CalendarDays />,
    roles: DESK,
    bottom: DESK,
  },
  {
    href: "/bookings",
    label: "Bookings",
    group: ROOMS,
    icon: <BookOpenCheck />,
    roles: DESK,
    bottom: DESK,
  },
  { href: "/guests", label: "Guests", group: ROOMS, icon: <Users />, roles: DESK },
  {
    href: "/halls",
    label: "Halls and events",
    shortLabel: "Halls",
    group: ROOMS,
    icon: <PartyPopper />,
    roles: DESK,
    feature: "halls",
  },
  {
    href: "/messages",
    label: "Messages",
    group: ROOMS,
    icon: <MessageCircle />,
    roles: DESK,
    feature: ["whatsapp", "sms"],
  },
  {
    href: "/clean",
    label: "Rooms to clean",
    shortLabel: "Clean",
    group: HOUSE_WORK,
    icon: <SprayCan />,
    roles: [...DESK, ...HOUSE],
    bottom: HOUSE,
  },
  {
    href: "/repairs",
    label: "Repairs",
    group: HOUSE_WORK,
    icon: <Wrench />,
    roles: [...DESK, ...HOUSE],
    bottom: HOUSE,
  },
  {
    href: "/found",
    label: "Lost and found",
    shortLabel: "Found",
    group: HOUSE_WORK,
    icon: <PackageSearch />,
    roles: [...DESK, ...HOUSE],
    bottom: HOUSE,
    feature: "lost_found",
  },
  {
    href: "/orders/new",
    label: "New bill",
    group: FOOD,
    icon: <UtensilsCrossed />,
    roles: [...OFFICE, ...BAR],
    bottom: BAR,
    feature: "restaurant",
  },
  {
    href: "/orders",
    label: "Restaurant bills",
    shortLabel: "Open bills",
    group: FOOD,
    icon: <ReceiptText />,
    exact: true,
    roles: [...OFFICE, ...BAR],
    bottom: BAR,
    feature: "restaurant",
  },
  {
    href: "/menu",
    label: "Menu",
    group: FOOD,
    icon: <ListChecks />,
    roles: [...OFFICE, ...BAR],
    bottom: BAR,
    feature: "restaurant",
  },
  {
    href: "/bills",
    label: "Bills",
    group: MONEY,
    icon: <ReceiptText />,
    roles: DESK,
  },
  {
    href: "/companies",
    label: "Companies",
    group: MONEY,
    icon: <Building2 />,
    roles: DESK,
    feature: "companies",
  },
  {
    href: "/close",
    label: "Closing the day",
    shortLabel: "Close",
    group: MONEY,
    icon: <ClipboardCheck />,
    roles: DESK,
  },
  {
    href: "/expenses",
    label: "Expenses",
    group: MONEY,
    icon: <Wallet />,
    roles: DESK,
  },
  {
    href: "/refunds",
    label: "Refunds",
    group: MONEY,
    icon: <Undo2 />,
    roles: OFFICE,
  },
  {
    href: "/attention",
    label: "Needs attention",
    group: OFFICE_WORK,
    icon: <CircleAlert />,
    roles: OFFICE,
  },
  {
    href: "/reports",
    label: "Reports",
    group: OFFICE_WORK,
    icon: <ChartColumn />,
    roles: OFFICE,
  },
  {
    href: "/prices",
    label: "Rooms and prices",
    group: OFFICE_WORK,
    icon: <Tags />,
    roles: OFFICE,
  },
  {
    href: "/activity",
    label: "Staff activity",
    group: OFFICE_WORK,
    icon: <History />,
    roles: OWNER,
  },
  { href: "/settings", label: "Settings", group: OFFICE_WORK, icon: <Settings />, roles: OWNER },
];

/** What waits for this person, by the page where it does. */
export type Waiting = Record<string, ShellNavItem["waiting"]>;

const isOn = (feature: Item["feature"], on: ReadonlySet<FeatureId>) =>
  feature === undefined || [feature].flat().some((id) => on.has(id));

/** The navigation for the member's roles and the features that are on. */
export function navFor(
  roles: readonly string[],
  on: ReadonlySet<FeatureId>,
  waiting: Waiting = {},
): ShellNavItem[] {
  return ITEMS.filter((i) => hasAnyRole(roles, i.roles) && isOn(i.feature, on)).map(
    ({ roles: _roles, bottom, feature: _feature, ...item }) => ({
      ...item,
      waiting: waiting[item.href],
      primary: bottom !== undefined && hasAnyRole(roles, bottom),
    }),
  );
}
