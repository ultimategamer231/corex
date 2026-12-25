// The room board: what a room is right now, in one word.
import { cache } from "react";
import { rows } from "@corex/product/queries";
import { getSession } from "./session";
import type { HotelDb } from "./supabase";

type Functions = Awaited<ReturnType<typeof readBoard>>;
const readBoard = async (supabase: HotelDb) => rows(await supabase.rpc("room_board"));
type Row = Functions[number];
/** The generated types do not know which columns can be empty. */
export type BoardRoom = Pick<
  Row,
  | "id"
  | "number"
  | "type_id"
  | "type_name"
  | "floor"
  | "state"
  | "blocked_tonight"
  | "open_problems"
> & {
  [
    K in Exclude<
      keyof Row,
      | "id"
      | "number"
      | "type_id"
      | "type_name"
      | "floor"
      | "state"
      | "blocked_tonight"
      | "open_problems"
    >
  ]: Row[K] | null;
};

export type RoomLook = "in" | "leave" | "ready" | "dirty" | "cleaning" | "repair";
export const LOOK_LABEL: Record<RoomLook, string> = {
  in: "Taken",
  leave: "Leaves today",
  ready: "Ready",
  dirty: "To clean",
  cleaning: "Being cleaned",
  repair: "Under repair",
};

export function roomLook(r: BoardRoom, today: string): RoomLook {
  if (r.stay_id) return r.stay_day_use || (r.stay_until ?? "") <= today ? "leave" : "in";
  if (r.repair_id) return "repair";
  return r.state === "clean" ? "ready" : (r.state as "dirty" | "cleaning");
}

/** Nobody has the room tonight, though it may still have to be cleaned. */
export const freeTonight = (r: BoardRoom, today: string) =>
  !r.next_id &&
  !r.repair_id &&
  !r.blocked_tonight &&
  (!r.stay_id || (!r.stay_day_use && (r.stay_until ?? "") <= today));

export type Arrival = {
  booking: string;
  number: string;
  guest: string;
  at: string | null;
  from: string;
  until: string;
  dayUse: boolean;
  waiting: boolean;
  rooms: BoardRoom[];
};

/** Who should still come today, one line for each booking, the earliest first. */
export function arrivals(board: readonly BoardRoom[]): Arrival[] {
  const found = new Map<string, Arrival>();
  for (const r of board) {
    if (!r.next_booking) continue;
    const one = found.get(r.next_booking);
    if (one) one.rooms.push(r);
    else
      found.set(r.next_booking, {
        booking: r.next_booking,
        number: r.next_number ?? "",
        guest: r.next_guest ?? "",
        at: r.next_at?.slice(0, 5) ?? null,
        from: r.next_from ?? "",
        until: r.next_until ?? "",
        dayUse: r.next_day_use ?? false,
        waiting: r.next_waiting ?? false,
        rooms: [r],
      });
  }
  return [...found.values()].sort(
    (a, b) => (a.at ?? "99").localeCompare(b.at ?? "99") || a.guest.localeCompare(b.guest),
  );
}

export const leaving = (board: readonly BoardRoom[], today: string) =>
  board
    .filter((r) => roomLook(r, today) === "leave")
    .sort((a, b) => (a.leave_by ?? "").localeCompare(b.leave_by ?? ""));

/** What has to happen before a guest can go into the room. Null: nothing. */
export function notReady(r: BoardRoom): string | null {
  if (r.stay_id) return "Last guest still there";
  if (r.state === "cleaning") return "Being cleaned";
  return r.state === "clean" ? null : "To clean";
}

export const getBoard = cache(async (): Promise<BoardRoom[]> => {
  const { supabase } = await getSession();
  return readBoard(supabase);
});

/** "14:20" on the hotel's clock. */
export function clockTime(at: string | Date | null, timezone: string): string {
  if (!at) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at));
}

/** "40 minutes late", "2 hours late"; null while there is time. */
export function lateness(leaveBy: string | null, now: Date): string | null {
  if (!leaveBy) return null;
  const minutes = Math.floor((now.getTime() - new Date(leaveBy).getTime()) / 60_000);
  if (minutes < 1) return null;
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} late`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"} late`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} late`;
}
