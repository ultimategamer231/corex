import { Initials } from "@corex/ui/components/initials";
import Link from "next/link";
import type { Activity } from "../activity";
import { longDay, todayIso } from "../format";

const time = (at: string, timezone: string) =>
  new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" })
    .format(new Date(at))
    .toLowerCase();

const dayBefore = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

function dayName(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === dayBefore(today)) return "Yesterday";
  return `${longDay(day)} ${day.slice(0, 4)}`;
}

/** The words, as a link to the record when it has a page. */
function What({ entry }: { entry: Activity }) {
  return (
    <>
      <span className="font-semibold">{entry.who}</span>{" "}
      {entry.href ? (
        <Link
          href={entry.href}
          className="underline decoration-border-strong underline-offset-4 hover:decoration-current"
        >
          {entry.what}
        </Link>
      ) : (
        entry.what
      )}
    </>
  );
}

/** Who changed what, day by day, with the old and new values where one record changed. */
export function ActivityList({ entries, timezone }: { entries: Activity[]; timezone: string }) {
  const today = todayIso(timezone);
  const days = new Map<string, Activity[]>();
  for (const e of entries) {
    const day = todayIso(timezone, new Date(e.at));
    days.set(day, [...(days.get(day) ?? []), e]);
  }
  return (
    <div className="flex flex-col gap-6">
      {[...days].map(([day, list]) => (
        <section key={day} aria-labelledby={`day-${day}`}>
          <h2 id={`day-${day}`} className="mb-2 text-lg font-bold">
            {dayName(day, today)}
          </h2>
          <ul className="flex flex-col divide-y divide-border-subtle rounded-2xl border border-border bg-background px-4 md:px-5">
            {list.map((e) => (
              <li key={`${e.at} ${e.who}`} className="flex gap-3 py-3.5">
                <Initials name={e.who} />
                <div className="min-w-0 flex-1 text-[15px] leading-relaxed wrap-anywhere">
                  <p>
                    <What entry={e} />
                  </p>
                  {e.reason ? <p className="text-muted">Reason: {e.reason}</p> : null}
                  {e.details.length > 0 ? (
                    <details>
                      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold text-primary underline-offset-4 hover:underline">
                        See what changed
                      </summary>
                      <dl className="mb-1 flex flex-col gap-2">
                        {e.details.map((d) => (
                          <div key={d.label}>
                            <dt className="text-sm text-muted">{d.label}</dt>
                            <dd>
                              <del className="text-muted">
                                <span className="sr-only">Before: </span>
                                {d.from}
                              </del>{" "}
                              <span className="font-semibold">
                                <span className="sr-only">Now: </span>
                                {d.to}
                              </span>
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  ) : null}
                </div>
                <time
                  dateTime={e.at}
                  className="shrink-0 pt-0.5 text-sm whitespace-nowrap text-muted tabular-nums"
                >
                  {time(e.at, timezone)}
                </time>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The last few entries, for the dashboard. */
export function RecentActivity({ entries, timezone }: { entries: Activity[]; timezone: string }) {
  const today = todayIso(timezone);
  if (entries.length === 0) return <p className="text-muted">Nothing yet.</p>;
  return (
    <ul className="-my-2 flex flex-col divide-y divide-border-subtle">
      {entries.map((e) => (
        <li key={`${e.at} ${e.who}`} className="py-2.5 text-[15px] leading-snug wrap-anywhere">
          <p>
            <What entry={e} />
          </p>
          <p className="mt-0.5 text-sm text-muted">
            {dayName(todayIso(timezone, new Date(e.at)), today)}, {time(e.at, timezone)}
          </p>
        </li>
      ))}
    </ul>
  );
}
