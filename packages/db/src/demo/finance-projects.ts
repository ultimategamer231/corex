// The part of the Finance demo about branches, projects and hours: which part of the business an amount is
// for, a repair for a customer that is billed by the hour, a roof that costs more than planned, and one
// person who is paid for each hour.
import { randomUUID } from "node:crypto";
import { addDays, asUser, day, type SeedContext } from "./seed.ts";

export type Places = {
  main: string;
  duala: string;
  deliveries: string;
  repairs: string;
  /** Generators of the guesthouse, billed by the hour. */
  generators: string;
  roof: string;
  move: string;
};

/** Runs before any entry, so that every one can say where it belongs. */
export async function seedPlaces(
  ctx: SeedContext,
  use: {
    accountant: string;
    customers: { id: string; name: string }[];
    /** The first day of the month two months ago. */
    from: string;
  },
): Promise<Places> {
  const call = caller(ctx);
  const ids = () => randomUUID();
  const p: Places = {
    main: ids(),
    duala: ids(),
    deliveries: ids(),
    repairs: ids(),
    generators: ids(),
    roof: ids(),
    move: ids(),
  };
  const customer = (name: string) => {
    const found = use.customers.find((c) => c.name === name);
    if (!found) throw new Error(`The demo needs its customer "${name}".`);
    return found.id;
  };
  await asUser(ctx, use.accountant, async () => {
    for (const [id, kind, name, parent] of [
      [p.main, "branch", "Randall Street", null],
      [p.duala, "branch", "Duala", null],
      [p.deliveries, "department", "Deliveries", p.main],
      [p.repairs, "department", "Repairs", p.main],
    ] as const)
      await call("save_branch", [id, { kind, name, parent, active: true }]);
    await call("save_project", [
      p.generators,
      {
        name: "Generators of Harper Beach",
        code: "GEN-14",
        contact: customer("Harper Beach Guesthouse"),
        branch: p.repairs,
        starts_on: use.from,
        income: 360_000,
        cost: 150_000,
        hour_currency: "USD",
        hour_price: 1_200,
        note: "Two generators, looked after every week.",
      },
    ]);
    await call("save_project", [
      p.roof,
      {
        name: "Roof of the Surf Lodge",
        code: "ROOF-2",
        contact: customer("Robertsport Surf Lodge"),
        branch: p.repairs,
        starts_on: use.from,
        ends_on: addDays(day(), 20),
        income: 480_000,
        cost: 260_000,
      },
    ]);
    await call("save_project", [
      p.move,
      { name: "New shelves in Duala", branch: p.duala, starts_on: use.from, cost: 60_000 },
    ]);
  });
  return p;
}

/** The working days of a time, without Sundays. */
function workdays(from: string, to: string): string[] {
  const list: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1))
    if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) list.push(d);
  return list;
}

/** Runs before the payrolls: they pay the hours of the technician. */
export async function seedHours(
  ctx: SeedContext,
  use: {
    accountant: string;
    places: Places;
    /** Paid by the hour. */
    technician: string;
    /** Signs in to the demo as Staff. */
    staff: string;
    from: string;
  },
): Promise<void> {
  const call = caller(ctx);
  const { places } = use;
  const yesterday = addDays(day(), -1);
  await asUser(ctx, use.accountant, async () => {
    for (const [i, date] of workdays(use.from, yesterday).entries()) {
      const at = i % 6;
      // Four days a week, two of them at the guesthouse.
      if (at === 2 || at === 5) continue;
      const [project, note] =
        at < 2
          ? ([places.generators, at === 0 ? "Oil and filters" : "Checked both generators"] as const)
          : at === 3
            ? ([places.roof, "Zinc sheets on the east side"] as const)
            : ([null, "Repairs in the shop"] as const);
      await call("save_hours", [
        randomUUID(),
        {
          employee: use.technician,
          date,
          minutes: [450, 360, 0, 480, 300][at],
          project,
          billable: project === places.generators,
          note,
        },
      ]);
    }
  });
  // What the staff wrote down in the last days waits for the office.
  await asUser(ctx, use.staff, async () => {
    const last = workdays(addDays(day(), -6), yesterday).slice(-3);
    for (const [i, date] of last.entries())
      await call("save_hours", [
        randomUUID(),
        {
          date,
          minutes: [180, 240, 150][i],
          project: places.move,
          note: ["Took the old shelves down", "Painted the wall", "Counted the new shelves"][i],
        },
      ]);
  });
}

