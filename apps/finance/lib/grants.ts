// Grants and gifts with a purpose, as the pages and the donor report read them (F21). The rules are in
// packages/db/finance/migrations/0027_grants.sql.
import type { Database } from "@corex/db/types/finance";
import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import { notFound } from "next/navigation";
import type { ComponentProps } from "react";
import type { State } from "@/components/state";
import { words } from "@/words";
import { getBusiness, getShow } from "./business";
import { loadAccounts, loadCategories, loadCounterparties } from "./finance";
import { daysAfter } from "./form-starts";
import { forInput } from "./amounts";
import { documentOf } from "./journal-entry";
import { getSettings } from "./org";
import { dayBefore } from "./report/period";
import { fileName, money, type Row, type Sheet, some } from "./report/sheet";
import { loadCurrencies } from "./sale-form";
import type { Show } from "./show";
import type { FinanceDb } from "./supabase";

const W = words.grants;
type Look = ComponentProps<typeof State>["look"];
type Functions = Database["finance"]["Functions"];

/** The first day there is. */
export const EVER = "0001-01-01";

export type GrantFigures = Omit<Functions["grant_figures"]["Returns"][number], "grant_id">;
export const NO_MONEY: GrantFigures = {
  came: 0,
  spent: 0,
  came_base: 0,
  spent_base: 0,
  here_base: 0,
  other_base: 0,
};

/** What came and what was spent, in the currency of each donor, for the grants of one page. */
export async function grantFigures(db: FinanceDb, ids: string[], to?: string) {
  if (ids.length === 0) return new Map<string, GrantFigures>();
  const list = rows(await db.rpc("grant_figures", { p_ids: ids, ...(to ? { p_to: to } : {}) }));
  return new Map(list.map(({ grant_id, ...f }) => [grant_id, f]));
}

