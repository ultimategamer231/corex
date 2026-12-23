// Reports (docs/church-plan.md, C7). Each builds one table that the screen, the PDF and the
// Excel file all show, so the numbers always agree.
import type { Currency } from "@corex/core/money";
import { formatPhone } from "@corex/core/phone";
import { date } from "@corex/product/format";
import { periodFrom } from "@corex/product/period";
import { selectAll } from "@corex/product/queries";
import type { Cell, Period, ReportTable } from "@corex/product/report-table";
import type { Branches } from "./branches";
import { CURRENCY_NAME } from "./giving";
import { memberState, type MemberRow } from "./members";
import { plusDays } from "./souls";
import { monthTitle } from "./spending";
import { COLUMNS, periodWords, type StatementLine, statements, statementTable } from "./statements";
import type { ChurchDb, Database } from "./supabase";

/**
 * Who may open a report: `givers` see names with money, `totals` see money, `office` people,
 * `several` work in more than one branch.
 */
type Access = { givers: boolean; totals: boolean; office: boolean; several: boolean };

export const REPORTS = {
  statements: { label: "Giving statements", detail: "One page for each member", for: "givers" },
  giving: { label: "Giving by month", detail: "Both currencies, by type", for: "totals" },
  money: { label: "Income and expenses", detail: "What came in, what went out", for: "totals" },
  attendance: { label: "Attendance", detail: "By service and department", for: "office" },
  membership: { label: "Membership", detail: "New, active, away", for: "office" },
  souls: { label: "Soul-winning", detail: "Met, visited, joined", for: "office" },
  branches: { label: "Branches", detail: "Beside each other", for: "several" },
} as const satisfies Record<string, { label: string; detail: string; for: keyof Access }>;
export type ReportKind = keyof typeof REPORTS;

export const reportsFor = (access: Access) =>
  (Object.keys(REPORTS) as ReportKind[]).filter((k) => access[REPORTS[k].for]);

/** The two tables of attendance, and the lists of members. */
export const PARTS = {
  attendance: { services: "By service", departments: "By department" },
  membership: {
    active: "Active members",
    new: "New in these dates",
    away: "Not seen in six weeks",
    left: "Left or passed away",
  },
  branches: { together: "Together", months: "By month" },
} as const;

export type ReportParams = { report?: string; part?: string; from?: string; to?: string };
export type ReportRequest = { kind: ReportKind; part: string; period: Period };

const FIRST = "2000-01-01";
const LONGEST_DAYS = 3660;

/** What was asked for, or the first report this person may see. Null when there is none. */
export function readReportRequest(
  params: ReportParams,
  access: Access,
  today: string,
): ReportRequest | null {
  const mine = reportsFor(access);
  const kind = mine.find((k) => k === params.report) ?? mine[0];
  if (!kind) return null;
  const parts = kind in PARTS ? Object.keys(PARTS[kind as keyof typeof PARTS]) : [];
  const asked = periodFrom(params, { from: `${today.slice(0, 4)}-01-01`, to: today });
  // Ten years at most: every month is counted by itself.
  const to = asked.to < FIRST ? FIRST : asked.to > plusDays(today, 366) ? today : asked.to;
  const earliest = plusDays(to, -LONGEST_DAYS);
  const from = asked.from > to ? to : asked.from < earliest ? earliest : asked.from;
  return {
    kind,
    part: parts.find((p) => p === params.part) ?? parts[0] ?? "",
    period: { from, to },
  };
}

export function reportQuery({ kind, part, period }: ReportRequest): string {
  return new URLSearchParams({
    report: kind,
    ...(part ? { part } : {}),
    from: period.from,
    to: period.to,
  }).toString();
}

/** Only the list of new members depends on dates. */
export const usesDates = ({ kind, part }: Pick<ReportRequest, "kind" | "part">) =>
  kind !== "membership" || part === "new";

type Context = { db: ChurchDb; branches: Branches; today: string };
const args = (branches: Branches, period: Period) => ({
  // The database takes null for every branch; the generated types do not know that.
  p_branch: (branches.current?.id ?? null) as string,
  p_from: period.from,
  p_until: period.to,
});

