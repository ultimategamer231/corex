import Link from "next/link";
import type * as React from "react";
import { State } from "@/components/state";
import { Table, Td, Th } from "@/components/table";
import { HOURS_LOOK, type HoursState, timeText } from "@/lib/hours";
import type { HoursRow } from "@/lib/hours-data";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.hours;
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

export const HoursSign = ({ state }: { state: string }) => (
  <State look={HOURS_LOOK[state as HoursState]}>{W.states[state as HoursState]}</State>
);

/** What became of hours beside their state: "Paid, on an invoice". */
const more = (h: HoursRow) =>
  [
    h.payslip_id ? W.paid : null,
    h.invoice_id ? W.billed : h.billable ? W.forCustomer : null,
  ].filter((t) => t !== null);

/** Days with hours. `names`: of everybody, or none when it is one person's own list. */
export function HoursTable({
  list,
  names,
  project = true,
  show,
  tick,
}: {
  list: HoursRow[];
  names?: Map<string, string>;
  /** False on the page of a project. */
  project?: boolean;
  show: Show;
  /** A box in front of each row. */
  tick?: (row: HoursRow, name: string) => React.ReactNode;
}) {
  return (
    <Table>
      <thead>
        <tr>
          {tick ? (
            <Th className="w-11">
              <span className="sr-only">{W.chooseHead}</span>
            </Th>
          ) : null}
          <Th>{W.day}</Th>
          {names ? <Th className="@max-lg:hidden">{W.person}</Th> : null}
          {project ? <Th className="@max-2xl:hidden">{W.project}</Th> : null}
          <Th className="@max-3xl:hidden">{W.note}</Th>
          {tick ? null : <Th className="@max-lg:hidden">{W.state}</Th>}
          <Th numeric>{W.time}</Th>
        </tr>
      </thead>
      <tbody>
        {list.map((h) => {
          const who = names?.get(h.employee_id) ?? "";
          const small = [names ? who : null, project ? h.projects?.name : null].filter(Boolean);
          return (
            <tr key={h.id}>
              {tick ? <Td className="py-0">{tick(h, who)}</Td> : null}
              <Td className="py-1">
                <Link
                  className={`${link} whitespace-nowrap`}
                  href={`/hours/${h.id}`}
                  aria-label={W.chooseOne(who || W.title, show.day(h.worked_on))}
                >
                  {show.day(h.worked_on)}
                </Link>
                {small.length > 0 ? (
                  <span className="block pb-1 text-sm text-muted @2xl:hidden">
                    {small.join(", ")}
                  </span>
                ) : null}
                {tick ? null : (
                  <span className="block pb-2 @lg:hidden">
                    <HoursSign state={h.state} />
                  </span>
                )}
              </Td>
              {names ? <Td className="@max-lg:hidden">{who}</Td> : null}
              {project ? <Td className="@max-2xl:hidden">{h.projects?.name}</Td> : null}
              <Td className="max-w-80 truncate @max-3xl:hidden">{h.note}</Td>
              {tick ? null : (
                <Td className="@max-lg:hidden">
                  <HoursSign state={h.state} />
                  {more(h).length > 0 ? (
                    <span className="mt-0.5 block text-sm text-muted">{more(h).join(", ")}</span>
                  ) : null}
                </Td>
              )}
              <Td numeric className="font-semibold">
                {timeText(h.minutes)}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
