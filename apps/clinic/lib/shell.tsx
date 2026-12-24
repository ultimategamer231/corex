import type { ShellNavItem } from "@corex/ui/shell";
import {
  BedDouble,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  FlaskConical,
  History,
  LayoutDashboard,
  ListOrdered,
  Pill,
  Receipt,
  Settings,
  ShoppingBag,
  Stethoscope,
  Undo2,
  Users,
  Wallet,
} from "lucide-react";
import type { FeatureId } from "./features";
import {
  ADMIN,
  BILL_VIEW,
  CLINICIAN,
  FRONT_DESK,
  hasAnyRole,
  LAB,
  LAB_VIEW,
  PHARMACIST,
  PHARMACY_VIEW,
  REPORTS_MONEY,
  type Role,
  WARDS_VIEW,
} from "./roles";

type Entry = ShellNavItem & {
  roles: readonly Role[] | "all";
  /** Shown only while this feature, or one of these, is on (CLN-09). */
  feature?: FeatureId | readonly FeatureId[];
};

const ENTRIES: Entry[] = [
  {
    href: "/",
    label: "Dashboard",
    shortLabel: "Home",
    icon: <LayoutDashboard />,
    exact: true,
    roles: "all",
  },
  {
    href: "/my-patients",
    group: "Patients",
    label: "My patients",
    icon: <Stethoscope />,
    roles: CLINICIAN,
  },
  {
    href: "/queue",
    group: "Patients",
    label: "Front desk",
    icon: <ListOrdered />,
    roles: FRONT_DESK,
  },
  {
    href: "/appointments",
    group: "Patients",
    label: "Appointments",
    icon: <CalendarDays />,
    roles: ["admin", ...FRONT_DESK],
  },
  {
    href: "/patients",
    group: "Patients",
    label: "Patient records",
    shortLabel: "Patients",
    icon: <Users />,
    roles: ["admin", ...FRONT_DESK],
  },
  {
    href: "/lab",
    group: "Care",
    label: "Lab tests",
    shortLabel: "Lab",
    icon: <FlaskConical />,
    roles: LAB_VIEW,
    feature: "lab_tests",
  },
  {
    href: "/plans",
    group: "Care",
    label: "Treatment plans",
    shortLabel: "Plans",
    icon: <ClipboardList />,
    roles: FRONT_DESK,
    feature: "treatment_plans",
  },
  {
    href: "/wards",
    group: "Care",
    label: "Wards",
    icon: <BedDouble />,
    roles: WARDS_VIEW,
    feature: "wards",
  },
  {
    href: "/pharmacy",
    group: "Care",
    label: "Pharmacy",
    icon: <Pill />,
    roles: PHARMACY_VIEW,
    feature: "pharmacy",
  },
  { href: "/billing", group: "Money", label: "Billing", icon: <Receipt />, roles: BILL_VIEW },
  {
    href: "/products",
    group: "Money",
    label: "Product sales",
    shortLabel: "Products",
    icon: <ShoppingBag />,
    roles: BILL_VIEW,
    feature: "product_sales",
  },
  {
    href: "/deposits",
    group: "Money",
    label: "Deposits",
    icon: <Wallet />,
    roles: BILL_VIEW,
    // Sent with a booking, or paid when a patient gets a bed.
    feature: ["booking_deposit", "wards"],
  },
  { href: "/refunds", group: "Money", label: "Refunds", icon: <Undo2 />, roles: BILL_VIEW },
  {
    href: "/reports",
    group: "Office",
    label: "Reports",
    icon: <ChartColumn />,
    roles: REPORTS_MONEY,
  },
  // The Lab and the Pharmacist have work, and a report about it, only with their feature.
  {
    href: "/reports",
    group: "Office",
    label: "Reports",
    icon: <ChartColumn />,
    roles: LAB,
    feature: "lab_tests",
  },
  {
    href: "/reports",
    group: "Office",
    label: "Reports",
    icon: <ChartColumn />,
    roles: PHARMACIST,
    feature: "pharmacy",
  },
  {
    href: "/activity",
    group: "Office",
    label: "Staff activity",
    shortLabel: "Activity",
    icon: <History />,
    roles: ADMIN,
  },
  { href: "/settings", group: "Office", label: "Settings", icon: <Settings />, roles: ADMIN },
];

/** What waits behind a menu entry, by its address. */
export type Waiting = Record<string, ShellNavItem["waiting"]>;

/** The menu for the member's roles and the client's features; the first four in the bottom bar. */
export function navFor(
  roles: readonly string[],
  on: ReadonlySet<FeatureId>,
  waiting: Waiting = {},
): ShellNavItem[] {
  const mine = ENTRIES.filter(
    (e) =>
      (e.roles === "all" || hasAnyRole(roles, e.roles)) &&
      (!e.feature || [e.feature].flat().some((f) => on.has(f))),
  ).filter((e, i, all) => all.findIndex((x) => x.href === e.href) === i);
  return mine.map(({ roles: _roles, feature: _feature, ...item }, i) => ({
    ...item,
    // A short menu stays a plain list.
    group: mine.length > 6 ? item.group : undefined,
    primary: i < 4,
    waiting: waiting[item.href],
  }));
}
