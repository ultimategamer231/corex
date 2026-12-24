import type { ShellNavItem } from "@corex/ui/shell";
import {
  CalendarDays,
  ChartColumn,
  LayoutDashboard,
  ListOrdered,
  Receipt,
  Settings,
  Stethoscope,
  Users,
} from "lucide-react";
import type { FeatureId } from "./features";
import { ADMIN, BILLING, CLINICIAN, FRONT_DESK, hasAnyRole, REPORTS, type Role } from "./roles";

type Entry = ShellNavItem & {
  roles: readonly Role[] | "all";
  /** Shown only while this feature is on (CLN-09). */
  feature?: FeatureId;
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
  { href: "/billing", group: "Money", label: "Billing", icon: <Receipt />, roles: BILLING },
  { href: "/reports", group: "Office", label: "Reports", icon: <ChartColumn />, roles: REPORTS },
  { href: "/settings", group: "Office", label: "Settings", icon: <Settings />, roles: ADMIN },
];

/** The menu for the member's roles and the client's features; the first four in the bottom bar. */
export function navFor(roles: readonly string[], on: ReadonlySet<FeatureId>): ShellNavItem[] {
  const mine = ENTRIES.filter(
    (e) => (e.roles === "all" || hasAnyRole(roles, e.roles)) && (!e.feature || on.has(e.feature)),
  );
  return mine.map(({ roles: _roles, feature: _feature, ...item }, i) => ({
    ...item,
    // A short menu stays a plain list.
    group: mine.length > 6 ? item.group : undefined,
    primary: i < 4,
  }));
}
