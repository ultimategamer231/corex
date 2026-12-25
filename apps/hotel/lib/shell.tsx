import type { ShellNavItem } from "@corex/ui/shell";
import { LayoutDashboard, Settings, Tags } from "lucide-react";
import type { FeatureId } from "./features";
import { DESK, hasAnyRole, OFFICE, OWNER, type Role } from "./roles";

type Item = Omit<ShellNavItem, "primary"> & {
  roles: readonly Role[];
  /** Who gets it at the bottom of a phone. */
  bottom?: readonly Role[];
  /** Only while this feature is on. */
  feature?: FeatureId;
};

const OFFICE_WORK = "Office";

const ITEMS: Item[] = [
  {
    href: "/",
    label: "Dashboard",
    shortLabel: "Home",
    icon: <LayoutDashboard />,
    exact: true,
    roles: DESK,
    bottom: DESK,
  },
  {
    href: "/prices",
    label: "Rooms and prices",
    group: OFFICE_WORK,
    icon: <Tags />,
    roles: OFFICE,
  },
  { href: "/settings", label: "Settings", group: OFFICE_WORK, icon: <Settings />, roles: OWNER },
];

/** What waits for this person, by the page where it does. */
export type Waiting = Record<string, ShellNavItem["waiting"]>;

/** The navigation for the member's roles and the features that are on. */
export function navFor(
  roles: readonly string[],
  on: ReadonlySet<FeatureId>,
  waiting: Waiting = {},
): ShellNavItem[] {
  return ITEMS.filter((i) => hasAnyRole(roles, i.roles) && (!i.feature || on.has(i.feature))).map(
    ({ roles: _roles, bottom, feature: _feature, ...item }) => ({
      ...item,
      waiting: waiting[item.href],
      primary: bottom !== undefined && hasAnyRole(roles, bottom),
    }),
  );
}