/** With several branches, every report says which ones it is about. */
export async function buildReport(request: ReportRequest, context: Context): Promise<ReportTable> {
  const table = await build(request, context);
  const { several, current } = context.branches;
  if (!several || request.kind === "branches") return table;
  const about = current?.name ?? "all branches";
  return { ...table, subtitle: table.subtitle ? `${table.subtitle}, ${about}` : about };
}

function build(request: ReportRequest, context: Context): Promise<ReportTable> {
  switch (request.kind) {
    case "statements":
      return readStatements(request.period, context).then((list) =>
        statementTable(statements(list), request.period),
      );
    case "giving":
      return givingReport(request.period, context);
    case "money":
      return moneyReport(request.period, context);
    case "attendance":
      return request.part === "departments"
        ? departmentsReport(request.period, context)
        : servicesReport(request.period, context);
    case "membership":
      return membersReport(request, context);
    case "souls":
      return soulsReport(request.period, context);
    case "branches":
      return branchesReport(request, context);
  }
}

export function readStatements(
  period: Period,
  { db, branches }: Context,
  member?: string,
): Promise<StatementLine[]> {
  return selectAll((from, to) =>
    db
      .rpc("giving_statements", {
        ...args(branches, period),
        p_member: member ?? (null as unknown as string),
      })
      .order("member_id")
      .order("type_id")
      .order("currency")
      .range(from, to),
  );
}

type Line = { type: string; currency: string; amount_minor: number };
const byCurrency = (lines: Line[]): Cell[] =>
  COLUMNS.map((currency) => {
    const minor = sum(lines, currency);
    return minor === 0 ? "" : { minor, currency };
  });
const sum = (lines: Line[], currency: Currency) =>
  lines.reduce((n, l) => (l.currency === currency ? n + l.amount_minor : n), 0);
const add = (list: number[]) => list.reduce((a, b) => a + b, 0);
const typesOf = (lines: Line[]) => [...new Set(lines.map((l) => l.type))];

async function givingReport(period: Period, { db, branches }: Context): Promise<ReportTable> {
  const lines = await selectAll((from, to) =>
    db
      .rpc("giving_months", args(branches, period))
      .order("month")
      .order("type")
      .order("type_id")
      .order("currency")
      .range(from, to),
  );
  const months = [...new Set(lines.map((l) => l.month))];
  return {
    slug: "giving-by-month",
    title: "Giving by month",
    subtitle: periodWords(period),
    columns: [
      { label: "Month" },
      { label: "Type" },
      { label: "Liberian dollars", numeric: true },
      { label: "US dollars", numeric: true },
    ],
    rows: months.flatMap((month) => {
      const own = lines.filter((l) => l.month === month);
      return typesOf(own).map((type) => [
        monthTitle(month.slice(0, 7)),
        type,
        ...byCurrency(own.filter((l) => l.type === type)),
      ]);
    }),
    total: ["Total", "", ...byCurrency(lines)],
  };
}

async function moneyReport(period: Period, { db, branches }: Context): Promise<ReportTable> {
  const [income, spent] = await Promise.all([
    selectAll((from, to) =>
      db
        .rpc("giving_totals", args(branches, period))
        .order("type")
        .order("type_id")
        .order("currency")
        .order("method")
        .range(from, to),
    ),
    selectAll((from, to) =>
      db
        .rpc("expense_totals", args(branches, period))
        .order("type")
        .order("type_id")
        .order("currency")
        .range(from, to),
    ),
  ]);
  // First everything in one currency, then the other: the two are never added (CHU-07).
  const row = (type: string, currency: Currency, a: Line[], b: Line[]): Cell[] => {
    const [came, went] = [sum(a, currency), sum(b, currency)];
    const amounts = [came, went, came - went].map((minor) => ({ minor, currency }));
    return [type, CURRENCY_NAME[currency], ...amounts];
  };
  const of = (lines: Line[], currency: Currency) => lines.filter((l) => l.currency === currency);
  return {
    slug: "income-and-expenses",
    title: "Income and expenses",
    subtitle: periodWords(period),
    columns: [
      { label: "Type" },
      { label: "Currency" },
      { label: "Came in", numeric: true },
      { label: "Went out", numeric: true },
      { label: "Left", numeric: true },
    ],
    rows: COLUMNS.flatMap((currency) =>
      typesOf([...of(income, currency), ...of(spent, currency)])
        .sort((a, b) => a.localeCompare(b))
        .map((type) =>
          row(
            type,
            currency,
            income.filter((l) => l.type === type),
            spent.filter((l) => l.type === type),
          ),
        ),
    ),
    totals: COLUMNS.map((currency) => row("Total", currency, income, spent)),
  };
}

