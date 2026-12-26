// Sample data of the Hotel demo, Corex Guesthouse: 24 rooms on three floors, the top floor under
// repair, eleven weeks of guests, bills and closed days, a full weekend with a wedding, a company
// and a bill nobody paid. Nothing is written into the tables directly: the staff of the demo
// "live" these weeks with the same functions as the pages, so every rule of the hotel holds and
// every report adds up. The clock of the hotel (`clock()`) is moved from step to step.
import { randomBytes, randomUUID } from "node:crypto";
import { DEMOS } from "@corex/core/demo";
import { person, phone } from "./people.ts";
import { addDays, day, insert, type SeedContext, userId } from "./seed.ts";

/** The first day of the story, counted from today. */
const START = -77;
const RATE = 190;
/** What the last two days are: they are played with the activity log on. */
const RECENT = -1;

type Kind = "Standard" | "Deluxe" | "Family" | "Suite";
const PRICES: [Kind, string, number, number, number, number | null][] = [
  ["Standard", "Double bed, fan, own bathroom", 2, 4500, 5000, 2000],
  ["Deluxe", "Double bed, air conditioner, television", 2, 6500, 7200, 3000],
  ["Family", "Two rooms, air conditioner, small kitchen", 5, 8500, 9500, null],
  ["Suite", "Living room, air conditioner, view of the garden", 4, 12000, 13500, null],
];
const kindOf = (n: number): Kind =>
  n <= 106 || (n >= 201 && n <= 204)
    ? "Standard"
    : n <= 110 || (n >= 205 && n <= 208)
      ? "Deluxe"
      : n === 209 || n === 210 || n >= 303
        ? "Family"
        : "Suite";
const NUMBERS = [101, 201].flatMap((first) => Array.from({ length: 10 }, (_, i) => first + i));
const TOP_FLOOR = [301, 302, 303, 304];

const MENU: [string, string, number][] = [
  ["Mains", "Grilled snapper and plantain", 1700],
  ["Mains", "Cassava leaf with rice", 1300],
  ["Mains", "Palm butter with rice", 1500],
  ["Mains", "Pepper chicken", 1200],
  ["Mains", "Jollof rice with beef", 1200],
  ["Mains", "Club sandwich", 1000],
  ["Starters", "Goat pepper soup", 900],
  ["Starters", "Fried plantain", 400],
  ["Breakfast", "Eggs, bread and tea", 700],
  ["Breakfast", "Oatmeal with banana", 500],
  ["Desserts", "Fruit salad", 500],
  ["Soft drinks", "Homemade ginger beer", 300],
  ["Soft drinks", "Fresh pineapple juice", 350],
  ["Soft drinks", "Water, large", 150],
  ["Beer and wine", "Club beer", 400],
  ["Beer and wine", "Glass of red wine", 600],
];

/** Day of the week, how often, kind, what, detail, lowest and highest amount in dollars, how. */
const SPENDING: [number, string, string, string | null, number, number, string][] = [
  [1, "fuel", "Diesel for the generator", "40 gallons", 165, 185, "cash"],
  [2, "food", "Market for the kitchen", "Fish, plantain, greens", 90, 160, "cash"],
  [3, "cleaning", "Soap and cleaning products", null, 18, 42, "cash"],
  [4, "water", "Water truck", "2,500 gallons", 35, 45, "cash"],
  [5, "food", "Drinks for the bar", "Beer, soft drinks, water", 110, 175, "mobile_money"],
];

const PROBLEMS: [string, string][] = [
  ["The air conditioner is loud", "Cleaned the filter"],
  ["The shower drips", "New rubber ring"],
  ["The door lock sticks", "Oiled it, works again"],
  ["One lamp is broken", "New bulb"],
  ["The television has no picture", "New cable"],
  ["The window does not close", "New hinge"],
];
const FOUND = [
  "A black phone charger",
  "A child's shoe, size 9",
  "Reading glasses",
  "A blue umbrella",
  "A silver bracelet",
  "A book, Things Fall Apart",
];
const PAST_EVENTS: [string, "hall" | "garden", number, number][] = [
  ["Teachers workshop", "hall", 40, 3],
  ["Nyemah wedding", "hall", 95, 6],
  ["Savings club meeting", "garden", 25, 2],
  ["Church women's day", "hall", 80, 6],
  ["Health training", "hall", 35, 4],
  ["Birthday of Ma Korto", "garden", 50, 6],
];

type Stay = {
  id: string;
  rooms: number[];
  guest: string;
  from: number;
  nights: number;
  source: "phone" | "whatsapp" | "desk" | "walk_in";
  /** Days before the arrival that it was booked. */
  lead: number;
  company?: string;
  adults: number;
  note?: string;
  /** Left without paying: the Manager wrote down why. */
  open?: { why: string; payBy: number };
  cancelled?: string;
  hold?: number;
  event?: string;
};

type Step = { at: string; who: string | null; run: string };

const NULL = "null";
/** A value as SQL text. Everything here is made up in this file, never typed by anybody. */
function q(value: string | number | boolean | null | object): string {
  if (value === null) return NULL;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `'${text.replaceAll("'", "''")}'${typeof value === "string" ? "" : "::jsonb"}`;
}

