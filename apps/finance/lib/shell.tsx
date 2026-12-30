import {
  BookOpenText,
  ChartColumn,
  FileText,
  House,
  Landmark,
  ListTree,
  ArrowLeftRight,
  SlidersHorizontal,
  Users,
  WalletMinimal,
} from "lucide-react";
import type * as React from "react";
import { words } from "@/words";
import { hasAnyRole, MANAGER, type Role } from "./roles";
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

type Rights = {
  roles?: readonly Role[];
  /** Also for staff the Owner lets sell (lib/selling.ts). */
  sells?: boolean;
};
const PAGES = {
  home: { href: "/", label: P.home, icon: <House /> },
  money: {
    href: "/transactions",
    label: P.moneyInOut,
    short: words.menu.groups.money,
    icon: <ArrowLeftRight />,
  },
  accounts: { href: "/accounts", label: P.accounts, icon: <Landmark />, roles: MANAGER },
  contacts: { href: "/counterparties", label: P.contacts, short: P.contactsShort, icon: <Users /> },
  invoices: {
    href: "/invoices",
    label: P.invoices,
    icon: <FileText />,
    roles: MANAGER,
    sells: true,
  },
  payroll: { href: "/payroll", label: P.payroll, icon: <WalletMinimal />, roles: MANAGER },
  reports: { href: "/reports", label: P.reports, icon: <ChartColumn />, roles: MANAGER },
  settings: { href: "/settings", label: P.settings, icon: <SlidersHorizontal />, roles: MANAGER },
  journal: { href: "/journal", label: P.journal, icon: <BookOpenText />, roles: MANAGER },
  chart: { href: "/chart", label: P.chart, icon: <ListTree />, roles: MANAGER },
} satisfies Record<string, MenuPage & Rights>;
type PageName = keyof typeof PAGES;

type Layout = [label: string | null, pages: PageName[]][];
const OWNER_MENU: Layout = [
  [null, ["home"]],
  [G.money, ["money", "accounts"]],
  [G.people, ["contacts", "invoices", "payroll"]],
  [G.business, ["reports"]],
  [null, ["settings"]],
];
const MENUS: Record<View, Layout> = {
  owner: OWNER_MENU,
  staff: OWNER_MENU,
  accountant: [
    [null, ["home"]],
    [G.daily, ["journal", "money", "invoices", "accounts", "contacts", "payroll"]],
    [G.books, ["chart", "reports"]],
    [null, ["settings"]],
  ],
};

export type Waiting = Partial<Record<PageName, MenuPage["waiting"]>>;

/** The menu of one view, with only the pages this person may open (SPEC.md 9.1). */
export function menuFor(
  view: View,
  roles: readonly string[],
  waiting: Waiting = {},
  sells = false,
): MenuGroup[] {
  return MENUS[view]
    .map(([label, names]) => ({
      label,
      pages: names.flatMap((name) => {
        const { roles: allowed, sells: forSellers, ...page } = PAGES[name] as MenuPage & Rights;
        if (allowed && !hasAnyRole(roles, allowed) && !(forSellers && sells)) return [];
        return [waiting[name]?.count ? { ...page, waiting: waiting[name] } : page];
      }),
    }))
    .filter((group) => group.pages.length > 0);
}

/** Every page this person may open, for the search. */
export function navFor(roles: readonly string[], sells = false): MenuPage[] {
  const pages = [
    ...menuFor("owner", roles, {}, sells),
    ...menuFor("accountant", roles, {}, sells),
  ].flatMap((g) => g.pages);
  return [...new Map(pages.map((p) => [p.href, p])).values()];
}

/** Whether this person may write invoices: then the page is in their menu. */
export const mayInvoice = (groups: MenuGroup[]) =>
  groups.some((g) => g.pages.some((p) => p.href === "/invoices"));

/** The bar at the bottom of a phone: two pages on each side of "Add"; the last is "More". */
export function barFor(groups: MenuGroup[]): MenuPage[] {
  const all = groups.flatMap((g) => g.pages);
  return ["/", "/transactions", "/counterparties"].flatMap(
    (href) => all.find((p) => p.href === href) ?? [],
  );
}