/** Runs after the invoices: what the projects cost and what their customers were billed. */
export async function seedProjects(
  ctx: SeedContext,
  use: {
    accountant: string;
    places: Places;
    vendors: { id: string; name: string }[];
    customers: { id: string; name: string }[];
    bank: string;
    cash: string;
    tax: string;
    sales: string;
    cat: (name: string) => string;
  },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const call = caller(ctx);
  const { places, cat } = use;
  const today = day();
  const ago = (days: number) => addDays(today, -days);
  const party = (name: string) => {
    const found = [...use.vendors, ...use.customers].find((v) => v.name === name);
    if (!found) throw new Error(`The demo needs "${name}".`);
    return found.id;
  };
  await asUser(ctx, use.accountant, async () => {
    for (const b of [
      {
        contact: "Ganta Building Supplies",
        number: "GB-2231",
        back: 26,
        lines: [
          ["Zinc roofing sheets for the lodge", 160_000, places.roof, places.repairs],
          ["Nails and wood", 48_000, places.roof, places.repairs],
        ],
      },
      {
        contact: "Zwedru Timber Works",
        number: "ZT-0931",
        back: 12,
        lines: [
          ["Beams for the lodge", 92_000, places.roof, places.repairs],
          ["Boards for the shelves", 38_000, places.move, places.duala],
        ],
      },
      {
        contact: "Gardnersville Auto Parts",
        number: "GA-118",
        back: 18,
        lines: [["Filters and oil for generators", 42_000, places.generators, places.repairs]],
      },
    ] as const) {
      const bill = randomUUID();
      await call("save_bill", [
        bill,
        {
          contact: party(b.contact),
          currency: "USD",
          number: b.number,
          date: ago(b.back),
          due: ago(b.back - 40),
          lines: b.lines.map(([description, price, project, branch]) => ({
            description,
            quantity: 1,
            price,
            account: cat("Cost of goods sold"),
            project,
            branch,
          })),
          files: [],
        },
      ]);
      await call("book_bill", [bill, false]);
    }
    await call("spend", [
      randomUUID(),
      {
        what: "money",
        kind: "out",
        date: ago(9),
        account: use.cash,
        amount: 6_500,
        parts: [
          {
            account: cat("Transport and travel"),
            amount: 6_500,
            project: places.roof,
            branch: places.repairs,
          },
        ],
        memo: "Truck to Robertsport",
      },
    ]);

    // Half of the roof was billed when the work began, and paid.
    const roof = randomUUID();
    await tx.unsafe(
      `select ${s}.save_sales_invoice($1, $2, 'USD', $3, null, $4::text::jsonb, '{"reference": "ROOF-2"}')`,
      [
        roof,
        party("Robertsport Surf Lodge"),
        ago(-6),
        JSON.stringify([
          {
            description: "New roof, first half",
            quantity: 1,
            price: 240_000,
            tax: use.tax,
            account: use.sales,
            project: places.roof,
            branch: places.repairs,
          },
        ]),
      ],
    );
    await tx.unsafe(`select ${s}.issue_sales_invoice($1, $2)`, [roof, ago(24)]);
    await tx.unsafe(
      `select * from ${s}.record_sales_payment($1, $2, 264000, 'bank', $3, $4, null)`,
      [randomUUID(), roof, use.bank, ago(15)],
    );

    // The hours at the guesthouse are billed, but for those of the last ten days.
    const [open] = await tx.unsafe<{ ids: string[] | null; last: string | null }[]>(
      `select array_agg(id::text) as ids, max(worked_on)::text as last from ${s}.hours
       where project_id = $1 and billable and state = 'approved' and worked_on < $2`,
      [places.generators, ago(10)],
    );
    if (open?.ids && open.last) {
      const invoice = randomUUID();
      await call("bill_hours", [
        invoice,
        {
          project: places.generators,
          hours: open.ids,
          per: "one",
          text: "Work on two generators",
          tax: use.tax,
          account: use.sales,
        },
      ]);
      await tx.unsafe(`select ${s}.issue_sales_invoice($1, $2)`, [invoice, ago(8)]);
    }
  });
}

/** Calls a function of the books; objects go as JSON. */
export function caller({ tx, schema: s }: SeedContext) {
  const isJson = (a: unknown) => typeof a === "object" && a !== null;
  return (fn: string, args: unknown[]) => {
    const places = args.map((a, i) => `$${i + 1}${isJson(a) ? "::text::jsonb" : ""}`).join(", ");
    return tx.unsafe(
      `select ${s}.${fn}(${places})`,
      args.map((a) => (isJson(a) ? JSON.stringify(a) : a)) as never[],
    );
  };
}
