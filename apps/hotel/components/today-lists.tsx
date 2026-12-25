import { money } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import Link from "next/link";
import { type Arrival, type BoardRoom, clockTime, lateness, notReady } from "@/lib/board";
import { nightsBetween, nightWords } from "@/lib/days";

function Row({
  time,
  children,
  action,
}: {
  time: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-3 py-3">
      <p className="w-11 shrink-0 pt-2.5 text-[15px] font-bold tabular-nums">{time}</p>
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </li>
  );
}
const LIST = "-my-3 flex flex-col divide-y divide-border-strong/40";
const NAME = "inline-flex min-h-11 items-center py-1 font-semibold hover:underline";

export function CheckOutLink({ id, name }: { id: string; name: string }) {
  return (
    <Link
      href={`/check-out/${id}`}
      className={buttonVariants({ variant: "secondary", size: "sm" })}
    >
      Check out<span className="sr-only"> {name}</span>
    </Link>
  );
}

export function Leaving({
  rooms,
  timezone,
  now,
  until,
  due,
}: {
  rooms: BoardRoom[];
  timezone: string;
  now: Date;
  /** Check-out time of the house. */
  until: string;
  /** What is left to pay, by booking. */
  due: Map<string, { minor: number; currency: string }>;
}) {
  return (
    <Panel id="leaving" title="Leaving today" caption={`Check-out is until ${until}`}>
      {rooms.length === 0 ? (
        <p className="text-[15px] text-ink-soft">Nobody else leaves today.</p>
      ) : (
        <ul className={LIST}>
          {rooms.map((r) => (
            <Row
              key={r.id}
              time={clockTime(r.leave_by, timezone)}
              action={<CheckOutLink id={r.stay_id ?? ""} name={r.stay_guest ?? ""} />}
            >
              <Link href={`/bookings/${r.stay_booking}`} className={NAME}>
                {r.stay_guest}
              </Link>
              <p className="-mt-1.5 text-sm text-ink-soft">
                Room {r.number}
                {r.stay_day_use ? ", day use" : ""}
              </p>
              {due.get(r.stay_booking ?? "") ? (
                <p className="text-sm font-semibold">
                  {money(
                    due.get(r.stay_booking ?? "")?.minor,
                    due.get(r.stay_booking ?? "")?.currency ?? "",
                  )}{" "}
                  to pay
                </p>
              ) : null}
              {lateness(r.leave_by, now) ? (
                <p className="text-sm font-bold text-warning">{lateness(r.leave_by, now)}</p>
              ) : null}
            </Row>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function Arrivals({ list, today }: { list: Arrival[]; today: string }) {
  const rooms = list.reduce((n, a) => n + a.rooms.length, 0);
  return (
    <Panel
      id="arrivals"
      title="Still to arrive today"
      caption={
        list.length === 0
          ? undefined
          : `${list.length} ${list.length === 1 ? "booking" : "bookings"}, ${rooms} ${rooms === 1 ? "room" : "rooms"}`
      }
    >
      {list.length === 0 ? (
        <p className="text-[15px] text-ink-soft">Nobody else is expected today.</p>
      ) : (
        <ul className={LIST}>
          {list.map((a) => {
            const open = a.rooms.map(notReady).filter((x): x is string => x !== null);
            return (
              <Row
                key={a.booking}
                time={a.at ?? "-"}
                action={
                  <Link
                    href={`/check-in/${a.booking}`}
                    className={buttonVariants({
                      variant: open.length === 0 ? "primary" : "secondary",
                      size: "sm",
                    })}
                  >
                    Check in<span className="sr-only"> {a.guest}</span>
                  </Link>
                }
              >
                <Link href={`/bookings/${a.booking}`} className={NAME}>
                  {a.guest}
                </Link>
                <p className="-mt-1.5 text-sm text-ink-soft">
                  {a.rooms.length === 1 ? a.rooms[0]?.type_name : `${a.rooms.length} rooms`},{" "}
                  {a.dayUse ? "day use" : nightWords(nightsBetween(a.from, a.until))}
                </p>
                {a.from < today ? (
                  <p className="text-sm font-bold text-warning">Expected before today</p>
                ) : null}
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                  {a.rooms.length === 1 ? "Room" : "Rooms"}{" "}
                  {a.rooms.map((r) => r.number).join(", ")}
                  {open.length === 0 ? (
                    <Badge variant="brand">Ready</Badge>
                  ) : (
                    <Badge variant="warning">
                      {a.rooms.length === 1 ? open[0] : `${open.length} not ready`}
                    </Badge>
                  )}
                </p>
              </Row>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