export async function loadGrant(db: FinanceDb, id: string) {
  if (!isUuid(id)) notFound();
  const grant = await db
    .from("grants")
    .select(
      "*, counterparties(name), accounts(name), chart_accounts(name), grant_lines(line_no, name, amount_minor, accounts), grant_rates(valid_from, rate, divides), projects(id, name, state)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!grant) notFound();
  return {
    ...grant,
    grant_lines: grant.grant_lines.sort((a, b) => a.line_no - b.line_no),
    grant_rates: grant.grant_rates.sort((a, b) => (a.valid_from < b.valid_from ? -1 : 1)),
    projects: grant.projects.sort((a, b) => a.name.localeCompare(b.name)),
  };
}
export type Grant = Awaited<ReturnType<typeof loadGrant>>;

/** How it stands: finished, a report is due, its time is over, or running. */
export function grantSign(
  g: { state: string; ends_on: string | null; report_on: string | null },
  today: string,
): { look: Look; label: string } {
  if (g.state === "done") return { look: "done", label: W.states.done };
  if (g.report_on && g.report_on <= daysAfter(today, 14))
    return { look: g.report_on < today ? "wrong" : "waits", label: W.states.report };
  if (g.ends_on && g.ends_on < today) return { look: "waits", label: W.states.ended };
  return { look: "quiet", label: W.states.open };
}

/** "1 EUR = 1.1 USD": the way people say this rate. */
export function rateText(
  r: { rate: number; divides: boolean },
  currency: string,
  main: string,
): string {
  const rate = String(Number(r.rate));
  return r.divides ? W.rateOne(main, rate, currency) : W.rateOne(currency, rate, main);
}

/** The lists and what stands in the form, for a new grant or one that exists. */
export async function grantForm(db: FinanceDb, grant?: Grant) {
  const [business, contacts, accounts, categories, currencies, free, booked, settings] =
    await Promise.all([
      getBusiness(),
      loadCounterparties(db),
      loadAccounts(db),
      loadCategories(db),
      loadCurrencies(),
      selectAll((from, to) =>
        db
          .from("projects")
          .select("id, name")
          .eq("kind", "project")
          .eq("state", "open")
          .is("grant_id", null)
          .order("name")
          .order("id")
          .range(from, to),
      ),
      grant
        ? db.from("journal_lines").select("id").eq("grant_id", grant.id).limit(1).then(rows)
        : [],
      getSettings(),
    ]);
  const { country, main_currency: main } = business;
  const own = grant?.projects ?? [];
  return {
    start: {
      kind: grant?.kind ?? "grant",
      name: grant?.name ?? "",
      code: grant?.code ?? "",
      purpose: grant?.purpose ?? "",
      donor: grant?.contact_id ?? "",
      currency: grant?.currency ?? main,
      amount: grant?.amount_minor ? forInput(grant.amount_minor, grant.currency, country) : "",
      starts: grant?.starts_on ?? "",
      ends: grant?.ends_on ?? "",
      report: grant?.report_on ?? "",
      account: grant?.account_id ?? "",
      counts: grant?.counts ?? "spent",
      income: grant?.income_account_id ?? "",
      lines: (grant?.grant_lines ?? []).map((l) => ({
        name: l.name,
        amount: forInput(l.amount_minor, grant?.currency ?? main, country),
        accounts: l.accounts,
      })),
      projects: own.map((p) => p.id),
    },
    seen: grant?.revision,
    booked: booked.length > 0,
    donors: contacts
      .filter((c) => c.type !== "vendor" && (c.active || c.id === grant?.contact_id))
      .map(({ id, name }) => ({ id, name })),
    accounts: accounts
      .filter((a) => a.active || a.id === grant?.account_id)
      .map(({ id, name, currency }) => ({ id, name, currency })),
    costs: categories
      .filter((c) => c.type === "cost" && (c.active || isInBudget(grant, c.id)))
      .map(({ id, name }) => ({ id, name })),
    income: categories
      .filter(
        (c) =>
          c.type === "income" &&
          !["exchange", "things_sold"].includes(c.key ?? "") &&
          (c.active || c.id === grant?.income_account_id),
      )
      .map(({ id, name }) => ({ id, name })),
    projects: [...own.map(({ id, name }) => ({ id, name })), ...free],
    currencies: [...new Set([main, ...currencies, ...(grant ? [grant.currency] : [])])],
    main,
    country,
    today: todayIso(settings.timezone),
  };
}
const isInBudget = (grant: Grant | undefined, id: string) =>
  grant?.grant_lines.some((l) => l.accounts.includes(id)) ?? false;

// The donor report (FIN-60) --------------------------------------------------------------------------

export type GrantCost = Functions["grant_entries"]["Returns"][number];
const PART = 1000;

/** Every cost of some days, the newest first. The database gives a thousand at a time. */
export async function allCosts(db: FinanceDb, id: string, from: string, to: string) {
  const list: GrantCost[] = [];
  for (;;) {
    const more = rows(
      await db.rpc("grant_entries", {
        p_id: id,
        p_from: from,
        p_to: to,
        p_skip: list.length,
        p_limit: PART,
      }),
    );
    list.push(...more);
    if (more.length < PART) return list;
  }
}

/** Budget and spent for each line, in the order of the budget; what is in no line stands last, with its own words. */
export async function donorLines(db: FinanceDb, id: string, days: { from: string; to: string }) {
  const list = rows(await db.rpc("donor_report", { p_id: id, p_from: days.from, p_to: days.to }));
  return list
    .toSorted((a, b) => (a.line_no || 9999) - (b.line_no || 9999))
    .map((l) => ({ ...l, name: l.line_no === 0 ? W.notInBudget : l.name }));
}

/** What a cost was: the words somebody wrote, or its category. */
export function costNames(categories: { id: string; name: string }[]) {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const kinds: Record<string, string> = words.books.kinds;
  return (c: Pick<GrantCost, "memo" | "account_id" | "source_kind">): string =>
    c.memo || (names.get(c.account_id) ?? kinds[c.source_kind] ?? words.books.kinds.other);
}

/** The days a report is about: what was asked for, or the whole time of the grant until today. */
export async function reportDays(
  grant: Pick<Grant, "starts_on" | "ended_on">,
  asked: { from?: string; to?: string },
) {
  const today = todayIso((await getSettings()).timezone);
  const real = (day?: string) =>
    day && /^\d{4}-\d\d-\d\d$/.test(day) && !Number.isNaN(Date.parse(day)) ? day : undefined;
  const [a, b] = [
    real(asked.from) ?? grant.starts_on ?? `${today.slice(0, 4)}-01-01`,
    real(asked.to) ?? grant.ended_on ?? today,
  ];
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

const about = (grant: Grant, days: { from: string; to: string }, show: Show) => ({
  when: words.reports.between(show.day(days.from), show.day(days.to)),
  how: [
    W.inCurrency(grant.currency),
    ...(grant.counterparties ? [`${W.donor}: ${grant.counterparties.name}`] : []),
    ...(grant.code ? [`${W.code}: ${grant.code}`] : []),
  ].join(", "),
  currency: grant.currency,
});

/** Budget, spent and left for each line, in the currency of the donor, from the figures of the ledger. */
export async function donorSheet(
  db: FinanceDb,
  grant: Grant,
  days: { from: string; to: string },
): Promise<Sheet> {
  const before = dayBefore(days.from);
  const [lines, was, now, show, { main_currency: main }] = await Promise.all([
    donorLines(db, grant.id, days),
    days.from <= EVER ? null : grantFigures(db, [grant.id], before),
    grantFigures(db, [grant.id], days.to),
    getShow(),
    getBusiness(),
  ]);
  const old = was?.get(grant.id) ?? NO_MONEY;
  const all = now.get(grant.id) ?? NO_MONEY;
  const budget = lines.some((l) => l.line_no > 0);
  const cells = (name: string, b: number, x: number, s: number): Row["cells"] => [
    name,
    money(b),
    some(x),
    money(s),
    money(b - x - s),
  ];
  const sum = (of: (l: (typeof lines)[number]) => number) =>
    lines.reduce((total, l) => total + of(l), 0);
  const left = all.came - all.spent;
  return {
    slug: fileName(`${W.donorReport} ${grant.name}`),
    title: grant.name,
    ...about(grant, days, show),
    columns: [
      { label: budget ? W.budgetLine : W.what, kind: "text" },
      { label: W.budget, kind: "money", wide: true },
      { label: W.before, kind: "money", wide: true },
      { label: W.spent, kind: "money" },
      { label: W.left, kind: "money" },
    ],
    rows: budget
      ? lines.map((l): Row => ({
          look: "line",
          cells: cells(l.name, l.budget, l.before, l.spent),
        }))
      : [
          {
            look: "line",
            cells: cells(
              grant.purpose ?? grant.name,
              grant.amount_minor ?? all.came,
              old.spent,
              all.spent - old.spent,
            ),
          },
        ],
    foot: budget
      ? [
          {
            look: "result",
            cells: cells(
              W.total,
              sum((l) => l.budget),
              sum((l) => l.before),
              sum((l) => l.spent),
            ),
          },
        ]
      : [],
    list: false,
    extra: {
      title: W.extra,
      rows: [
        [W.cameBefore, old.came],
        [W.cameNow, all.came - old.came],
        [W.spentBefore, -old.spent],
        [W.spentNow, -(all.spent - old.spent)],
        left < 0 ? [W.stillOwed, left, true] : [W.notSpent, left, true],
      ],
    },
    ...(grant.currency === main
      ? {}
      : {
          note: W.ratesNote(
            grant.grant_rates
              .map((r) => W.rateLine(rateText(r, grant.currency, main), show.day(r.valid_from)))
              .join("; "),
          ),
        }),
  };
}

/** Each cost with the number of its entry, which stands on the page of its receipt too. */
export async function costsSheet(
  db: FinanceDb,
  grant: Grant,
  days: { from: string; to: string },
): Promise<Sheet> {
  const [costs, categories, show] = await Promise.all([
    allCosts(db, grant.id, days.from, days.to),
    loadCategories(db),
    getShow(),
  ]);
  const names = costNames(categories);
  const lines = new Map(grant.grant_lines.map((l) => [l.line_no, l.name]));
  return {
    slug: fileName(`${W.costList} ${grant.name}`),
    title: `${W.costs}: ${grant.name}`,
    ...about(grant, days, show),
    columns: [
      { label: W.number, kind: "text", wide: true },
      { label: W.when, kind: "day" },
      { label: W.what, kind: "text" },
      { label: W.paidTo, kind: "text", wide: true },
      ...(lines.size > 0 ? [{ label: W.budgetLine, kind: "text", wide: true } as const] : []),
      { label: W.photos, kind: "count", wide: true },
      { label: W.inOwn, kind: "money", wide: true },
      { label: `${W.spent}, ${grant.currency}`, kind: "money" },
    ],
    rows: costs.map((c): Row => {
      const page =
        documentOf({ source: c.source_kind, sourceId: c.source_id }) ?? `/journal/${c.entry_no}`;
      return {
        look: "line",
        cells: [
          String(c.entry_no),
          { day: c.entry_date },
          names(c),
          c.contact,
          ...(lines.size > 0 ? [lines.get(c.line_no) ?? W.notInBudget] : []),
          c.files > 0 ? { count: c.files } : null,
          { minor: c.minor, currency: c.currency },
          money(c.donor),
        ],
        links: [`/journal/${c.entry_no}`, null, page],
      };
    }),
    foot:
      costs.length > 0
        ? [
            {
              look: "result",
              cells: [
                W.total,
                null,
                null,
                null,
                ...(lines.size > 0 ? [null] : []),
                null,
                null,
                money(costs.reduce((sum, c) => sum + c.donor, 0)),
              ],
            },
          ]
        : [],
    list: true,
  };
}
/** Every grant on one day, for the reports: each in the currency of its donor. */
export async function grantsOn(db: FinanceDb, day: string) {
  const list = await selectAll((from, to) =>
    db
      .from("grants")
      .select("id, name, currency, amount_minor, starts_on, counterparties(name)")
      .order("name")
      .order("id")
      .range(from, to),
  );
  const figures = new Map<string, GrantFigures>();
  for (let i = 0; i < list.length; i += 100)
    for (const [id, f] of await grantFigures(
      db,
      list.slice(i, i + 100).map((g) => g.id),
      day,
    ))
      figures.set(id, f);
  return list.map((g) => ({ ...g, ...(figures.get(g.id) ?? NO_MONEY) }));
}

// Costs that several share (FIN-61) -------------------------------------------------------------------

export type SharedCost = {
  id: string;
  name: string;
  note: string | null;
  state: string;
  /** Each way it was divided, the newest first. */
  keys: { from: string; parts: { project: string | null; name: string; share: number }[] }[];
};

export async function loadShared(db: FinanceDb, ids: string[]): Promise<SharedCost[]> {
  if (ids.length === 0) return [];
  const [list, shares] = await Promise.all([
    db.from("projects").select("id, name, note, state").in("id", ids).order("name").then(rows),
    selectAll((from, to) =>
      db
        .from("project_shares")
        .select(
          "project_id, valid_from, line_no, part_id, share, part:projects!project_shares_part_id_fkey(name)",
        )
        .in("project_id", ids)
        .order("project_id")
        .order("valid_from", { ascending: false })
        .order("line_no")
        .range(from, to),
    ),
  ]);
  return list.map((p) => {
    const own = shares.filter((s) => s.project_id === p.id);
    return {
      ...p,
      keys: [...new Set(own.map((s) => s.valid_from))].map((from) => ({
        from,
        parts: own
          .filter((s) => s.valid_from === from)
          .map((s) => ({
            project: s.part_id,
            name: s.part?.name ?? words.shared.own,
            share: Number(s.share),
          })),
      })),
    };
  });
}

/** "50% Clinic, 25% School, 25% Own money". */
export function keyText(parts: SharedCost["keys"][number]["parts"], show: Show): string {
  const all = parts.reduce((sum, p) => sum + p.share, 0);
  return parts
    .map((p) =>
      words.shared.part(`${show.figure(Math.round((p.share / all) * 10_000) / 100)}%`, p.name),
    )
    .join(", ");
}
