import { todayIso } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { getBusiness, getShow } from "@/lib/business";
import { hoursAccess } from "@/lib/hours-access";
import { type HoursQuery, readHoursQuery, wholeMonth } from "@/lib/hours-view";
import { getSettings } from "@/lib/org";
import { reportFile } from "@/lib/report/load";
import type { Sheet, Value } from "@/lib/report/sheet";
import { READERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.hours;
const time = (minutes: number): Value => ({ count: Math.round((minutes / 60) * 10_000) / 10_000 });

/** The hours of the page as an Excel file, as numbers that can be added up. */
export async function GET(request: Request) {
  const { supabase, member } = await requireRoles(READERS);
  const access = await hoursAccess(supabase, member.roles);
  if (access.state === "off") return new Response(null, { status: 404 });
  const query = Object.fromEntries(new URL(request.url).searchParams) as HoursQuery;
  const [show, settings, business] = await Promise.all([getShow(), getSettings(), getBusiness()]);
  const today = todayIso(settings.timezone);
  const { tab, month, filter } = readHoursQuery(query, true, today);
  const base = {
    title: tab === "people" ? `${W.title}: ${W.tabs.people}` : W.title,
    when: month ? show.month(`${month}-01`) : W.allMonths,
    how: W.title,
    currency: business.main_currency,
    slug: "hours",
    list: true,
  };
  const days = month ? [month] : [];
  if (tab === "people") {
    const { from, to } = wholeMonth(month ?? today.slice(0, 7));
    const list = rows(await supabase.rpc("hours_totals", { p_from: from, p_to: to }))
      .map((t) => ({ ...t, name: access.names.get(t.employee_id) ?? "" }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const keys = ["minutes", "waiting", "unbilled", "unpaid"] as const;
    const sheet: Sheet = {
      ...base,
      columns: [
        { label: W.person, kind: "text" },
        { label: W.approvedTime, kind: "count" },
        { label: W.waitingTime, kind: "count" },
        { label: W.unbilled, kind: "count" },
        { label: W.unpaid, kind: "count" },
      ],
      rows: list.map((t) => ({
        look: "line",
        cells: [t.name, ...keys.map((k) => time(Number(t[k])))],
      })),
      foot: [
        {
          look: "sum",
          cells: [W.total, ...keys.map((k) => time(list.reduce((s, t) => s + Number(t[k]), 0)))],
        },
      ],
    };
    return reportFile(supabase, sheet, "xlsx", days);
  }
  const list = await selectAll((from, to) => {
    let q = supabase
      .from("hours")
      .select("id, employee_id, worked_on, minutes, billable, note, state, projects(name)");
    if (filter.period)
      q = q.gte("worked_on", filter.period.from).lte("worked_on", filter.period.to);
    if (filter.employee) q = q.eq("employee_id", filter.employee);
    if (filter.project) q = q.eq("project_id", filter.project);
    if (filter.state) q = q.eq("state", filter.state);
    return q.order("worked_on").order("id").range(from, to);
  });
  const states: Record<string, string> = W.states;
  const sheet: Sheet = {
    ...base,
    columns: [
      { label: W.day, kind: "day" },
      { label: W.person, kind: "text" },
      { label: W.project, kind: "text" },
      { label: W.note, kind: "text" },
      { label: W.state, kind: "text" },
      { label: W.forCustomer, kind: "text" },
      { label: W.time, kind: "count" },
    ],
    rows: list.map((h) => ({
      look: "line",
      cells: [
        { day: h.worked_on },
        access.names.get(h.employee_id) ?? "",
        h.projects?.name ?? null,
        h.note,
        states[h.state] ?? "",
        h.billable ? W.yes : null,
        time(h.minutes),
      ],
    })),
    foot: [
      {
        look: "sum",
        cells: [
          W.total,
          null,
          null,
          null,
          null,
          null,
          time(list.reduce((s, h) => s + h.minutes, 0)),
        ],
      },
    ],
  };
  return reportFile(supabase, sheet, "xlsx", days);
}
