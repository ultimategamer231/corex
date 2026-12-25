// Words of bookings, the same on every page.
import type { BadgeProps } from "@corex/ui/components/badge";

export const SOURCES = {
  desk: "At the front desk",
  phone: "By phone",
  whatsapp: "By WhatsApp",
  walk_in: "Walked in",
  online: "On the booking page",
} as const;
export type Source = keyof typeof SOURCES;
/** What the front desk chooses; the others are written down by the system. */
export const DESK_SOURCES = ["phone", "whatsapp", "desk"] as const;

export type BookingState = "booked" | "waiting" | "in" | "out" | "cancelled" | "no_show";

export function bookingState(status: string | null, holdUntil: string | null): BookingState {
  if (status === "booked" && holdUntil) return "waiting";
  return (status ?? "booked") as BookingState;
}

export const STATE_LABEL: Record<BookingState, string> = {
  booked: "Booked",
  waiting: "Waits for the deposit",
  in: "Here now",
  out: "Has left",
  cancelled: "Cancelled",
  no_show: "Did not come",
};

export const STATE_BADGE: Record<BookingState, BadgeProps["variant"]> = {
  booked: "brand",
  waiting: "warning",
  in: "info",
  out: "neutral",
  cancelled: "danger",
  no_show: "danger",
};

/** The lists on the Bookings page. */
export const SHOW = {
  coming: "Coming",
  waiting: "Waiting for the deposit",
  in: "Here now",
  past: "Past",
  cancelled: "Cancelled",
} as const;
export type Show = keyof typeof SHOW;
export const isShow = (v: string | undefined): v is Show => v !== undefined && v in SHOW;

export type Offer = {
  type_id: string;
  name: string;
  detail: string | null;
  sleeps: number;
  free: number;
  total_minor: number | null;
  rooms: { id: string; number: string; state: string }[];
};

/** What an ID number belongs to (HOT-13). */
export const ID_KINDS = {
  national_id: "National ID",
  passport: "Passport",
  driving_licence: "Driving licence",
  voter_card: "Voter card",
  other: "Other",
} as const;
