// Sample data of the Loyalty demo, Corex Restaurant and Bar: a menu, tables, and guests
// who came over the last five months with their stamps, rewards, ratings and messages.
// Visitors get a guest of their own from the demo layer (loyalty-demo/0001_visitors).
import { randomUUID } from "node:crypto";
import { DEMOS } from "@corex/core/demo";
import { person, phone } from "./people.ts";
import type { Random } from "./random.ts";
import { addDays, asUser, day, insert, type Row, type SeedContext, userId } from "./seed.ts";

const GUESTS = 240;
/** The first guests joined this many days ago. */
const DAYS = 150;
const CARD_SIZE = 10;
const REWARD_DAYS = 30;
const STEPS = new Map([
  [5, { percent: 50, max: 1500 }],
  [10, { percent: 90, max: 2500 }],
]);
const BIRTHDAY = "Free dessert";
const REFERRAL = "Free drink";

// [section, name, price in USD, description, tags, allergens, sold out]
type Dish = [string, string, number, string, string, string, boolean?];
const MENU: Dish[] = [
  [
    "Starters",
    "Spicy Fried Plantain",
    5,
    "Ripe plantain fried golden, in our own pepper sauce",
    "popular,spicy,vegan,gluten-free",
    "",
  ],
  [
    "Starters",
    "Crispy Chicken Wings",
    8,
    "Breaded chicken wings with a sweet pepper and honey glaze",
    "popular",
    "gluten,egg",
  ],
  [
    "Starters",
    "Goat Pepper Soup",
    7,
    "A light, hot broth with tender goat meat and local herbs",
    "spicy,gluten-free",
    "",
  ],
  [
    "Starters",
    "Loaded Fries",
    6,
    "Crispy fries with melted cheese, sweet peppers and green onion",
    "vegetarian,kids",
    "dairy",
  ],
  [
    "Starters",
    "Garden Salad",
    5,
    "Lettuce, tomato, cucumber and avocado with a lime dressing",
    "vegan,gluten-free",
    "",
  ],
  [
    "Mains",
    "Grilled Chicken with Jollof",
    14,
    "Charcoal-grilled chicken leg on smoky tomato jollof rice",
    "popular,gluten-free,kids",
    "",
  ],
  [
    "Mains",
    "Pepper Bean Stew",
    11,
    "Black-eyed beans cooked slowly with hot pepper and palm oil, with rice",
    "spicy,vegan,gluten-free",
    "",
  ],
  [
    "Mains",
    "Palm Butter with Rice",
    15,
    "Rich palm butter with beef and smoked fish, served with rice",
    "popular,gluten-free",
    "fish",
  ],
  [
    "Mains",
    "Cassava Leaf with Rice",
    13,
    "Pounded cassava leaves cooked with chicken, smoked fish and pepper",
    "spicy,gluten-free",
    "fish",
  ],
  [
    "Mains",
    "Grilled Snapper and Plantain",
    17,
    "Whole red snapper grilled with pepper sauce, with fried plantain",
    "spicy,gluten-free",
    "fish",
    true,
  ],
  [
    "Mains",
    "Corex Beef Burger",
    12,
    "Beef patty, cheddar, tomato, onion and house sauce on a sesame bun, with fries",
    "kids",
    "gluten,dairy,egg,sesame",
  ],
  [
    "Mains",
    "Margherita Pizza",
    13,
    "Tomato sauce, mozzarella and fresh basil on a thin crust",
    "vegetarian,kids",
    "gluten,dairy",
  ],
  [
    "Mains",
    "Pepper Chicken Pizza",
    15,
    "Spicy grilled chicken, peppers, onion and mozzarella",
    "spicy",
    "gluten,dairy",
  ],
  [
    "Mains",
    "Club Sandwich",
    10,
    "Grilled chicken, egg, lettuce and tomato on toasted bread, with fries",
    "",
    "gluten,egg",
  ],
  [
    "Desserts",
    "Kanya",
    4,
    "A Liberian sweet of roasted peanuts, rice flour and sugar",
    "vegan,gluten-free",
    "peanut",
  ],
  [
    "Desserts",
    "Chocolate Cake",
    6,
    "A soft chocolate sponge with chocolate icing",
    "popular,vegetarian,kids",
    "gluten,dairy,egg",
  ],
  [
    "Drinks",
    "Homemade Ginger Beer",
    3,
    "Fresh ginger, lime and sugar, made here, without alcohol",
    "popular,vegan,gluten-free",
    "",
  ],
  [
    "Drinks",
    "Fresh Pineapple Juice",
    3,
    "Pressed pineapple, served cold",
    "vegan,gluten-free,kids",
    "",
  ],
  ["Drinks", "Club Beer", 4, "Liberian lager, served ice cold", "alcoholic", "gluten"],
  ["Drinks", "Palm Wine Cocktail", 6, "Palm wine with pineapple and lime", "alcoholic,vegan", ""],
];

