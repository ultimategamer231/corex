import { isUuid } from "@corex/product/ids";
import type { HoursTab } from "@/components/hours/tabs";
import type { HoursFilter } from "./hours-data";

export type HoursQuery = Partial<
  Record<"show" | "month" | "employee" | "project" | "state" | "page" | "done", string>
>;

/** "2027-02": its first and its last day. */
export function wholeMonth(month: string) {
  const [year = 0, n = 1] = month.split("-").map(Number);
  return {
    from: `${month}-01`,
    to: new Date(Date.UTC(year, n, 0)).toISOString().slice(0, 10),
  };
}

/** What a page of hours or its file was asked for. */
export function readHoursQuery(q: HoursQuery, all: boolean, today: string) {
  const tab: HoursTab = all && (q.show === "waiting" || q.show === "people") ? q.show : "all";
  const asked = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? "") ? q.month : undefined;
  // The list of people is always about one month.
  const month = tab === "people" ? (asked ?? today.slice(0, 7)) : asked;
  const filter: HoursFilter = {
    period: month ? wholeMonth(month) : undefined,
    employee: all && isUuid(q.employee) ? q.employee : undefined,
    project: isUuid(q.project) ? q.project : undefined,
    state:
      tab === "waiting"
        ? "waiting"
        : q.state === "waiting" || q.state === "approved" || q.state === "sent_back"
          ? q.state
          : undefined,
  };
  return {
    tab,
    month,
    filter,
    choices: {
      show: tab === "all" ? undefined : tab,
      month,
      employee: filter.employee,
      project: filter.project,
      state: tab === "waiting" ? undefined : filter.state,
    },
  };
}

/** This month and the eleven before it, and an older one that was asked for. */
export function monthsBack(today: string, also?: string): string[] {
  const [year, month] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const list = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 7),
  );
  return also && !list.includes(also) ? [...list, also] : list;
}