/** The branch as a column, while looking at more than one. */
function branchColumn({ several, current, all }: Branches) {
  const on = several && !current;
  return {
    head: on ? [{ label: "Branch" }] : [],
    cell: (id: string | null): Cell[] => (on ? [all.find((b) => b.id === id)?.name ?? ""] : []),
    gap: on ? [""] : [],
  };
}

async function servicesReport(period: Period, { db, branches }: Context): Promise<ReportTable> {
  const branch = branchColumn(branches);
  const list = await selectAll((from, to) => {
    const query = db
      .from("service_totals")
      .select("*")
      .gte("service_date", period.from)
      .lte("service_date", period.to);
    return (branches.current ? query.eq("branch_id", branches.current.id) : query)
      .order("service_date", { ascending: false })
      .order("starts_at")
      .order("id")
      .range(from, to);
  });
  // A service nobody was checked in at was not counted at all.
  const held = list.filter((s) => (s.members ?? 0) + (s.guests ?? 0) > 0);
  const members = add(held.map((s) => s.members ?? 0));
  const guests = add(held.map((s) => s.guests ?? 0));
  return {
    slug: "attendance-by-service",
    title: "Attendance by service",
    subtitle: periodWords(period),
    columns: [
      { label: "Date" },
      { label: "Service" },
      ...branch.head,
      { label: "Members", numeric: true },
      { label: "Guests", numeric: true },
      { label: "Everybody", numeric: true },
    ],
    rows: held.map((s) => [
      date(s.service_date),
      s.name ?? "",
      ...branch.cell(s.branch_id),
      s.members ?? 0,
      s.guests ?? 0,
      (s.members ?? 0) + (s.guests ?? 0),
    ]),
    total: ["Total", "", ...branch.gap, members, guests, members + guests],
  };
}

/** "68%" of the times somebody could have been there. */
const share = (came: number, people: number, times: number) =>
  people * times > 0 ? `${Math.min(100, Math.round((came / (people * times)) * 100))}%` : "";

async function departmentsReport(period: Period, { db, branches }: Context): Promise<ReportTable> {
  const branch = branchColumn(branches);
  const list = await selectAll((from, to) =>
    db
      .rpc("department_totals", args(branches, period))
      .order("name")
      .order("department_id")
      .range(from, to),
  );
  return {
    slug: "attendance-by-department",
    title: "Attendance by department",
    subtitle: periodWords(period),
    columns: [
      { label: "Department" },
      ...branch.head,
      { label: "People", numeric: true },
      { label: "Services", numeric: true },
      { label: "At services", numeric: true },
      { label: "Meetings", numeric: true },
      { label: "At meetings", numeric: true },
    ],
    rows: list.map((d) => [
      d.name,
      ...branch.cell(d.branch_id),
      d.people,
      d.services,
      share(d.came, d.people, d.services),
      d.meetings,
      share(d.met, d.people, d.meetings),
    ]),
  };
}

async function membersReport(
  { part, period }: ReportRequest,
  { db, branches, today }: Context,
): Promise<ReportTable> {
  const branch = branchColumn(branches);
  const list = (await selectAll((from, to) => {
    let query = db.from("member_list").select("*");
    if (branches.current) query = query.eq("branch_id", branches.current.id);
    if (part === "left") query = query.neq("status", "active");
    else query = query.eq("status", "active");
    if (part === "away") query = query.eq("away", true);
    if (part === "new") query = query.gte("joined_on", period.from).lte("joined_on", period.to);
    return query.order("last_name").order("first_name").order("id").range(from, to);
  })) as MemberRow[];
  const label = PARTS.membership[part as keyof typeof PARTS.membership];
  return {
    slug: `members-${part}`,
    title: "Membership",
    subtitle: [
      label,
      part === "new" ? periodWords(period) : date(today),
      `${list.length.toLocaleString("en-US")} ${list.length === 1 ? "person" : "people"}`,
    ].join(", "),
    columns: [
      { label: "Number" },
      { label: "Name" },
      ...branch.head,
      { label: "Phone" },
      { label: "Member since" },
      { label: "Departments" },
      { label: "Last seen" },
      { label: "Status" },
    ],
    rows: list.map((m) => [
      m.number,
      m.name,
      ...branch.cell(m.branch_id),
      m.phone ? formatPhone(m.phone) : "",
      m.joined_on ? date(m.joined_on) : "",
      m.departments ?? "",
      m.last_seen ? date(m.last_seen) : "",
      memberState(m, today).label,
    ]),
  };
}