const COMMENTS: Record<number, string[]> = {
  5: [
    "Best pepper soup in town.",
    "The staff remembered my name. We will be back.",
    "Lovely evening, and the jollof was perfect.",
    "Quick service, even on a Friday.",
    "My children loved the pizza.",
  ],
  4: [
    "Very good food. The wait was a little long.",
    "Nice place. More parking would help.",
    "Good palm butter, friendly people.",
  ],
  3: ["Good food, but the music was too loud.", "The fries came cold. The rest was fine."],
  2: ["We waited 40 minutes for our drinks.", "My order was wrong twice."],
  1: ["Nobody came to our table for a long time."],
};

type Visit = { id: string; date: string; no: number; bill: number; at: string };
type Guest = { id: string; name: string; joined: string; consent: boolean; visits: Visit[] };

/** A time between noon and ten at night. */
const evening = (random: Random, date: string) =>
  `${date}T${String(random.int(12, 21))}:${String(random.int(0, 59)).padStart(2, "0")}:00Z`;

export async function seedLoyalty(ctx: SeedContext): Promise<void> {
  const { tx, schema: s, random } = ctx;
  const today = day();
  await insert(ctx, "settings", [
    {
      org_name: DEMOS.loyalty.orgName,
      address: "Tubman Boulevard, Sinkor, Monrovia",
      phone: "+231 770 000 200",
      base_currency: "USD",
      config: { business: "restaurant", google_review_url: "https://www.google.com/maps" },
    },
  ]);
  const owner = userId(ctx, "owner");
  await asUser(ctx, owner, () =>
    tx.unsafe(
      `select ${s}.save_program($1, 500, 1, $2, '${BIRTHDAY}', '${REFERRAL}', $3::text::jsonb)`,
      [
        CARD_SIZE,
        REWARD_DAYS,
        JSON.stringify(
          [...STEPS].map(([visit_no, { percent, max }]) => ({
            visit_no,
            kind: "percent",
            percent,
            max_minor: max,
          })),
        ),
      ],
    ),
  );
  const [program] = await tx.unsafe<{ id: string }[]>(`select id from ${s}.programs`);
  if (!program) throw new Error("The stamp card was not saved.");

  // Tables keep their codes, so a code printed for a presentation works the next day.
  const tables = [
    ...Array.from({ length: 10 }, (_, i) => ({
      id: randomUUID(),
      label: `Table ${i + 1}`,
      code: `table${String(i + 1).padStart(2, "0")}`,
    })),
    { id: randomUUID(), label: "Bar", code: "thebar" },
  ];
  await insert(
    ctx,
    "tables",
    tables.map((t, i) => ({ ...t, created_at: `${day(-DAYS - 1)}T09:${10 + i}:00Z` })),
  );
  await insert(
    ctx,
    "menu_items",
    MENU.map(([section, name, price, description, tags, allergens, soldOut], position) => ({
      section,
      name,
      description,
      price_minor: price * 100,
      tags: `{${tags}}`,
      allergens: `{${allergens}}`,
      available: !soldOut,
      position,
    })),
  );

  const taken = new Set<string>();
  const newCode = (name: string) => {
    const words = name.split(" ");
    const initials = `${words[0]?.[0] ?? "C"}${words.at(-1)?.[0] ?? "X"}`.toUpperCase();
    for (;;) {
      const end = Array.from({ length: 4 }, () =>
        random.pick([..."23456789ABCDEFGHJKMNPQRSTUVWXYZ"]),
      ).join("");
      const code = `${initials}-${end}`;
      if (taken.has(code)) continue;
      taken.add(code);
      return code;
    }
  };
  const staff = [
    [userId(ctx, "waiter"), 5],
    [userId(ctx, "waiter2"), 4],
    [userId(ctx, "waiter3"), 3],
  ] as const;
  const names = new Set<string>();
  const phones = new Set<string>();
  const newName = () => {
    for (;;) {
      const p = person(random);
      const name = `${p.firstName} ${p.lastName}`;
      if (names.has(name)) continue;
      names.add(name);
      return name;
    }
  };
  const newPhone = () => {
    for (;;) {
      const number = phone(random).replaceAll(" ", "");
      if (phones.has(number)) continue;
      phones.add(number);
      return number;
    }
  };

  const guests: Guest[] = [];
  const rows: Record<"guests" | "cards" | "rewards" | "visits" | "ratings" | "messages", Row[]> = {
    guests: [],
    cards: [],
    rewards: [],
    visits: [],
    ratings: [],
    messages: [],
  };
  const reward = (guest: Guest, r: Row): Row => ({
    id: randomUUID(),
    guest_id: guest.id,
    card_id: null,
    visit_no: null,
    birthday_year: null,
    friend_id: null,
    percent: null,
    item: null,
    max_minor: null,
    code: newCode(guest.name),
    status: "ready",
    used_at: null,
    used_by: null,
    ...r,
  });

  for (let i = 0; i < GUESTS; i++) {
    // More people join as time goes on; the last ones joined yesterday.
    const ago = i < 4 ? i + 1 : 1 + Math.floor(DAYS * random.next() ** 1.35);
    const joined = day(-ago);
    const name = newName();
    const guest: Guest = {
      id: randomUUID(),
      name,
      joined,
      consent: random.chance(0.78),
      visits: [],
    };
    guests.push(guest);
    const birthday = random.chance(0.6) ? random.int(1, 12) : null;
    // [days between visits, chance to stay away for good after a visit]
    const [min, max, leaves] = random.weighted([
      [[5, 11, 0.03], 24],
      [[9, 20, 0.07], 40],
      [[20, 45, 0.12], 20],
      [[8, 20, 0.75], 16],
    ] as [[number, number, number], number][]);

    let card = { id: "", number: 0 };
    let no = 0;
    /** The card reward waiting for the next visit. */
    let ready: Row | null = null;
    const birthdayYears = new Set<number>();
    for (let date = joined; date < today; date = addDays(date, random.int(min, max))) {
      const at = evening(random, date);
      const by = random.weighted(staff);
      if (no === 0) {
        card = { id: randomUUID(), number: card.number + 1 };
        rows.cards.push({
          id: card.id,
          guest_id: guest.id,
          program_id: program.id,
          number: card.number,
          created_at: at,
          completed_at: null,
        });
      }
      no += 1;
      const bill = random.normal(2100, 900, 500, 6500, 50);
      const used: Row | null =
        ready && date <= String(ready.valid_until) && random.chance(0.94) ? ready : null;
      const discount = used
        ? Math.min(Math.round((bill * Number(used.percent)) / 100), Number(used.max_minor))
        : 0;
      if (used) Object.assign(used, { status: "used", used_at: at, used_by: by });
      const id = randomUUID();
      guest.visits.push({ id, date, no, bill, at });
      rows.visits.push({
        id,
        guest_id: guest.id,
        card_id: card.id,
        visit_no: no,
        date,
        bill_minor: bill,
        discount_minor: discount,
        reward_id: used ? used.id : null,
        staff_id: by,
        created_at: at,
      } as Row);
      ready = null;
      const step = STEPS.get(no + 1);
      if (step) {
        ready = reward(guest, {
          source: "card",
          card_id: card.id,
          visit_no: no + 1,
          kind: "percent",
          percent: step.percent,
          max_minor: step.max,
          valid_from: date,
          valid_until: addDays(date, REWARD_DAYS),
          created_at: at,
        });
        rows.rewards.push(ready);
      }
      const month = Number(date.slice(5, 7));
      const year = Number(date.slice(0, 4));
      if (birthday === month && !birthdayYears.has(year) && guest.visits.length > 1) {
        birthdayYears.add(year);
        const first = `${date.slice(0, 7)}-01`;
        rows.rewards.push(
          reward(guest, {
            source: "birthday",
            birthday_year: year,
            kind: "item",
            item: BIRTHDAY,
            valid_from: first,
            valid_until: addDays(`${addDays(first, 32).slice(0, 7)}-01`, -1),
            status: "used",
            used_at: at,
            used_by: by,
            created_at: `${first}T08:00:00Z`,
          }),
        );
      }
      if (random.chance(0.16)) {
        const stars = random.weighted([
          [5, 56],
          [4, 28],
          [3, 10],
          [2, 4],
          [1, 2],
        ] as const);
        rows.ratings.push({
          guest_id: guest.id,
          date,
          stars,
          comment: stars < 4 || random.chance(0.45) ? random.pick(COMMENTS[stars] ?? []) : null,
          created_at: at,
        });
      }
      if (no === CARD_SIZE) {
        const finished = rows.cards.at(-1);
        if (finished) finished.completed_at = at;
        no = 0;
      }
      if (random.chance(leaves)) break;
    }
    rows.guests.push({
      id: guest.id,
      code: newCode(name),
      name,
      phone: newPhone(),
      birthday_month: birthday,
      consent: guest.consent,
      consent_at: guest.consent ? `${joined}T12:00:00Z` : null,
      referred_by: null,
      table_id: random.pick(tables).id,
      created_at: guest.visits[0]?.at ?? `${joined}T12:00:00Z`,
    });
  }

  // Friends: some guests were invited by someone who joined before them.
  const thanked = new Map<string, number>();
  for (const [i, friend] of guests.entries()) {
    const first = friend.visits[0];
    const row = rows.guests[i];
    if (!first || !row || !random.chance(0.14)) continue;
    const by = random.pick(guests);
    if (by.joined >= friend.joined || (thanked.get(by.id) ?? 0) >= 3) continue;
    thanked.set(by.id, (thanked.get(by.id) ?? 0) + 1);
    row.referred_by = by.id;
    const until = addDays(first.date, REWARD_DAYS);
    const next = by.visits.find((v) => v.date > first.date && v.date <= until);
    rows.rewards.push(
      reward(by, {
        source: "referral",
        friend_id: friend.id,
        kind: "item",
        item: REFERRAL,
        valid_from: first.date,
        valid_until: until,
        created_at: first.at,
        ...(next ? { status: "used", used_at: next.at, used_by: userId(ctx, "waiter") } : {}),
      }),
    );
  }

  // Messages the manager sent. The newest rewards still wait on the list.
  const manager = userId(ctx, "manager");
  const org = DEMOS.loyalty.orgName;
  const byId = new Map(guests.map((g) => [g.id, g]));
  const sent = (guest: Guest, date: string, m: Row): void => {
    rows.messages.push({
      guest_id: guest.id,
      channel: "whatsapp",
      status: "sent",
      sent_by: manager,
      created_at: `${date}T10:${String(random.int(10, 59))}:00Z`,
      reward_id: null,
      ...m,
    });
  };
  for (const r of rows.rewards) {
    const guest = byId.get(String(r.guest_id));
    const on = addDays(String(r.valid_from), 2);
    if (!guest?.consent || r.source !== "card" || on > day(-3)) continue;
    sent(guest, on, {
      kind: "reward",
      reward_id: String(r.id),
      body: `Hi ${guest.name.split(" ")[0]}, your next visit to ${org}: ${String(r.percent)}% off. Show code ${String(r.code)}, until ${String(r.valid_until)}.`,
    });
  }
  for (const guest of guests) {
    const last = guest.visits.at(-1)?.date;
    if (!guest.consent || !last || last > day(-28) || !random.chance(0.93)) continue;
    sent(guest, addDays(last, 25), {
      kind: "miss_you",
      body: `Hi ${guest.name.split(" ")[0]}, we miss you at ${org}. Your stamp card is waiting for you.`,
    });
  }

  await insert(
    ctx,
    "codes",
    [...taken].map((code) => ({ code })),
  );
  // Whoever invited comes first: a guest points at an earlier one.
  await insert(
    ctx,
    "guests",
    rows.guests.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))),
  );
  for (const table of ["cards", "rewards", "visits", "ratings", "messages"] as const)
    await insert(ctx, table, rows[table]);
}