/** The whole story, in the order it happened. */
export function story(ctx: Omit<SeedContext, "tx">) {
  const { random, schema: s } = ctx;
  const today = day();
  const steps: Step[] = [];
  const staff = {
    owner: userId(ctx, "owner"),
    manager: userId(ctx, "manager"),
    desk: userId(ctx, "desk"),
    night: userId(ctx, "desk2"),
    house: [userId(ctx, "housekeeper"), userId(ctx, "housekeeper2")] as const,
    bar: userId(ctx, "restaurant"),
  };
  const onDay = (offset: number) => addDays(today, offset);
  const weekday = (offset: number) => new Date(`${onDay(offset)}T00:00:00Z`).getUTCDay();
  const clock = (minutes: number) =>
    `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  /** Between two times of a day, as minutes. */
  const between = (from: number, until: number) => random.int(from * 60, until * 60);
  const step = (offset: number, minutes: number, who: string | null, run: string) =>
    steps.push({ at: `${onDay(offset)} ${clock(minutes)}:00+00`, who, run });
  const call = (
    offset: number,
    minutes: number,
    who: string | null,
    fn: string,
    ...args: Parameters<typeof q>[0][]
  ) => {
    const name = fn.startsWith("pg_temp.") ? fn : `${s}.${fn}`;
    step(offset, minutes, who, `select ${name}(${args.map(q).join(", ")})`);
  };
  const deskAt = (minutes: number) => (minutes < 17 * 60 ? staff.desk : staff.night);

  // The house --------------------------------------------------------------------------------
  const types = new Map(PRICES.map(([kind]) => [kind, randomUUID()]));
  const typeId = (n: number) => types.get(kindOf(n)) ?? "";
  const rooms = new Map([...NUMBERS, ...TOP_FLOOR].map((n) => [n, randomUUID()]));
  const roomId = (n: number) => rooms.get(n) ?? "";
  const items = MENU.map(([part, name, price]) => ({ id: randomUUID(), part, name, price }));
  const extras = { laundry: randomUUID(), airport: randomUUID() };
  const halls = { hall: randomUUID(), garden: randomUUID() };
  const packages = { buffet: randomUUID(), sound: randomUUID(), projector: randomUUID() };

  const first = START;
  call(first, 485, staff.owner, "save_extra", extras.laundry, "Laundry", 500);
  call(first, 485, staff.owner, "save_extra", extras.airport, "Ride to the airport", 6000);
  for (const i of items)
    call(first, 490, staff.owner, "save_menu_item", i.id, i.part, i.name, i.price);
  call(first, 495, staff.owner, "save_hall", halls.hall, "Mesurado Hall", 120, null, 35000, 7500);
  call(first, 495, staff.owner, "save_hall", halls.garden, "Garden terrace", 60, 4000, 20000, 0);
  call(first, 496, staff.owner, "save_event_package", packages.buffet, "Buffet", true, 1200);
  call(first, 496, staff.owner, "save_event_package", packages.sound, "Sound system", false, 6000);
  call(first, 496, staff.owner, "save_event_package", packages.projector, "Projector", false, 2500);
  call(first, 500, staff.manager, "set_rate", RATE);
  call(first, 500, staff.manager, "move_cash", null, "USD", 10000, true, "Change for the start");
  call(first, 500, staff.manager, "move_cash", null, "LRD", 500000, true, "Change for the start");

  // People -----------------------------------------------------------------------------------
  const names = new Set([...DEMOS.hotel.accounts, ...DEMOS.hotel.staff].map((a) => a.name));
  const guests: string[] = [];
  const guestAt = new Map<string, { offset: number; name: string }>();
  /** A new guest, written down just before `offset`. */
  const guest = (offset: number, minutes: number, name?: string, note?: string): string => {
    let full = name ?? "";
    while (!full || (!name && names.has(full))) {
      const p = person(random);
      full = `${p.firstName} ${p.lastName}`;
    }
    names.add(full);
    const id = randomUUID();
    call(
      offset,
      minutes,
      deskAt(minutes),
      "save_guest",
      id,
      full,
      phone(random).replaceAll(" ", ""),
      null,
      note ?? null,
      true,
    );
    guests.push(id);
    guestAt.set(id, { offset, name: full });
    return id;
  };

  // The calendar: who sleeps where --------------------------------------------------------------
  const taken = new Map<number, Set<number>>([...rooms.keys()].map((n) => [n, new Set()]));
  const isFree = (room: number, from: number, nights: number) =>
    Array.from({ length: nights }, (_, i) => from + i).every((d) => !taken.get(room)?.has(d));
  const take = (room: number, from: number, nights: number) => {
    for (let d = from; d < from + nights; d++) taken.get(room)?.add(d);
  };
  const stays: Stay[] = [];
  const put = (stay: Omit<Stay, "id" | "source" | "lead" | "adults"> & Partial<Stay>): Stay => {
    const made: Stay = {
      id: randomUUID(),
      source: "phone",
      lead: 5,
      adults: Math.min(2, stay.rooms.length * 2),
      ...stay,
    };
    for (const room of made.rooms) {
      if (!isFree(room, made.from, made.nights))
        throw new Error(`Room ${room} is not free on day ${made.from}.`);
      if (!made.cancelled) take(room, made.from, made.nights);
    }
    stays.push(made);
    return made;
  };

  // The top floor is closed since four days and for two and a half weeks more.
  for (const room of TOP_FLOOR) take(room, -4, 22);

  // The weekend after next: full, with a wedding. Never tonight, so there is always a room for
  // somebody who walks in.
  const friday = [2, 3, 4, 5, 6, 7, 8].find((d) => weekday(d) === 5) ?? 2;
  const mercy = guest(-24, 10 * 60, "Mercy Kpadeh");
  const wedding = randomUUID();
  put({
    guest: mercy,
    rooms: [105, 106, 201, 202, 203, 206, 208, 210],
    from: friday,
    nights: 2,
    lead: friday + 23,
    adults: 16,
    event: wedding,
    note: "Guests of the wedding",
  });

  // A company whose people come every other week.
  const company = randomUUID();
  const engineers = ["Naomi Reeves", "Joseph Gaye", "Thomas Kerkulah"].map((n) =>
    guest(first, 540, n),
  );
  call(
    first,
    545,
    staff.manager,
    "save_company",
    company,
    "Rivercess Water Project",
    "Ruth Kollie",
    "+231770000310",
    "office@water.example",
    "Tubman Boulevard, Sinkor",
    null,
    14,
  );
  step(
    first,
    546,
    staff.manager,
    `select ${s}.save_company_pays('${company}', true, true, 2000, '{"Beer and wine"}', '{${extras.laundry}}')`,
  );
  call(
    first,
    547,
    staff.owner,
    "save_company_price",
    company,
    types.get("Deluxe") ?? "",
    6000,
    null,
  );
  for (const who of engineers)
    call(first, 548, staff.manager, "set_company_guest", company, who, true);
  for (let from = START + 3, i = 0; from < 1; from += 9, i++) {
    // The last of these stays is still going on.
    const nights = 3 + (i % 2);
    put({
      guest: engineers[i % engineers.length] ?? "",
      rooms: [207],
      from,
      nights,
      company,
      adults: 1,
      lead: 2,
    });
  }

  // Guests with a story of their own.
  const peter = guest(-3, 900, "Peter Gaye", "Likes a quiet room");
  put({ guest: peter, rooms: [201], from: -2, nights: 3, source: "whatsapp", lead: 1 });
  const ruth = guest(-6, 900, "Ruth Sumo");
  put({ guest: ruth, rooms: [205], from: -1, nights: 2, lead: 5 });
  const kromah = guest(-8, 900, "Kromah family");
  put({ guest: kromah, rooms: [209], from: -1, nights: 2, lead: 7, adults: 4 });
  const kebbeh = guest(-9, 900, "Kebbeh Varnie", "Asks for the ground floor");
  put({ guest: kebbeh, rooms: [101], from: 0, nights: 2, lead: 9 });
  const patience = guest(-4, 900, "Patience Nimely");
  put({ guest: patience, rooms: [109], from: 0, nights: 1, source: "whatsapp", lead: 4 });
  const george = guest(-2, 900, "George Nagbe");
  put({ guest: george, rooms: [202], from: 0, nights: 1, lead: 2 });
  const linda = guest(-1, 650, "Linda Cole");
  put({ guest: linda, rooms: [110], from: friday + 5, nights: 3, lead: friday + 6, hold: 72 });
  const alvin = guest(-13, 900, "Alvin Doe");
  put({
    guest: alvin,
    rooms: [108],
    from: -12,
    nights: 3,
    lead: 1,
    open: { why: "His transfer is on the way. The Manager knows him.", payBy: 5 },
  });
  const korto = guest(-30, 900, "Korto Zeon");
  put({
    guest: korto,
    rooms: [204],
    from: -28,
    nights: 2,
    lead: 2,
    open: { why: "Left at night, promised to send mobile money", payBy: -20 },
  });
  // These stay free tonight and tomorrow, for walk-in guests and the booking page.
  for (const room of [103, 108, 204])
    for (const d of [0, 1]) if (isFree(room, d, 1)) take(room, d, 1);

  // Everybody else, room by room, until every past night has its chance.
  const LENGTHS = [
    [1, 34],
    [2, 31],
    [3, 19],
    [4, 10],
    [6, 6],
  ] as const;
  for (const room of rooms.keys()) {
    for (let d = START + 1; d < 40; d++) {
      if (taken.get(room)?.has(d)) continue;
      const weekend = [5, 6].includes(weekday(d));
      const full = d === friday || d === friday + 1;
      const wish = full
        ? 1
        : d >= 0
          ? 0.42 * Math.exp(-d / 13)
          : (weekend ? 0.68 : 0.42) + (d > -21 ? 0.08 : 0);
      if (!random.chance(wish)) continue;
      let nights: number = random.weighted(LENGTHS);
      while (!isFree(room, d, nights)) nights -= 1;
      if (full) nights = Math.max(nights, d === friday && isFree(room, d, 2) ? 2 : 1);
      // On the first day nobody could have booked before.
      const walkIn = d === START + 1 || (d < 0 && random.chance(0.34));
      const lead = walkIn ? 0 : random.int(1, d > 0 ? 9 + d : 14);
      const back = guests.filter((g) => (guestAt.get(g)?.offset ?? 0) < d - lead - 10);
      const again = back.length > 20 && random.chance(0.18);
      const minutes = walkIn ? 15 * 60 + 50 : between(9, 16);
      const booked = Math.min(-1, Math.max(START + 1, d - lead));
      stays.push({
        id: randomUUID(),
        rooms: [room],
        guest: again ? random.pick(back) : guest(booked, minutes - 1),
        from: d,
        nights,
        source: walkIn
          ? "walk_in"
          : random.weighted([
              ["phone", 40],
              ["whatsapp", 40],
              ["desk", 20],
            ] as const),
        lead: d - booked,
        adults: random.int(1, kindOf(room) === "Family" ? 4 : 2),
      });
      take(room, d, nights);
      d += nights - 1;
    }
  }
  // A few who did not come after all; the room was free again. Never two on the same nights of
  // one room: the second could not be booked while the first one still held it.
  const waited = new Set<string>();
  for (let i = 0; i < 9; i++) {
    const d = random.int(START + 8, -4);
    const nights = (n: number) => [`${n}:${d}`, `${n}:${d + 1}`];
    const room = NUMBERS.find((n) => isFree(n, d, 2) && !nights(n).some((k) => waited.has(k)));
    if (!room) continue;
    for (const night of nights(room)) waited.add(night);
    put({
      guest: guest(d - 5, 700),
      rooms: [room],
      from: d,
      nights: 2,
      lead: 5,
      cancelled: random.pick(["The trip was moved", "Found a place with family", "Road closed"]),
    });
  }

  // What happens to each stay -------------------------------------------------------------------
  let receipts = 0;
  const reference = (kind: string) => `${kind}${440_000 + ++receipts * 7}`;
  const how = () =>
    random.weighted([
      [["cash", "USD"], 42],
      [["cash", "LRD"], 22],
      [["mobile_money", "USD"], 27],
      [["bank", "USD"], 9],
    ] as const);
  const settle = (offset: number, minutes: number, booking: string) => {
    const [method, currency] = how();
    step(
      offset,
      minutes,
      deskAt(minutes),
      `select pg_temp.settle('${booking}', '${method}', '${currency}', ${
        method === "cash" ? NULL : q(reference(method === "bank" ? "TR" : "MP"))
      })`,
    );
  };
  const rooms2 = (list: number[]) => list.map((n) => ({ type: typeId(n), room: roomId(n) }));
  const cleaned = (offset: number, minutes: number, room: number) => {
    const who = random.pick(staff.house);
    call(offset, minutes, who, "set_room_state", roomId(room), "cleaning");
    call(offset, minutes + random.int(20, 40), who, "set_room_state", roomId(room), "clean");
  };
  const inHouse = (d: number) =>
    stays.filter((x) => !x.cancelled && x.from <= d && x.from + x.nights > d && x.from < d + 1);

  for (const x of stays) {
    const arrives = x.source === "walk_in" ? between(16, 21) : between(14, 20);
    if (x.source === "walk_in") {
      call(
        x.from,
        arrives + 1,
        deskAt(arrives),
        "walk_in",
        x.id,
        x.guest,
        onDay(x.from + x.nights),
        false,
        rooms2(x.rooms),
        x.adults,
        0,
        x.note ?? null,
      );
    } else {
      const minutes = between(9, 16);
      call(
        Math.min(-1, Math.max(START + 1, x.from - x.lead)),
        // After the guest was written down, whenever that was.
        Math.max(minutes, 16 * 60 + 1),
        staff.desk,
        "add_booking",
        x.id,
        x.guest,
        onDay(x.from),
        onDay(x.from + x.nights),
        false,
        rooms2(x.rooms),
        x.adults,
        0,
        x.source,
        random.chance(0.6) ? clock(Math.round(arrives / 30) * 30) : null,
        x.note ?? null,
        x.hold ?? 0,
        x.company ?? null,
      );
      if (x.cancelled) {
        call(x.from - 3, 17 * 60, staff.night, "cancel_booking", x.id, null, x.cancelled);
        continue;
      }
      if (x.from >= 0) continue;
      call(x.from, arrives, deskAt(arrives), "check_in", x.id, null);
    }
    if (x.from >= 0) continue;
    // The Kromah family asks for money back yesterday, so they paid; Peter and Ruth owe something.
    const paid = random.chance(0.75);
    if (x.guest === kromah || (paid && !x.company && !x.open && ![peter, ruth].includes(x.guest)))
      settle(x.from, arrives + 4, x.id);
    const leaves = x.from + x.nights;
    if (random.chance(0.22)) {
      const night = random.int(x.from, Math.min(leaves - 1, -1));
      call(
        night,
        21 * 60 + 45,
        staff.night,
        "pg_temp.extra",
        x.id,
        random.chance(0.7) ? extras.laundry : extras.airport,
      );
    }
    if (leaves > 0) continue;
    // This morning two guests left early; the others are still in the house.
    const early = leaves === 0;
    if (early && ![...x.rooms].some((n) => n === 0)) continue;
    const out = between(8, 11);
    if (x.open) {
      call(leaves, out, staff.manager, "pg_temp.leave", x.id, x.open.why, onDay(x.open.payBy));
    } else {
      settle(leaves, out, x.id);
      call(leaves, out + 2, staff.desk, "pg_temp.leave", x.id, null, null);
    }
    for (const room of x.rooms) cleaned(leaves, out + random.int(15, 60), room);
  }

  // Early this morning: two guests with a flight.
  const flights = stays
    .filter((x) => !x.cancelled && !x.company && x.from < 0 && x.from + x.nights === 0)
    .slice(0, 2);
  flights.forEach((x, i) => {
    const out = 6 * 60 + 20 + i * 25;
    settle(0, out, x.id);
    call(0, out + 2, staff.desk, "pg_temp.leave", x.id, null, null);
    if (i === 0)
      call(0, 7 * 60, staff.house[0], "set_room_state", roomId(x.rooms[0] ?? 0), "cleaning");
  });

  // Every day --------------------------------------------------------------------------------------
  let fuel = 0;
  for (let d = START; d < 0; d++) {
    step(d, 19 * 60 + 5, staff.night, `select ${s}.catch_up()`);
    // The restaurant. Tables pay, guests of the house put it on their room.
    const orders = d > -30 ? random.int(4, 8) : random.int(2, 4);
    const here = inHouse(d).filter((x) => x.rooms.length === 1);
    for (let i = 0; i < orders; i++) {
      const id = randomUUID();
      const at = random.chance(0.4) ? between(12, 14) : between(19, 21);
      const chosen = random.shuffle(items).slice(0, random.int(1, 4));
      const place = random.chance(0.8) ? `Table ${random.int(1, 9)}` : "Bar";
      const lines = chosen.map((m) => ({ id: randomUUID(), item: m.id, count: random.int(1, 3) }));
      call(d, at, staff.bar, "save_order", id, place, lines);
      if (random.chance(0.06) && lines.length > 1)
        call(
          d,
          at + 6,
          staff.bar,
          "take_item_back",
          lines[0]?.id ?? "",
          random.pick(["Wrong table", "Changed the order", "Dropped in the kitchen"]),
        );
      const guestHere = at > 18 * 60 && random.chance(0.45) ? here.filter((x) => x.from < d) : [];
      if (guestHere.length > 0)
        call(d, at + 40, staff.bar, "pg_temp.to_room", id, random.pick(guestHere).id);
      else {
        const [method, currency] = how();
        call(
          d,
          at + 40,
          staff.bar,
          "pg_temp.pay_table",
          id,
          method === "bank" ? "cash" : method,
          method === "bank" ? "USD" : currency,
          method === "mobile_money" ? reference("MP") : null,
        );
      }
    }
    // What the hotel spends.
    for (const [on, kind, what, detail, low, high, method] of SPENDING) {
      // In its first days the hotel has only the change for the start.
      if (weekday(d) !== on || d < START + 4) continue;
      const id = randomUUID();
      const amount = random.int(low, high) * 100;
      call(
        d,
        9 * 60 + 10,
        staff.desk,
        "ask_expense",
        id,
        kind,
        what,
        detail,
        amount,
        "USD",
        method,
      );
      call(d, 9 * 60 + 40, staff.manager, "decide_expense", id, true, null);
      call(d, 10 * 60 + 30, staff.desk, "pay_expense", id);
      fuel += 1;
    }
    if (Number(onDay(d).slice(8)) === 28) {
      const id = randomUUID();
      call(
        d,
        11 * 60,
        staff.manager,
        "ask_expense",
        id,
        "wages",
        "Wages of the month",
        "9 people",
        162000,
        "USD",
        "bank",
      );
      call(d, 12 * 60, staff.owner, "decide_expense", id, true, null);
      call(d, 12 * 60 + 20, staff.manager, "pay_expense", id);
      const power = randomUUID();
      call(
        d,
        11 * 60,
        staff.desk,
        "ask_expense",
        power,
        "power",
        "Electricity, this month",
        "LEC",
        14500,
        "USD",
        "mobile_money",
      );
      call(d, 12 * 60, staff.owner, "decide_expense", power, true, null);
      call(d, 12 * 60 + 25, staff.desk, "pay_expense", power);
    }
    // The invoice of the month before, sent on the first and paid a week later.
    if (onDay(d).endsWith("-01") && d > START + 4)
      step(
        d,
        9 * 60,
        staff.manager,
        `select ${s}.send_invoice(id) from ${s}.bills where company_id = '${company}' and sent_at is null and month < '${onDay(d)}'`,
      );
    if (onDay(d).endsWith("-08") && d < -20)
      step(
        d,
        10 * 60,
        staff.manager,
        `select pg_temp.company_pays('${company}', ${q(reference("TR"))})`,
      );
    // The Manager looks at the phone and at the bank: is the money there?
    if (d !== RECENT)
      step(
        d,
        23 * 60 - 20,
        staff.manager,
        `select ${s}.check_payment(id, true) from ${s}.bill_payments where state = 'to_check'`,
      );
    // The evening: one counts, another closes. Now and then something is missing.
    const short = d % 19 === 0 || d === -9;
    call(
      d,
      23 * 60,
      staff.night,
      "pg_temp.count_box",
      onDay(d),
      short && d !== RECENT ? 25000 : d === RECENT ? 50000 : 0,
      d === RECENT ? "Gave wrong change at the bar, I think" : "Wrong change in the evening",
    );
    if (d !== RECENT) call(d, 23 * 60 + 20, staff.manager, "pg_temp.close_box", onDay(d));
  }
  if (fuel === 0) throw new Error("The hotel spent nothing.");

  // Problems and things found --------------------------------------------------------------------
  PROBLEMS.forEach(([what, fixed], i) => {
    const id = randomUUID();
    const d = START + 9 + i * 11;
    call(
      d,
      11 * 60,
      random.pick(staff.house),
      "report_problem",
      id,
      roomId(NUMBERS[i * 3] ?? 101),
      null,
      what,
    );
    call(
      d,
      11 * 60 + 30,
      staff.desk,
      "set_fixer",
      id,
      i % 2 ? "Moses the plumber" : "Sam the electrician",
    );
    call(d + 1, 15 * 60, staff.desk, "finish_repair", id, fixed);
  });
  TOP_FLOOR.forEach((room) => {
    const id = randomUUID();
    call(
      -4,
      11 * 60 + 5,
      staff.manager,
      "report_problem",
      id,
      roomId(room),
      null,
      "New roof over this floor",
    );
    call(-4, 11 * 60 + 6, staff.manager, "set_fixer", id, "Bomi Roofing");
    call(-4, 11 * 60 + 7, staff.manager, "close_room", id, onDay(18));
  });
  call(
    -1,
    10 * 60,
    staff.house[0],
    "report_problem",
    randomUUID(),
    roomId(103),
    null,
    "The tap in the bathroom drips",
  );
  call(
    -2,
    16 * 60,
    staff.desk,
    "report_problem",
    randomUUID(),
    null,
    "Garden",
    "Two lamps are broken",
  );
  FOUND.forEach((what, i) => {
    const id = randomUUID();
    const d = i < 3 ? -1 - i * 3 : START + i * 9;
    call(
      d,
      12 * 60 + 40,
      staff.house[i % 2] ?? staff.house[0],
      "found_thing",
      id,
      roomId(NUMBERS[i * 2 + 1] ?? 101),
      null,
      what,
      null,
    );
    if (i !== 0) call(d, 13 * 60, staff.desk, "set_kept_at", id, "Box behind the front desk");
    if (i >= 3)
      call(
        d + 3,
        10 * 60,
        staff.desk,
        "give_back",
        id,
        null,
        "The sister of the guest",
        "Showed a photo of it",
      );
  });

  // Halls -----------------------------------------------------------------------------------------
  const event = (
    booked: number,
    o: {
      id?: string;
      name: string;
      who: string;
      hall: string;
      times: [string, string, string, string];
      people: number;
      packages: { id: string; count?: number }[];
      by?: string;
      tables?: string;
      food?: string;
      hold?: number;
    },
  ) => {
    const id = o.id ?? randomUUID();
    call(
      booked,
      16 * 60 + 5,
      staff.desk,
      "save_event",
      id,
      o.name,
      o.who,
      null,
      o.hall,
      ...o.times,
      o.by ?? "day",
      o.people,
      o.packages,
      o.tables ?? null,
      o.food ?? null,
      null,
      null,
      o.hold ?? 0,
    );
    return id;
  };
  PAST_EVENTS.forEach(([name, place, people, wanted], i) => {
    let d = -66 + i * 11;
    while (weekday(d) !== wanted) d += 1;
    if (d > -3) d -= 7;
    // Twelve days before, but never before the hotel had a hall (on Saturdays that was a day early).
    const booked = Math.max(START + 1, d - 12);
    const who = guest(booked, 15 * 60);
    const id = event(booked, {
      name,
      who,
      hall: halls[place],
      times: [`${onDay(d)} 08:00`, `${onDay(d)} 10:00`, `${onDay(d)} 17:00`, `${onDay(d)} 18:00`],
      people,
      packages: place === "hall" ? [{ id: i % 2 ? packages.buffet : packages.projector }] : [],
    });
    call(d - 5, 15 * 60, staff.desk, "pg_temp.event_pays", id, 100, reference("MP"));
  });
  event(-24, {
    id: wedding,
    name: "Kpadeh wedding",
    who: mercy,
    hall: halls.hall,
    times: [
      `${onDay(friday)} 14:00`,
      `${onDay(friday + 1)} 12:00`,
      `${onDay(friday + 2)} 00:00`,
      `${onDay(friday + 2)} 02:00`,
    ],
    people: 110,
    packages: [{ id: packages.buffet }, { id: packages.sound }],
    tables: "11 round tables, 10 chairs each",
    food: "15:00",
  });
  call(-24, 16 * 60 + 30, staff.desk, "pg_temp.event_pays", wedding, 50, reference("TR"));
  call(-23, 16 * 60 + 30, staff.desk, "set_booking_event", stays[0]?.id ?? "", wedding);
  event(-1, {
    name: "Prayer breakfast",
    who: guest(-1, 9 * 60, "Joshua Paye"),
    hall: halls.garden,
    times: [`${onDay(4)} 08:00`, `${onDay(4)} 09:00`, `${onDay(4)} 11:30`, `${onDay(4)} 12:00`],
    people: 30,
    packages: [],
    by: "hour",
    hold: 72,
  });

  // Yesterday and this morning ---------------------------------------------------------------------
  const online = (
    offset: number,
    minutes: number,
    name: string,
    kind: Kind,
    from: number,
    nights: number,
    sent: string | null,
  ) => {
    const id = randomUUID();
    step(
      offset,
      minutes,
      null,
      `select ${s}.online_book('${id}', '${randomBytes(32).toString("hex")}', '${types.get(kind) ?? ""}', '${onDay(from)}', '${onDay(from + nights)}', 2, 0, ${q(name)}, ${q(phone(random).replaceAll(" ", ""))}, true, null, ${q(sent)}, 'USD')`,
    );
  };
  online(-1, 17 * 60 + 20, "Victor Yarkpah", "Standard", friday + 9, 2, "MP 7731 9042");
  online(-1, 21 * 60 + 10, "Lorpu Gibson", "Deluxe", friday + 12, 3, null);
  // Money and wishes that wait for somebody.
  step(
    -1,
    20 * 60 + 15,
    staff.night,
    `select pg_temp.part('${stays.find((x) => x.guest === peter)?.id ?? ""}', 5000, 'mobile_money', 'USD', 'MP 5520 118', false)`,
  );
  step(
    -1,
    20 * 60 + 40,
    staff.night,
    `select ${s}.ask_refund('${randomUUID()}', b.id, 1500, 'cash', 'USD', 'No water on the first evening')
     from ${s}.bills b where b.booking_id = '${stays.find((x) => x.guest === kromah)?.id ?? ""}'`,
  );
  step(
    -1,
    20 * 60 + 45,
    staff.night,
    `select ${s}.give_discount('${randomUUID()}', b.id, 1300, 'Comes every month') from ${s}.bills b
     where b.booking_id = '${stays.find((x) => x.guest === ruth)?.id ?? ""}'`,
  );
  const diesel = randomUUID();
  call(
    -1,
    17 * 60 + 40,
    staff.night,
    "ask_expense",
    diesel,
    "fuel",
    "Diesel for the wedding weekend",
    "60 gallons at US$4.40",
    26400,
    "USD",
    "cash",
  );
  const paint = randomUUID();
  call(
    -1,
    15 * 60,
    staff.desk,
    "ask_expense",
    paint,
    "repairs",
    "Paint for the stairs",
    null,
    4800,
    "USD",
    "cash",
  );
  // The Owner: with what the desk bought that morning it can be more than a Manager may allow.
  call(-1, 15 * 60 + 30, staff.owner, "decide_expense", paint, true, null);
  call(-1, 13 * 60, staff.desk, "save_id", peter, "passport", "SAMPLE 0001");
  call(-1, 14 * 60, staff.desk, "save_id", ruth, "national_id", "SAMPLE 0002");
  for (const [i, table] of ["Table 3", "Table 7"].entries()) {
    const id = randomUUID();
    const breakfast = items.filter((m) => m.part === "Breakfast");
    call(
      0,
      6 * 60 + 30 + i * 20,
      staff.bar,
      "save_order",
      id,
      table,
      breakfast.map((m) => ({ id: randomUUID(), item: m.id, count: 1 + i })),
    );
    if (i === 0) call(0, 7 * 60, staff.bar, "pg_temp.pay_table", id, "cash", "USD", null);
  }
  call(
    0,
    6 * 60 + 45,
    staff.bar,
    "set_sold_out",
    items.find((m) => m.name.startsWith("Jollof"))?.id ?? "",
    true,
  );
  // Most of the messages are out already; a handful waits.
  for (let d = -20; d < 0; d++) step(d, 18 * 60, staff.night, `select pg_temp.write_all(0)`);
  step(0, 7 * 60 + 15, staff.desk, `select pg_temp.write_all(5)`);

  return {
    today,
    staff,
    steps: steps.sort((a, b) => a.at.localeCompare(b.at)),
    types,
    typeId,
    rooms,
  };
}

/** What a member of the staff does in more than one press, as functions of this connection. */
async function helpers({ tx, schema: s }: SeedContext) {
  await tx.unsafe(`
    create function pg_temp.play(p_steps jsonb) returns void language plpgsql as $$
    declare
      v_step jsonb;
    begin
      for v_step in select value from jsonb_array_elements(p_steps) loop
        perform set_config('corex.clock', v_step ->> 'at', true);
        perform set_config('request.jwt.claims', case when v_step ->> 'who' is null then ''
          else jsonb_build_object('sub', v_step ->> 'who', 'role', 'authenticated')::text end, true);
        begin
          execute v_step ->> 'run';
        exception when others then
          raise exception 'Step at %: % (%)', v_step ->> 'at', sqlerrm, left(v_step ->> 'run', 400);
        end;
      end loop;
    end $$;

    -- Pays what is open on the bill of a booking.
    create function pg_temp.settle(p_booking uuid, p_method text, p_currency text, p_ref text)
    returns void language plpgsql as $$
    declare
      v_bill uuid := (select id from ${s}.bills where booking_id = p_booking);
      v_open bigint;
    begin
      perform ${s}.catch_up();
      v_open := (select balance - to_check from ${s}.bill_state(v_bill));
      if v_open > 0 then
        perform ${s}.take_payment(null, v_bill, p_method, p_currency,
          case p_currency when 'LRD' then v_open * ${RATE} else v_open end, p_ref, true);
      end if;
    end $$;
    create function pg_temp.part(p_booking uuid, p_amount bigint, p_method text, p_currency text, p_ref text, p_seen boolean)
    returns void language sql as $$
      select ${s}.take_payment(null, (select id from ${s}.bills where booking_id = p_booking), p_method, p_currency,
        p_amount, p_ref, p_seen) $$;
    create function pg_temp.extra(p_booking uuid, p_extra uuid) returns void language sql as $$
      select ${s}.add_extra(null, (select id from ${s}.bills where booking_id = p_booking), p_extra, 1, null, null) $$;
    create function pg_temp.leave(p_booking uuid, p_why text, p_pay_by date) returns void language sql as $$
      select ${s}.check_out(id, null, p_why, p_pay_by) from ${s}.booking_rooms
      where booking_id = p_booking and status = 'in' $$;

    create function pg_temp.pay_table(p_order uuid, p_method text, p_currency text, p_ref text)
    returns void language sql as $$
      select ${s}.pay_order(gen_random_uuid(), p_order, p_method, p_currency,
        ${s}.order_total(p_order) * case p_currency when 'LRD' then ${RATE} else 1 end, p_ref, true) $$;
    create function pg_temp.to_room(p_order uuid, p_booking uuid) returns void language sql as $$
      select ${s}.order_to_room(p_order, (select id from ${s}.booking_rooms where booking_id = p_booking limit 1)) $$;
    create function pg_temp.event_pays(p_event uuid, p_percent int, p_ref text) returns void language sql as $$
      select ${s}.take_payment(null, b.id, 'mobile_money', 'USD', x.balance * p_percent / 100, p_ref, true)
      from ${s}.bills b cross join lateral ${s}.bill_state(b.id) x where b.event_id = p_event $$;
    create function pg_temp.company_pays(p_company uuid, p_ref text) returns void language plpgsql as $$
    declare
      v_open bigint := (select sum(x.balance) from ${s}.bills b cross join lateral ${s}.bill_state(b.id) x
        where b.company_id = p_company and b.sent_at is not null);
    begin
      if v_open > 0 then
        perform ${s}.pay_company(gen_random_uuid(), p_company, 'bank', 'USD', v_open, p_ref, true);
      end if;
    end $$;

    -- An amount in notes, the largest first.
    create function pg_temp.notes(p_minor bigint, p_notes int[]) returns jsonb language plpgsql as $$
    declare
      v_left bigint := p_minor;
      v_out jsonb := '{}';
      v_note int;
    begin
      foreach v_note in array p_notes loop
        if v_left >= v_note * 100 then
          v_out := v_out || jsonb_build_object(v_note::text, v_left / (v_note * 100));
          v_left := v_left % (v_note * 100);
        end if;
      end loop;
      return case when v_left > 0 then v_out || jsonb_build_object('coins', v_left) else v_out end;
    end $$;
    create function pg_temp.count_box(p_day date, p_short bigint, p_why text) returns void language plpgsql as $$
    declare
      v_usd bigint;
      v_lrd bigint;
      v_id uuid;
      v_gap boolean;
    begin
      select coalesce(max(usd_left), 0), coalesce(max(lrd_left), 0) into v_usd, v_lrd
      from ${s}.closed_days where day = ${s}.last_closed();
      select v_usd + coalesce(sum(amount_minor) filter (where currency = 'USD'), 0),
        v_lrd + coalesce(sum(amount_minor) filter (where currency = 'LRD'), 0) into v_usd, v_lrd
      from ${s}.box_moves where count_id is null;
      v_gap := p_short > 0 and v_lrd > p_short;
      v_id := ${s}.count_cash(null, p_day, jsonb_build_object(
        'USD', pg_temp.notes(v_usd, '{100,50,20,10,5,2,1}'),
        'LRD', pg_temp.notes(v_lrd - case when v_gap then p_short else 0 end, '{1000,500,100,50,20,10,5}')));
      if v_gap then
        perform ${s}.explain_count(v_id, p_why);
      end if;
    end $$;
    -- The box keeps some change; the rest goes to the safe.
    create function pg_temp.close_box(p_day date) returns void language sql as $$
      select ${s}.close_day(id, greatest(usd_minor - 30000, 0), greatest(lrd_minor - 1000000, 0), null)
      from ${s}.cash_counts where day = p_day and state = 'waiting' $$;

    -- Sends what waits, except the last few.
    create function pg_temp.write_all(p_keep int) returns void language sql as $$
      select ${s}.log_message(kind, ref_id, 'whatsapp', case kind
          when 'thanks' then 'Hello ' || name || ', thank you for staying with us. We hope to see you again.'
          when 'arrival' then 'Hello ' || name || ', we expect you tomorrow, from 14:00. Thank you.'
          when 'confirmed' then 'Hello ' || name || ', your booking is confirmed. Thank you.'
          else 'Hello ' || name || ', this is Corex Guesthouse. Please write to us if something changed.' end, 'sent', false)
      from (select *, row_number() over (partition by kind order by at desc, ref_id) as n
        from ${s}.message_list()) m
      where p_keep = 0 or n > case kind when 'thanks' then 1 when 'confirmed' then 2 else 3 end $$;`);
}

async function play({ tx }: SeedContext, steps: Step[]) {
  for (let i = 0; i < steps.length; i += 400)
    await tx.unsafe(`select pg_temp.play($1::text::jsonb)`, [
      JSON.stringify(steps.slice(i, i + 400)),
    ]);
  await tx`select set_config('corex.clock', '', true), set_config('request.jwt.claims', '', true)`;
  // Rules that wait until the end of a transaction are checked here.
  await tx.unsafe("set constraints all immediate");
  await tx.unsafe("set constraints all deferred");
}

/** The steps of the last two days, for the second half (`seedHotelActivity`). */
const later = new WeakMap<object, Step[]>();

export async function seedHotel(ctx: SeedContext): Promise<void> {
  const { tx, schema: s } = ctx;
  await insert(ctx, "settings", [
    {
      org_name: DEMOS.hotel.orgName,
      address: "Congo Town, Tubman Boulevard, Monrovia",
      phone: "+231 770 000 600",
      email: "office@hotel.demo.corex.test",
      base_currency: "USD",
    },
  ]);
  await tx.unsafe(`insert into ${s}.rules (online_pay_to, online_note, online_hold_hours)
    values ('+231 770 000 600 (mobile money), Corex Guesthouse',
      'Breakfast from 07:00. We have parking and a generator.', 36)`);
  await insert(
    ctx,
    "features",
    (
      [
        ["online_booking", null],
        ["booking_deposit", "online_booking"],
        ["whatsapp", null],
        ["sms", null],
        ["offline_walk_ins", null],
        ["id_numbers", null],
        ["restaurant", null],
        ["repairs", null],
        ["lost_found", null],
        ["companies", null],
        ["halls", null],
      ] as const
    ).map(([id, needs]) => ({ id, needs, bought: id !== "sms", enabled: true })),
  );
  const made = story(ctx);
  const born = `${addDays(made.today, START)}T08:00:00Z`;
  await insert(
    ctx,
    "room_types",
    PRICES.map(([name, detail, sleeps, price_minor, weekend_minor, day_use_minor]) => ({
      id: made.types.get(name) ?? "",
      name,
      detail,
      sleeps,
      price_minor,
      weekend_minor,
      day_use_minor,
      created_at: born,
    })),
  );
  await insert(
    ctx,
    "rooms",
    [...made.rooms].map(([n, id]) => ({
      id,
      number: String(n),
      type_id: made.typeId(n),
      floor: Math.floor(n / 100) - 1,
      state_at: born,
      created_at: born,
    })),
  );
  const year = Number(made.today.slice(0, 4)) - (made.today.slice(5) < "02-01" ? 1 : 0);
  await insert(ctx, "seasons", [
    {
      name: "Christmas and New Year",
      from_date: `${year}-12-20`,
      until_date: `${year + 1}-01-03`,
      percent: 20,
    },
  ]);
  await helpers(ctx);
  const from = `${addDays(made.today, RECENT)} 00:00`;
  await play(
    ctx,
    made.steps.filter((x) => x.at < from),
  );
  later.set(
    ctx.users,
    made.steps.filter((x) => x.at >= from),
  );
}

/** Yesterday and this morning, with the activity log on, so that the Owner sees who did what. */
export async function seedHotelActivity(ctx: SeedContext): Promise<void> {
  const { tx, schema: s, users } = ctx;
  const steps = later.get(users);
  if (!steps) throw new Error("The first part of the story is missing.");
  const tables = await tx<{ name: string }[]>`
    select c.relname as name from pg_trigger t join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace where n.nspname = ${s} and t.tgname = 'audit_row'`;
  for (const { name } of tables)
    await tx.unsafe(`alter table ${s}."${name}" enable trigger audit_row`);
  // Every entry gets the time of its step instead of the time of the reset.
  await tx.unsafe(`alter table ${s}.audit_events alter column created_at set default ${s}.clock()`);
  await play(ctx, steps);
  await tx.unsafe(`alter table ${s}.audit_events alter column created_at set default now()`);
  const today = day();
  await insert(
    ctx,
    "audit_events",
    (
      [
        ["desk", -1, "07:52"],
        ["housekeeper", -1, "08:03"],
        ["restaurant", -1, "10:41"],
        ["manager", -1, "08:31"],
        ["desk2", -1, "16:47"],
        ["desk", 0, "06:04"],
        ["housekeeper", 0, "06:09"],
        ["restaurant", 0, "06:11"],
      ] as const
    ).map(([slug, offset, time]) => ({
      actor_id: userId(ctx, slug),
      action: "login",
      table_name: "memberships",
      created_at: `${addDays(today, offset)}T${time}:12Z`,
    })),
  );
}
