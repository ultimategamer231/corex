// The part of the Finance demo about suppliers and about what comes back by itself: one bill to
// pay tomorrow, one late, one paid in part, goods with their customs, goods sent back, what
// repeats every month, and reminders for customers who are late.
import { randomUUID } from "node:crypto";
import { addDays, asUser, day, insert, type Row, type SeedContext } from "./seed.ts";

type Contact = { id: string; name: string };
type Bought = [
  what: string,
  quantity: number,
  price: number,
  account?: string,
  more?: Record<string, string | number>,
];

export async function seedBuying(
  ctx: SeedContext,
  use: {
    accountant: string;
    vendors: Contact[];
    customers: Contact[];
    bank: string;
    cat: (name: string) => string;
  },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const today = day();
  const ago = (days: number) => addDays(today, -days);
  const isJson = (a: unknown) => typeof a === "object" && a !== null;
  const call = (fn: string, args: unknown[]) => {
    const places = args.map((a, i) => `$${i + 1}${isJson(a) ? "::text::jsonb" : ""}`);
    return tx.unsafe(
      `select ${s}.${fn}(${places.join(", ")})`,
      args.map((a) => (isJson(a) ? JSON.stringify(a) : a)) as never[],
    );
  };
  const from = (list: Contact[], name: string) => {
    const found = list.find((c) => c.name === name);
    if (!found) throw new Error(`The demo needs ${name}.`);
    return found.id;
  };
  const supplier = (name: string) => from(use.vendors, name);
  const goods = use.cat("Cost of goods sold");
  const [tax] = await tx.unsafe<{ id: string }[]>(
    `select id from ${s}.taxes order by name limit 1`,
  );
  if (!tax) throw new Error("The demo needs its tax.");
  const line = ([description, quantity, price, account = goods, more]: Bought): Row => ({
    description,
    quantity,
    price,
    account,
    ...more,
  });
  const buy = async (
    who: string,
    number: string | null,
    /** How long ago the bill was written, and in how many days it is due. */
    days: { back: number; due: number },
    lines: Bought[],
    more: { finish?: boolean; goods?: string; paid?: number; on?: number } = {},
  ) => {
    const id = randomUUID();
    await call("save_bill", [
      id,
      {
        contact: supplier(who),
        currency: "USD",
        number,
        date: ago(days.back),
        due: addDays(today, days.due),
        goods_bill: more.goods ?? null,
        lines: lines.map(line),
        files: [],
      },
    ]);
    if (more.finish === false) return id;
    await call("book_bill", [id, true]);
    if (more.paid)
      await call("pay_supplier", [
        randomUUID(),
        supplier(who),
        more.paid,
        "bank",
        use.bank,
        ago(more.on ?? 0),
        [{ bill: id, amount: more.paid }],
        null,
      ]);
    return id;
  };

  await asUser(ctx, use.accountant, async () => {
    // Paid in the months before.
    for (const [i, back] of [150, 120, 92, 61].entries()) {
      const price = [2_600, 2_650, 2_650, 2_700][i] ?? 0;
      await buy(
        "Kakata Rice Mill",
        `KR-${410 + i * 17}`,
        { back, due: 30 - back },
        [["Rice, 25 kg bag", 30, price]],
        { paid: 30 * price, on: back - 28 },
      );
    }
    // Due tomorrow, late, and paid in part.
    await buy("Ganta Building Supplies", "2207", { back: 29, due: 1 }, [
      ["Cement, 50 kg bag", 80, 940],
      ["Zinc roofing sheet", 60, 760],
    ]);
    await buy("Kakata Rice Mill", "KR-478", { back: 39, due: -9 }, [
      ["Rice, 25 kg bag", 24, 2_700],
    ]);
    await buy(
      "Voinjama Coffee Growers",
      "VC/0091",
      { back: 18, due: 12 },
      [["Coffee beans, 10 kg", 25, 3_800]],
      { paid: 50_000, on: 4 },
    );
    // Goods from abroad, and what it cost to get them here.
    const abroad = await buy("Gardnersville Auto Parts", "INV-5530", { back: 12, due: 18 }, [
      ["Spare parts, one box", 14, 11_500],
    ]);
    await buy(
      "Bomi Transport Union",
      "BT-118",
      { back: 5, due: 9 },
      [
        ["Truck from the port", 1, 18_000, use.cat("Transport and travel")],
        ["Customs duty", 1, 16_100],
        // The tax the port wrote on its paper, without a price of its own.
        ["Tax at the port", 1, 0, goods, { tax: tax.id, tax_amount: 17_710 }],
      ],
      { goods: abroad },
    );
    // Paid, and then a part went back: there is credit with this supplier.
    const wood = await buy(
      "Zwedru Timber Works",
      "ZT-64",
      { back: 48, due: -18 },
      [["Planks, 4 m", 40, 1_250]],
      { paid: 50_000, on: 20 },
    );
    const [planks] = await tx.unsafe<{ id: string }[]>(
      `select id from ${s}.bill_lines where bill_id = $1`,
      [wood],
    );
    await call("credit_bill", [
      randomUUID(),
      wood,
      ago(11),
      "ZT-C3",
      "Six planks were broken",
      [{ line: planks?.id, amount: 7_500 }],
    ]);
    await buy(
      "Mamba Point Office Supplies",
      null,
      { back: 1, due: 29 },
      [["Printer paper, one box", 6, 2_400, use.cat("Office supplies")]],
      { finish: false },
    );
    await seedRepeating();
  });

  // What comes back: an invoice and a bill that were each made once already, and a paused one.
  async function seedRepeating() {
    const [service] = await tx.unsafe<{ id: string; price: number }[]>(
      `select id, price_minor::float8 as price from ${s}.items where name = 'Generator servicing'`,
    );
    const repeat = async (p: Record<string, unknown>) => {
      const id = randomUUID();
      await call("save_repeating", [
        id,
        { every: "month", count: 1, pay_days: 14, currency: "USD", finish: true, ...p },
      ]);
      return id;
    };
    await repeat({
      kind: "invoice",
      contact: from(use.customers, "Robertsport Surf Lodge"),
      start: ago(20),
      lines: [
        {
          item: service?.id,
          description: "Generator servicing",
          quantity: 1,
          price: service?.price,
          tax: tax?.id,
          account: use.cat("Sales"),
        },
      ],
    });
    await repeat({
      kind: "bill",
      contact: supplier("Mamba Point Office Supplies"),
      start: ago(16),
      lines: [line(["Rent of the copier", 1, 4_500, use.cat("Office supplies")])],
    });
    const paused = await repeat({
      kind: "invoice",
      contact: from(use.customers, "Tubman Boulevard Cafe"),
      start: addDays(today, 6),
      every: "week",
      finish: false,
      lines: [line(["Delivery service", 1, 3_000, use.cat("Delivery fees")])],
    });
    await call("set_repeating", [paused, "paused"]);
    await call("run_repeating", [25]);
  }

  // A customer who is five days late: there is somebody to remind, whatever day it is.
  const late = randomUUID();
  await call("save_sales_invoice", [
    late,
    from(use.customers, "Congo Town Bakery"),
    "USD",
    ago(5),
    null,
    [{ description: "Cooking oil, 20 litre", price: 4_500, quantity: 4 }],
  ]);
  await call("issue_sales_invoice", [late, ago(35)]);
  await tx.unsafe(`select ${s}.fill_reminder_steps()`);

  // Two that went out before. Nothing ever leaves the demo itself.
  const [mail, chat] = await tx.unsafe<{ id: string; contact_id: string }[]>(
    `select id, contact_id from ${s}.sales_invoices
     where status = 'issued' and id <> $1 order by issue_date, id limit 2`,
    [late],
  );
  if (!mail || !chat) throw new Error("The demo needs invoices that were sent.");
  await insert(ctx, "messages", [
    {
      id: randomUUID(),
      document_kind: "invoice",
      document_id: mail.id,
      contact_id: mail.contact_id,
      reminder: true,
      channel: "email",
      to_address: "customer@example.com",
      words: "We are still waiting for your payment.",
      state: "sent",
      sent_at: `${ago(8)}T09:10:00Z`,
      created_at: `${ago(8)}T09:10:00Z`,
      created_by: use.accountant,
    },
  ]);
  await insert(ctx, "messages", [
    {
      id: randomUUID(),
      document_kind: "invoice",
      document_id: chat.id,
      contact_id: chat.contact_id,
      channel: "whatsapp",
      to_address: "231770000301",
      words: "Here is your invoice.",
      state: "opened",
      created_at: `${ago(6)}T14:25:00Z`,
      created_by: use.accountant,
    },
  ]);
}
