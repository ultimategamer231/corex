// Closing a month and a year (FIN-32 to FIN-37, FIN-85). What may be closed or opened again is
// decided in the database (packages/db/finance/migrations/0016_closing.sql).
import { cache } from "react";
import { rows, selectAll } from "@corex/product/queries";
import { words } from "@/words";
import { localDay } from "./bank/data";
import { getBusiness } from "./business";
import type { State } from "@/components/state";
import type { ComponentProps } from "react";
import { getSettings } from "./org";
import { monthEnd, monthStart } from "./report/period";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";
import { getSession } from "./session";
import { periodName } from "./taxes";

const W = words.closing;
const C = W.checks;
export type Look = ComponentProps<typeof State>["look"];

export type ClosingWork = {
  /** The last closed month. */
  closed_to: string | null;
  /** The month to close now. */
  next: string | null;
  opened: { month: string; until: string } | null;
  can_open: string | null;
  requests: { id: string; month: string; name: string; reason: string; at: string }[];
  /** Year-end entries that wait for the Owner. */
  entries: number;
  /** Closed months whose entries are not the ones they were closed with. */
  changed: string[];
};

export const loadClosingWork = cache(async (): Promise<ClosingWork | null> => {
  const { supabase } = await getSession();
  return rows(await supabase.rpc("closing_work")) as ClosingWork | null;
});

export type Year = {
  id: string;
  name: string;
  starts_on: string;
  ends_on: string;
  state: string;
  closed_at: string | null;
};

/** The business years since the books began, the newest first. */
export async function loadYears(db: FinanceDb, booksStart: string): Promise<Year[]> {
  return db
    .from("business_years")
    .select("id, name, starts_on, ends_on, state, closed_at")
    .gte("ends_on", booksStart)
    .order("starts_on", { ascending: false })
    .then(rows);
}

export type Month = { month: string; state: string; open_until: string | null };

export async function loadMonths(db: FinanceDb, from: string, to: string): Promise<Month[]> {
  return db
    .from("months")
    .select("month, state, open_until")
    .gte("month", from)
    .lte("month", to)
    .order("month")
    .then(rows);
}

/** Until the last minute of a day, in the time zone of the business: "Friday 2 January 2027, 23:59". */
export async function momentText(at: string, show: Show, end = false): Promise<string> {
  const { timezone } = await getSettings();
  const date = new Date(Date.parse(at) - (end ? 60_000 : 0));
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
  const day = await localDay(date.toISOString());
  return `${end ? show.longDay(day) : show.day(day)}, ${time}`;
}

/** Closed, also when the days it was open again are over (FIN-34). */
export const isClosed = (m: Month | undefined, now = Date.now()) =>
  m !== undefined &&
  (m.state === "closed" || (m.open_until !== null && Date.parse(m.open_until) <= now));

export type MonthName = "closed" | "opened" | "ready" | "open" | "running" | "later" | "before";

/** The twelve months of a business year with what each one is now. */
export function monthsOf(
  year: Pick<Year, "starts_on">,
  months: readonly Month[],
  { booksStart, today, next }: { booksStart: string; today: string; next: string | null },
): { month: string; state: MonthName }[] {
  const known = new Map(months.map((m) => [m.month, m]));
  return Array.from({ length: 12 }, (_x, i) => {
    const month = monthStart(year.starts_on, i);
    const row = known.get(month);
    const name = ((): MonthName => {
      if (monthEnd(month) < booksStart) return "before";
      if (isClosed(row)) return "closed";
      if (row?.open_until) return "opened";
      if (month > today) return "later";
      if (month === monthStart(today)) return "running";
      return month === next ? "ready" : "open";
    })();
    return { month, state: name };
  });
}

// The checklist (FIN-33) -------------------------------------------------------------------

export type Check = {
  /** "bank:<id>" or "invoices": the same name the database gives in an error. */
  key: string;
  state: "done" | "open" | "must" | "info";
  title: string;
  about: string;
  href: string | null;
};
type Found = {
  what: string;
  id: string | null;
  name: string | null;
  state: string;
  about: unknown;
};

export async function loadChecks(db: FinanceDb, month: string, show: Show): Promise<Check[]> {
  const found = (await db
    .rpc("closing_check", { p_month: month })
    .then(rows)) as unknown as Found[];
  return Promise.all(found.map((f) => checkOf(f, month, show)));
}

