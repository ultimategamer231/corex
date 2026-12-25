import { Panel } from "@corex/ui/components/dashboard";
import Link from "next/link";
import { Lines } from "@/components/bits";
import { EventBadge } from "@/components/event-look";
import type { EventRow } from "@/lib/event-data";
import { whenWords } from "@/lib/events";

/** Today and tomorrow in the halls; nothing at all when they are empty. */
export function HallsSoon({
  events,
  today,
  timezone,
}: {
  events: EventRow[];
  today: string;
  timezone: string;
}) {
  if (events.length === 0) return null;
  return (
    <Panel
      id="halls"
      title="Halls today and tomorrow"
      link={{ href: "/halls", label: "All events" }}
    >
      <Lines>
        {events.map((e) => (
          <li
            key={e.id}
            className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3"
          >
            <div className="min-w-0">
              <Link
                href={`/halls/${e.id}`}
                className="inline-flex min-h-11 items-center font-semibold text-primary underline-offset-4 hover:underline"
              >
                {e.name}
              </Link>
              <p className="text-[15px] text-ink-soft">
                {e.hall_name}, {whenWords(e.starts_at ?? "", e.ends_at ?? "", timezone, today)}
              </p>
              <p className="text-sm text-muted">
                {[
                  `${e.people} people`,
                  e.tables,
                  e.food_at ? `food at ${e.food_at.slice(0, 5)}` : "",
                  e.note,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </p>
            </div>
            <span className="pt-2.5">
              <EventBadge event={e} today={today} />
            </span>
          </li>
        ))}
      </Lines>
    </Panel>
  );
}
