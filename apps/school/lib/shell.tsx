import type { ShellNavItem } from "@corex/ui/shell";
import {
  ArrowUpRight,
  Banknote,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  Contact,
  FileBarChart,
  GraduationCap,
  History,
  IdCardLanyard,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  Settings,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import type { Edition } from "./env";
import { GRADES_OFFICE, hasAnyRole, MONEY, OFFICE, REGISTRAR, type Role, TEACHING } from "./roles";

type NavEntry = ShellNavItem & {
  roles: readonly Role[] | "all";
  editions?: readonly Edition[];
  /** Not in the bottom bar on phones; it is under More. */
  more?: boolean;
  /** The High School's own word for it. */
  highSchoolLabel?: string;
  /** Who has it in a High School, when that is not `roles`. */
  highSchoolRoles?: readonly Role[];
};

const ENTRIES: NavEntry[] = [
  {
    href: "/",
    label: "Dashboard",
    shortLabel: "Home",
    icon: <LayoutDashboard />,
    exact: true,
    roles: "all",
  },
  {
    href: "/calendar",
    label: "Calendar",
    icon: <CalendarDays />,
    more: true,
    roles: "all",
    editions: ["highschool"],
  },
  { href: "/students", group: "People", label: "Students", icon: <Users />, roles: OFFICE },
  {
    href: "/admissions",
    group: "People",
    label: "Admissions",
    icon: <UserPlus />,
    roles: REGISTRAR,
    editions: ["highschool"],
  },
  {
    href: "/guardians",
    group: "People",
    label: "Guardians",
    icon: <Contact />,
    more: true,
    roles: GRADES_OFFICE,
    editions: ["highschool"],
  },
  {
    href: "/staff",
    group: "People",
    label: "Staff",
    icon: <IdCardLanyard />,
    more: true,
    roles: GRADES_OFFICE,
    editions: ["highschool"],
  },
  {
    href: "/planning",
    group: "People",
    label: "Course planning",
    icon: <ListChecks />,
    roles: ["student"],
    editions: ["college"],
  },
  {
    href: "/registration",
    group: "People",
    label: "Registration",
    icon: <ClipboardCheck />,
    roles: REGISTRAR,
    editions: ["college"],
  },
  {
    href: "/academics",
    group: "Teaching",
    label: "Academics",
    highSchoolLabel: "Classes",
    icon: <BookOpen />,
    roles: REGISTRAR,
  },
  {
    href: "/promotions",
    group: "Teaching",
    label: "Promotions",
    icon: <ArrowUpRight />,
    roles: REGISTRAR,
    editions: ["highschool"],
  },
  {
    href: "/attendance",
    group: "Teaching",
    label: "Attendance",
    icon: <CalendarCheck />,
    roles: [...REGISTRAR, ...TEACHING],
    // The Principal looks; families see the days missed.
    highSchoolRoles: [...GRADES_OFFICE, ...TEACHING, "student", "parent"],
  },
  {
    href: "/grades",
    group: "Teaching",
    label: "Grades",
    icon: <GraduationCap />,
    roles: [...GRADES_OFFICE, ...TEACHING, "student", "parent"],
  },
  {
    href: "/timetable",
    group: "Teaching",
    label: "Timetable",
    icon: <CalendarClock />,
    more: true,
    roles: [...GRADES_OFFICE, "teacher", "student", "parent"],
    editions: ["highschool"],
  },
  {
    href: "/fees",
    group: "Money",
    label: "Fees",
    icon: <Wallet />,
    roles: [...MONEY, "student", "parent"],
  },
  {
    href: "/payments",
    group: "Money",
    label: "Payments",
    icon: <Banknote />,
    roles: MONEY,
    editions: ["highschool"],
  },
  {
    href: "/announcements",
    group: "School",
    label: "Announcements",
    icon: <Megaphone />,
    roles: "all",
  },
  {
    href: "/reports",
    group: "School",
    label: "Reports",
    icon: <FileBarChart />,
    roles: [...OFFICE, "student", "parent"],
    // Families open the report card from their grades.
    highSchoolRoles: OFFICE,
  },
  {
    href: "/activity",
    group: "School",
    label: "Activity",
    icon: <History />,
    roles: ["super_admin"],
    editions: ["highschool"],
  },
  {
    href: "/settings",
    group: "School",
    label: "Settings",
    icon: <Settings />,
    roles: ["super_admin"],
  },
];

/** Counts beside menu entries, by address: what waits there for this member. */
export type Waiting = Record<string, ShellNavItem["waiting"]>;

/** Navigation for the member's roles; the first four not marked `more` are in the phone's bottom bar. */
export function navFor(
  roles: readonly string[],
  edition: Edition,
  waiting: Waiting = {},
): ShellNavItem[] {
  const mine = ENTRIES.filter((e) => {
    const allowed = (edition === "highschool" && e.highSchoolRoles) || e.roles;
    return (
      (allowed === "all" || hasAnyRole(roles, allowed)) &&
      (!e.editions || e.editions.includes(edition))
    );
  });
  const bar = mine
    .filter((e) => !e.more)
    .slice(0, 4)
    .map((e) => e.href);
  return mine.map(
    ({
      roles: _roles,
      highSchoolRoles: _highSchoolRoles,
      editions: _editions,
      more: _more,
      highSchoolLabel,
      ...item
    }) => ({
      ...item,
      label: (edition === "highschool" && highSchoolLabel) || item.label,
      // Short menus (students, parents, teachers) stay a plain list.
      group: mine.length > 6 ? item.group : undefined,
      primary: bar.includes(item.href),
      waiting: waiting[item.href],
    }),
  );
}

/** Students and parents of a High School get a simpler page: tabs instead of the sidebar. */
export function familyLayout(roles: readonly string[], edition: Edition): boolean {
  return (
    edition === "highschool" &&
    hasAnyRole(roles, ["student", "parent"]) &&
    !hasAnyRole(roles, [...OFFICE, ...TEACHING])
  );
}

export const allNavHrefs = ENTRIES.map((e) => e.href);
