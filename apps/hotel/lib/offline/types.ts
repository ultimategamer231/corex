// What a front desk computer or a housekeeper's phone keeps on the device, and what it sends
// afterwards (docs/hotel-plan.md, HOT-12, HOT-21). The database makes the copy: desk_copy().
import type { Currency } from "@corex/core/money";
import type { BoardRoom } from "@/lib/board";
import type { NoteCounts } from "@/lib/cash";
import type { FeatureId } from "@/lib/features";
import type { Job } from "@/lib/jobs";
import type { Method } from "@/lib/money";
import type { MenuItem, SigningRoom } from "@/lib/orders";

export type CopyStay = {
  /** For a guest who came to the door without internet: the id of the booking. */
  id: string;
  booking: string;
  number: string;
  guest: string;
  phone: string | null;
  room: string;
  from: string;
  until: string;
  day_use: boolean;
  status: "booked" | "in" | "out";
  waiting: boolean;
  leave_by: string | null;
  arrives_at: string | null;
  adults: number;
  children: number;
  night_price: number;
  nights: { night: string; price: number }[] | null;
  /** What a company pays for this guest; the guest pays the rest. */
  company?: {
    name: string;
    room: boolean;
    extras: string[];
    food: boolean;
    /** For one day; null without a limit. */
    food_a_day: number | null;
    /** What is left of it on the day of the copy. */
    food_left: number | null;
    guest_parts: string[];
  } | null;
  /** Made on this device; the server does not know its id yet. */
  local?: boolean;
};

export type CopyLine = {
  id: string;
  kind: string;
  what: string;
  amount: number;
  stay: string | null;
  night: string | null;
  back: boolean;
  /** On the invoice of the company, not on the bill of the guest. */
  company?: boolean;
};

export type CopyPayment = {
  id: string;
  receipt: string;
  method: string;
  currency: string;
  amount: number;
  counts: number;
  state: string;
  at: string;
};

export type CopyBill = {
  id: string;
  booking: string;
  currency: Currency;
  /** Rooms of the booking that still come or are still here. */
  open_rooms: number;
  lines: CopyLine[];
  payments: CopyPayment[];
};

export type CopyRules = {
  day_starts: string;
  check_in_from: string;
  check_out_until: string;
  late_until: string;
  late_percent: number;
  day_use_hours: number;
};

export type CopyNight = {
  room: string;
  night: string;
  kind: string;
  stay: string | null;
  status: string | null;
  name: string | null;
  waiting: boolean | null;
};

/** For whoever works in the restaurant, on any device. */
export type BarPart = {
  currency: Currency;
  rate: number | null;
  menu: MenuItem[];
  signing: SigningRoom[];
  orders: {
    id: string;
    number: string;
    place: string;
    opened_at: string;
    items: { id: string; item: string; name: string; price_minor: number; count: number }[];
  }[];
};

export type DeskCopy = {
  kind: "desk";
  day: string;
  at: string;
  stamp: string;
  version: number;
  timezone: string;
  org: string;
  currency: Currency;
  rules: CopyRules;
  computer: { number: number; name: string; last_receipt: number };
  rate: number | null;
  types: { id: string; name: string; sleeps: number; price: number }[];
  extras: { id: string; name: string; price: number }[];
  rooms: BoardRoom[];
  /** Tonight's rooms for guests without a booking. */
  kept: string[];
  cleaning: Job[];
  stays: CopyStay[];
  bills: CopyBill[];
  nights: CopyNight[];
  bar?: BarPart;
};

export type HouseCopy = {
  kind: "house";
  day: string;
  at: string;
  timezone: string;
  day_starts: string;
  cleaning: Job[];
  rooms: { id: string; number: string }[];
  bar?: BarPart;
};

export type BarCopy = {
  kind: "bar";
  day: string;
  at: string;
  timezone: string;
  day_starts: string;
  bar: BarPart;
};

export type Copy = DeskCopy | HouseCopy | BarCopy;

export type RoomState = "clean" | "dirty" | "cleaning";

/** The payloads desk_apply() reads. `stay` is null for a guest without a booking. */
export type WorkData = {
  check_in: { booking: string; stay: string; room: string };
  walk_in: {
    booking: string;
    guest: string;
    name: string;
    phone: string | null;
    messages: boolean;
    room: string;
    adults: number;
    children: number;
    told: number;
  };
  payment: {
    booking: string;
    stay: string | null;
    receipt: string;
    method: Method;
    currency: Currency;
    amount: number;
    reference: string | null;
    rate: number | null;
  };
  extra: {
    booking: string;
    stay: string | null;
    extra: string | null;
    count: number;
    what: string | null;
    amount: number | null;
    told: number;
  };
  late: { booking: string; stay: string | null };
  check_out: { booking: string; stay: string | null; late_reason: string | null };
  clean: { room: string; state: RoomState };
  problem: { room: string | null; place: string | null; what: string };
  found: { room: string | null; place: string | null; what: string };
  /** What came on the bill of a table now, and how it ended if it did. */
  order: {
    order: string;
    place: string;
    items: { id: string; item: string; count: number; told: number }[];
    pay: { id: string; currency: Currency; amount: number; rate: number | null } | null;
    stay: string | null;
  };
  count: { day: string; notes: NoteCounts };
  booking: {
    booking: string;
    guest: string;
    name: string;
    phone: string | null;
    messages: boolean;
    from: string;
    until: string;
    type: string;
    adults: number;
    children: number;
  };
};
export type WorkKind = keyof WorkData;
/** One thing that was done on this device, at the time of the hotel's own clock. */
export type Work = {
  [K in WorkKind]: { id: string; kind: K; at: string; data: WorkData[K] };
}[WorkKind];

export type Me = {
  id: string;
  name: string;
  roles: string[];
  org: string;
  features: FeatureId[];
};

/** Everything on the device, in one place. */
export type DeviceFile = {
  me: Me;
  copy: Copy;
  /** The server's clock minus the clock of the device, in milliseconds. */
  offset: number;
  /** Done here since the copy was made, sent or not. */
  work: Work[];
};
