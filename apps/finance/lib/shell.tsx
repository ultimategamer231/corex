import {
  BookOpenText,
  Boxes,
  CalendarRange,
  Car,
  ChartColumn,
  Clock,
  FileText,
  FolderKanban,
  History,
  House,
  HandCoins,
  HandHeart,
  Landmark,
  Percent,
  Send,
  ReceiptText,
  ListTree,
  Lock,
  ArrowLeftRight,
  SlidersHorizontal,
  Target,
  TrendingUp,
  Users,
  WalletMinimal,
} from "lucide-react";
import type * as React from "react";
import { words } from "@/words";
import { hasAnyRole, MANAGER, OWNER, READERS, type Role } from "./roles";
import type { PartId } from "./parts";
import type { View } from "./view";

export type MenuPage = {
  href: string;
  label: string;
  /** For the bar at the bottom of a phone. */
  short?: string;
  icon: React.ReactNode;
  /** What waits there, and whether something is wrong. */
  waiting?: { count: number; label: string; wrong?: boolean };
};
export type MenuGroup = { label: string | null; pages: MenuPage[] };

const { pages: P, groups: G } = words.menu;

/** What the Owner lets one of the staff do beside their own entries (staff_rights). */
export type StaffRights = { sell?: boolean; buy?: boolean; stock?: boolean };
/** `hours`: this person belongs to an employee, so they write down their own hours. */
type May = StaffRights & { hours?: boolean };
type Rights = {
  roles?: readonly Role[];
  /** Also for staff with this right. */
  right?: keyof May;
};
const PAGES = {
  home: { href: "/", label: P.home, icon: <House /> },
  money: {
    href: "/transactions",
    label: P.moneyInOut,
    short: words.menu.groups.money,
    icon: <ArrowLeftRight />,
  },
  accounts: { href: "/accounts", label: P.accounts, icon: <Landmark />, roles: READERS },
  contacts: { href: "/counterparties", label: P.contacts, short: P.contactsShort, icon: <Users /> },
  invoices: {
    href: "/invoices",
    label: P.invoices,
    icon: <FileText />,
    roles: READERS,
    right: "sell",
  },
  bills: { href: "/bills", label: P.bills, icon: <ReceiptText />, roles: READERS, right: "buy" },
  paying: { href: "/paying", label: P.paying, icon: <Send />, roles: READERS },
  payroll: { href: "/payroll", label: P.payroll, icon: <WalletMinimal />, roles: READERS },
  projects: { href: "/projects", label: P.projects, icon: <FolderKanban />, roles: READERS },
  grants: { href: "/grants", label: P.grants, icon: <HandHeart />, roles: READERS },
  hours: { href: "/hours", label: P.hours, icon: <Clock />, roles: READERS, right: "hours" },
  stock: { href: "/stock", label: P.stock, icon: <Boxes />, roles: READERS, right: "stock" },
  taxes: { href: "/taxes", label: P.taxes, icon: <Percent />, roles: READERS },
  budgets: { href: "/budgets", label: P.budgets, icon: <Target />, roles: READERS },
  forecast: { href: "/forecast", label: P.forecast, icon: <TrendingUp />, roles: READERS },
  spreading: { href: "/costs", label: P.spreading, icon: <CalendarRange />, roles: READERS },
  things: { href: "/owned", label: P.things, icon: <Car />, roles: READERS },
  loans: { href: "/loans", label: P.loans, icon: <HandCoins />, roles: READERS },
  reports: { href: "/reports", label: P.reports, icon: <ChartColumn />, roles: READERS },
  settings: { href: "/settings", label: P.settings, icon: <SlidersHorizontal />, roles: MANAGER },
  journal: { href: "/journal", label: P.journal, icon: <BookOpenText />, roles: READERS },
  chart: { href: "/chart", label: P.chart, icon: <ListTree />, roles: READERS },
  closing: { href: "/closing", label: P.closing, icon: <Lock />, roles: READERS },
  history: { href: "/history", label: P.history, icon: <History />, roles: [...OWNER, "auditor"] },
} satisfies Record<string, MenuPage & Rights>;
type PageName = keyof typeof PAGES;

type Layout = [label: string | null, pages: PageName[]][];
const OWNER_MENU: Layout = [
  [null, ["home"]],
  [G.money, ["money", "accounts"]],
  [G.people, ["contacts", "invoices", "bills", "paying", "payroll"]],
  [
    G.business,
    [
      "stock",
      "grants",
      "projects",
      "hours",
      "things",
      "loans",
      "taxes",
      "budgets",
      "forecast",
      "reports",
      "closing",
    ],
  ],
  [null, ["settings"]],
];
const MENUS: Record<View, Layout> = {
  owner: OWNER_MENU,
  staff: OWNER_MENU,
  accountant: [
    [null, ["home"]],
    [
      G.daily,
      [
        "journal",
        "money",
        "invoices",
        "bills",
        "paying",
        "accounts",
        "contacts",
        "stock",
        "grants",
        "projects",
        "hours",
        "payroll",
      ],
    ],
    [
      G.books,
      [
        "chart",
        "taxes",
        "spreading",
        "things",
        "loans",
        "budgets",
        "forecast",
        "reports",
        "closing",
        "history",
      ],
    ],
    [null, ["settings"]],
  ],
};

export type Waiting = Partial<Record<PageName, MenuPage["waiting"]>>;

/** The menu of one view, with only the pages this person may open (SPEC.md 9.1). */
export function menuFor(
  view: View,
  roles: readonly string[],
  waiting: Waiting = {},
  may: May & { hidden?: PartId[] } = {},
): MenuGroup[] {
  return MENUS[view]
    .map(([label, names]) => ({
      label,
      pages: names.flatMap((name) => {
        if (may.hidden?.some((part) => part === name)) return [];
        const { roles: allowed, right, ...page } = PAGES[name] as MenuPage & Rights;
        if (allowed && !hasAnyRole(roles, allowed) && !(right && may[right])) return [];
        return [waiting[name]?.count ? { ...page, waiting: waiting[name] } : page];
      }),
    }))
    .filter((group) => group.pages.length > 0);
}

/** Every page this person may open, for the search. */
export function navFor(
  roles: readonly string[],
  may: Parameters<typeof menuFor>[3] = {},
): MenuPage[] {
  const pages = [
    ...menuFor("owner", roles, {}, may),
    ...menuFor("accountant", roles, {}, may),
  ].flatMap((g) => g.pages);
  return [...new Map(pages.map((p) => [p.href, p])).values()];
}

/** What this person may write beside their entries: then the page is in their menu. */
export function rightsIn(groups: MenuGroup[]): Required<May> {
  const has = (href: string) => groups.some((g) => g.pages.some((p) => p.href === href));
  return { sell: has("/invoices"), buy: has("/bills"), hours: has("/hours"), stock: has("/stock") };
}

/**
 * The bar at the bottom of a phone: two pages on each side of "Add"; the last is "More". Whoever
 * only reads has one page more in the place of "Add".
 */
export function barFor(groups: MenuGroup[], reads = false): MenuPage[] {
  const all = groups.flatMap((g) => g.pages);
  const pages = reads
    ? ["/", "/journal", "/reports", "/counterparties"]
    : ["/", "/transactions", "/counterparties"];
  return pages.flatMap((href) => all.find((p) => p.href === href) ?? []);
}
