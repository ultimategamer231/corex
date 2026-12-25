import { cn } from "@corex/ui/lib/utils";
import Link from "next/link";
import { ROOM_BAND, ROOM_ICON } from "@/components/room-look";
import { type BoardRoom, clockTime, lateness, LOOK_LABEL, type RoomLook } from "@/lib/board";
import { shortDay } from "@/lib/days";

/** The line under the guest: how long, or how late. */
export function untilWords(r: BoardRoom, look: RoomLook, timezone: string, now: Date): string {
  if (look === "in") return `Until ${shortDay(r.stay_until ?? "")}`;
  const late = lateness(r.leave_by, now);
  const at = clockTime(r.leave_by, timezone);
  return late
    ? `Should be out since ${at}`
    : `${r.stay_day_use ? "Day use" : "Leaves"}, until ${at}`;
}

/** One room on the board; pressing it opens the stay, or the room itself. */
export function RoomCard({
  room: r,
  look,
  timezone,
  now,
}: {
  room: BoardRoom;
  look: RoomLook;
  timezone: string;
  now: Date;
}) {
  const here = look === "in" || look === "leave";
  return (
    <Link
      href={here ? `/bookings/${r.stay_booking}` : `/rooms/${r.id}`}
      className={cn(
        "flex w-full min-w-0 flex-col overflow-hidden rounded-xl border border-border-strong/40 hover:border-primary",
        look === "repair" ? "bg-surface" : "bg-background",
      )}
    >
      <span
        className={cn(
          "flex min-h-8 items-center gap-1.5 px-3 text-[13px] font-bold [&_svg]:size-4",
          ROOM_BAND[look],
        )}
      >
        <span aria-hidden="true">{ROOM_ICON[look]}</span>
        {LOOK_LABEL[look]}
      </span>
      <span className="flex flex-1 flex-col px-3 pt-2 pb-3">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-display text-xl font-bold">{r.number}</span>
          <span className="truncate text-[13px] text-muted">{r.type_name}</span>
        </span>
        {here ? (
          <>
            <span className="mt-1 text-[15px] leading-snug font-semibold wrap-anywhere">
              {r.stay_guest}
            </span>
            <span className="text-[13px] text-ink-soft">{untilWords(r, look, timezone, now)}</span>
          </>
        ) : look === "repair" ? (
          <span className="mt-1 text-[13px] text-ink-soft">
            {r.repair_what}, until {shortDay(r.repair_until ?? "")}
          </span>
        ) : r.next_guest ? (
          <>
            <span className="mt-1 text-[13px] text-muted">Next guest</span>
            <span className="text-[14px] leading-snug text-ink-soft">
              {r.next_guest}
              {r.next_at ? `, ${r.next_at.slice(0, 5)}` : ""}
            </span>
          </>
        ) : (
          <span className="mt-1 text-[14px] text-ink-soft">
            {r.blocked_tonight ? "Blocked for tonight" : (r.kept_why ?? "Free tonight")}
          </span>
        )}
      </span>
    </Link>
  );
}
