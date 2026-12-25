// Work that was done without internet, in one line of words: on the device, and for the Manager.
import type { Currency } from "@corex/core/money";
import { money } from "@corex/product/format";
import { shortDay } from "@/lib/days";
import { methodName } from "@/lib/money";
import type { DeviceFile, Work } from "./types";

const ROOM_WORDS = { clean: "is clean", dirty: "is to clean", cleaning: "is being cleaned" };

/** Where the names behind the ids come from. */
export type Look = {
  room: (id: string | null) => string;
  guest: (booking: string) => { name: string; room: string };
  extra: (id: string) => string | undefined;
  currency: Currency;
};

/** The names a device knows. */
export function lookOf({ copy }: DeviceFile, all: readonly Work[]): Look {
  const room = (id: string | null) =>
    (copy.rooms as { id: string; number: string }[]).find((r) => r.id === id)?.number ?? "";
  return {
    room,
    guest: (booking) => {
      const new_ = all.find((x) => x.kind === "walk_in" && x.data.booking === booking);
      if (new_?.kind === "walk_in") return { name: new_.data.name, room: room(new_.data.room) };
      const s = copy.kind === "desk" ? copy.stays.find((x) => x.booking === booking) : undefined;
      return { name: s?.guest ?? "Guest", room: room(s?.room ?? null) };
    },
    extra: (id) => (copy.kind === "desk" ? copy.extras.find((x) => x.id === id)?.name : undefined),
    currency: copy.kind === "desk" ? copy.currency : "USD",
  };
}

/** One line of work: what, and where. */
export function workWords(
  w: Work,
  { room, guest, extra, currency }: Look,
): { title: string; detail: string } {
  switch (w.kind) {
    case "check_in":
      return {
        title: `${guest(w.data.booking).name} checked in`,
        detail: `Room ${room(w.data.room)}`,
      };
    case "walk_in":
      return {
        title: `${w.data.name ?? "Guest"} checked in`,
        detail: `Walk-in, room ${room(w.data.room)}`,
      };
    case "payment":
      return {
        title: `${money(w.data.amount, w.data.currency)} ${methodName(w.data.method).toLowerCase()}, ${guest(w.data.booking).name}`,
        detail: `Receipt ${w.data.receipt}`,
      };
    case "extra": {
      const name = (w.data.extra && extra(w.data.extra)) ?? w.data.what ?? "Extra";
      const g = guest(w.data.booking);
      return {
        title: `${name} ${money(w.data.told, currency)}, ${g.name}`,
        detail: `Room ${g.room}`,
      };
    }
    case "late":
      return {
        title: `Late check-out on the bill, ${guest(w.data.booking).name}`,
        detail: `Room ${guest(w.data.booking).room}`,
      };
    case "check_out": {
      const g = guest(w.data.booking);
      return { title: `${g.name} checked out`, detail: `Room ${g.room}` };
    }
    case "clean":
      return {
        title: `Room ${room(w.data.room)} ${ROOM_WORDS[w.data.state]}`,
        detail: "Cleaning",
      };
    case "problem":
      return {
        title: `${w.data.room ? `Room ${room(w.data.room)}` : w.data.place}: ${w.data.what}`,
        detail: "Problem",
      };
    case "count":
      return { title: "The cash was counted", detail: shortDay(w.data.day) };
    case "booking":
      return {
        title: `Booking for ${w.data.name ?? "a guest"}`,
        detail: `Not confirmed yet, from ${shortDay(w.data.from)}`,
      };
  }
}