/** What a row of the checklist, or an exception that was kept, says in words. */
export async function checkOf(f: Found, month: string, show: Show): Promise<Check> {
  const about = (f.about ?? {}) as Record<string, unknown>;
  const n = Number(about.count ?? 0);
  const name = f.name ?? "";
  const text = (v: unknown) => (typeof v === "string" ? v : null);
  const done = f.state === "done";
  const said = async (): Promise<[title: string, about: string, href: string | null]> => {
    switch (f.what) {
      case "bank": {
        const upTo = text(about.up_to);
        const lines = Number(about.lines ?? 0);
        return [
          C.bank(name),
          done && upTo
            ? C.bankDone(show.day(upTo))
            : lines > 0
              ? C.bankLines(lines)
              : upTo
                ? C.bankUpTo(show.day(upTo), show.day(monthEnd(month)))
                : C.bankNever,
          `/accounts/${f.id}/match`,
        ];
      }
      case "cash": {
        const counted = text(about.counted);
        return [
          C.cash(name),
          !counted
            ? C.cashNever
            : done
              ? C.cashDone(show.day(counted))
              : C.cashAfter(Number(about.after ?? 0), show.day(counted)),
          `/accounts/${f.id}/count`,
        ];
      }
      case "invoices":
        return [C.invoices, n ? C.invoicesOpen(n) : C.none, "/invoices?status=draft"];
      case "bills":
        return [C.bills, n ? C.billsOpen(n) : C.none, "/bills?status=draft"];
      case "payroll":
        return [C.payroll, n ? C.payrollOpen(n) : C.none, "/payroll"];
      case "days":
        return [C.days, n ? C.daysOpen(n) : C.none, "/day-totals"];
      case "device": {
        const seen = text(about.seen);
        const day = seen ? show.day(await localDay(seen)) : null;
        return [
          C.device(name),
          day ? (done ? C.deviceDone(day) : C.deviceOpen(day)) : C.deviceNever,
          null,
        ];
      }
      case "device_work":
        return [C.deviceWork, n ? C.deviceWorkOpen(n) : C.none, null];
      case "stock":
        return [C.stock, n ? C.stockBelow(n) : C.stockDone, "/stock?show=below"];
      case "unbilled":
        return [C.unbilled, C.unbilledOpen(n), "/stock/deliveries"];
      case "loans":
        return [C.loans, C.loansOpen(n), "/loans"];
      case "purpose":
        return [
          C.purpose,
          Number(about.short) > 0
            ? C.purposeShort(show.money(Number(about.short), (await getBusiness()).main_currency))
            : C.purposeOpen(n),
          "/grants/money",
        ];
      case "things":
        return [C.things, C.thingsOpen(n), "/owned"];
      case "values": {
        const months = (about.months ?? []) as string[];
        return [
          C.values,
          months.length ? C.valuesOpen(months.map((m) => show.month(m)).join(", ")) : C.none,
          "/accounts",
        ];
      }
      default: {
        const [from, to] = [text(about.from), text(about.to)];
        return [
          C.tax,
          !done && from && to ? C.taxOpen(periodName(from, to, show)) : C.taxDone,
          "/taxes",
        ];
      }
    }
  };
  const [title, words_, href] = await said();
  return {
    key: f.id ? `${f.what}:${f.id}` : f.what,
    state: f.state as Check["state"],
    title,
    about: words_,
    href: done ? null : href,
  };
}

// What was kept ----------------------------------------------------------------------------

export type Figures = {
  currency: string;
  earned: number;
  spent: number;
  assets: number;
  customers: number;
  suppliers: number;
};
export type KeptAccount = {
  id: string;
  code: string;
  name: string;
  type: "asset" | "liability" | "equity" | "income" | "cost";
  section: string;
  moved: number;
  balance: number;
};
export type Kept = Figures & { accounts: KeptAccount[] };

/** The figures of a month now, with the last entry they are made of. */
export async function figuresNow(db: FinanceDb, month: string) {
  return rows(await db.rpc("month_now", { p_month: month })) as unknown as Figures & {
    seen: number;
  };
}

export type ReportLine = {
  id: string;
  version: number;
  cause: "closed" | "by_itself" | "year_end";
  made_name: string;
  made_at: string;
};

export async function loadReportsOf(db: FinanceDb, month: string): Promise<ReportLine[]> {
  return (await selectAll((from, to) =>
    db
      .from("month_reports")
      .select("id, version, cause, made_name, made_at")
      .eq("month", month)
      .order("version", { ascending: false })
      .range(from, to),
  )) as ReportLine[];
}

/** "2026-11" from an address as the first day of that month, or null. */
export const monthFrom = (text: string): string | null =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(text) ? `${text}-01` : null;
export const monthHref = (month: string) => `/closing/${month.slice(0, 7)}`;

export const HAND_LOOK: Record<string, Look> = {
  waiting: "waits",
  booked: "done",
  declined: "wrong",
  cancelled: "quiet",
};