async function soulsReport(period: Period, { db, branches }: Context): Promise<ReportTable> {
  const list = await selectAll((from, to) =>
    db.rpc("contact_months", args(branches, period)).order("month").range(from, to),
  );
  const row = (label: string, of: { met: number; visited: number; joined: number }[]): Cell[] => [
    label,
    add(of.map((m) => m.met)),
    add(of.map((m) => m.visited)),
    add(of.map((m) => m.joined)),
  ];
  return {
    slug: "soul-winning",
    title: "Soul-winning",
    subtitle: `People met ${periodWords(period)}, and what became of them`,
    columns: [
      { label: "Met in" },
      { label: "People met", numeric: true },
      { label: "Visited", numeric: true },
      { label: "Joined the church", numeric: true },
    ],
    rows: list.map((m) => row(monthTitle(m.month.slice(0, 7)), [m])),
    total: row("Total", list),
  };
}

type BranchLine = Pick<
  Database["church"]["Functions"]["branch_months"]["Returns"][number],
  "name" | "days" | "people"
> & {
  /** Null for somebody who does not see giving. */
  lrd_minor: number | null;
  usd_minor: number | null;
};

/** How many came on a usual day with a main service. */
export const usually = ({ days, people }: { days: number; people: number }): number =>
  days > 0 ? Math.round(people / days) : 0;

/** Always every branch: that is what it compares. */
async function branchesReport(
  { part, period }: ReportRequest,
  { db }: Context,
): Promise<ReportTable> {
  const args = { p_from: period.from, p_until: period.to };
  const money = (lines: BranchLine[]): Cell[] => {
    const [first] = lines;
    if (!first || first.lrd_minor === null) return [];
    const total = { LRD: "lrd_minor", USD: "usd_minor" } as const;
    return COLUMNS.map((currency) => {
      const minor = add(lines.map((l) => l[total[currency]] ?? 0));
      return minor === 0 ? "" : { minor, currency };
    });
  };
  const columns = (lines: BranchLine[]) =>
    lines[0] && lines[0].lrd_minor !== null
      ? COLUMNS.map((c) => ({ label: CURRENCY_NAME[c], numeric: true }))
      : [];
  const services = { label: "Services", numeric: true };
  const usual = { label: "Usually came", numeric: true };
  if (part === "months") {
    const list = await selectAll((from, to) =>
      db
        .rpc("branch_months", args)
        .order("month")
        .order("is_main", { ascending: false })
        .order("name")
        .order("branch_id")
        .range(from, to),
    );
    return {
      slug: "branches-by-month",
      title: "Branches by month",
      subtitle: periodWords(period),
      columns: [{ label: "Month" }, { label: "Branch" }, services, usual, ...columns(list)],
      rows: list.map((b) => [
        monthTitle(b.month.slice(0, 7)),
        b.name,
        b.days,
        usually(b),
        ...money([b]),
      ]),
      total: ["Total", "", "", "", ...money(list)],
    };
  }
  const list = await selectAll((from, to) =>
    db
      .rpc("branch_totals", args)
      .order("is_main", { ascending: false })
      .order("name")
      .order("branch_id")
      .range(from, to),
  );
  const members = add(list.map((b) => b.members));
  return {
    slug: "branches",
    title: "Branches",
    subtitle: periodWords(period),
    columns: [
      { label: "Branch" },
      { label: "Members today", numeric: true },
      services,
      usual,
      ...columns(list),
    ],
    rows: list.map((b) => [b.name, b.members, b.days, usually(b), ...money([b])]),
    total: ["Total", members, "", "", ...money(list)],
  };
}
