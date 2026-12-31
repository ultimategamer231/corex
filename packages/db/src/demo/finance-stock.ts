// The part of the Finance demo about goods for the shelf: bought in two lots at different prices, sold,
// ordered again, two tins that broke, a count with one padlock missing, a delivery whose bill is not here
// yet, and an order that is late.
import { randomUUID } from "node:crypto";
import { caller } from "./finance-projects.ts";
import { addDays, asUser, day, type SeedContext } from "./seed.ts";

type Named = { id: string; name: string };
const GOODS = {
  padlock: ["Padlock, 50 mm", "H-101", 600, "pieces", 20],
  paint: ["White paint, 4 litres", "H-102", 2_400, "tins", 10],
  cord: ["Extension cord, 5 m", "H-103", 1_100, "pieces", 8],
  lamp: ["Solar lamp", "H-104", 2_800, "pieces", 6],
  bulb: ["LED bulb, 9 W", "H-105", 250, "pieces", 40],
} as const;
type Good = keyof typeof GOODS;
type Lines = [what: Good, quantity: number, price?: number][];

/** Everything is younger than the last closed month, whatever day it is. */
export async function seedStock(
  ctx: SeedContext,
  use: {
    owner: string;
    accountant: string;
    staff: string;
    vendors: Named[];
    customers: Named[];
    bank: string;
    tax: string;
    sales: string;
    branch: string;
  },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const call = caller(ctx);
  const today = day();
  const ago = (days: number) => addDays(today, -days);
  const party = (list: Named[], name: string) => {
    const found = list.find((c) => c.name === name);
    if (!found) throw new Error(`The demo needs "${name}".`);
    return found.id;
  };
  const wholesale = party(use.vendors, "Red Light Wholesale Traders");
  const electric = party(use.vendors, "Gardnersville Auto Parts");
  const id = Object.fromEntries(Object.keys(GOODS).map((k) => [k, randomUUID()])) as Record<
    Good,
    string
  >;
  await asUser(ctx, use.owner, async () => {
    for (const [key, [name, code, price, unit, low]] of Object.entries(GOODS)) {
      const item = id[key as Good];
      await tx.unsafe(`select ${s}.save_item($1, $2, $3, null, 'USD', $4, $5, $6, true)`, [
        item,
        name,
        code,
        price,
        use.tax,
        use.sales,
      ]);
      await call("set_item_stock", [item, true, unit, low]);
    }
    // The staff of this shop count the shelf and take in what comes.
    await call("set_staff_right", [use.staff, "stock", true]);
  });

  const lines = (list: Lines) =>
    list.map(([what, quantity, price]) => ({
      item: id[what],
      description: GOODS[what][0],
      quantity,
      price: price ?? GOODS[what][2],
      branch: use.branch,
      ...(price === undefined ? { tax: use.tax, account: use.sales } : {}),
    }));
  const buy = async (
    number: string,
    back: number,
    due: number,
    paid: number | null,
    list: Lines,
  ) => {
    const bill = randomUUID();
    await call("save_bill", [
      bill,
      {
        contact: wholesale,
        currency: "USD",
        number,
        date: ago(back),
        due: addDays(today, due),
        lines: lines(list),
        files: [],
      },
    ]);
    await call("book_bill", [bill, true]);
    if (paid === null) return;
    const amount = list.reduce((sum, [, quantity, price = 0]) => sum + quantity * price, 0);
    await call("pay_supplier", [
      randomUUID(),
      wholesale,
      amount,
      "bank",
      use.bank,
      ago(paid),
      [{ bill, amount }],
      null,
    ]);
  };
  const sell = async (who: string, back: number, paid: number | null, list: Lines) => {
    const invoice = randomUUID();
    await call("save_sales_invoice", [
      invoice,
      party(use.customers, who),
      "USD",
      ago(back - 30),
      null,
      lines(list),
    ]);
    await call("issue_sales_invoice", [invoice, ago(back)]);
    if (paid === null) return;
    await tx.unsafe(
      `select * from ${s}.record_sales_payment($1, $2, (select total_minor from ${s}.sales_invoices where id = $2), 'bank', $3, $4, null)`,
      [randomUUID(), invoice, use.bank, ago(paid)],
    );
  };
  const order = async (contact: string, back: number, expected: number, list: Lines) => {
    const made = randomUUID();
    await call("save_order", [
      made,
      {
        contact,
        currency: "USD",
        date: ago(back),
        expected: ago(expected),
        notes: "Please deliver before noon.",
        lines: lines(list),
      },
    ]);
    await call("send_order", [made]);
    return made;
  };

  let coming = "";
  await asUser(ctx, use.accountant, async () => {
    await buy("RL-2051", 44, -14, 30, [
      ["padlock", 40, 340],
      ["paint", 24, 1_450],
      ["cord", 20, 620],
      ["bulb", 90, 110],
    ]);
    await sell("Harper Beach Guesthouse", 38, 20, [
      ["paint", 8],
      ["bulb", 24],
    ]);
    await sell("Robertsport Surf Lodge", 30, 11, [
      ["padlock", 12],
      ["cord", 6],
    ]);
    // The same goods, a little dearer: the average cost moves.
    await buy("RL-2098", 23, 14, null, [
      ["padlock", 30, 365],
      ["lamp", 20, 1_700],
    ]);
    await sell("Sinkor Corner Pharmacy", 19, 3, [
      ["lamp", 6],
      ["bulb", 20],
    ]);
    await call("change_stock", [
      randomUUID(),
      {
        kind: "lost",
        date: ago(16),
        note: "Two tins fell from the shelf",
        lines: [{ item: id.paint, quantity: 2 }],
      },
    ]);
    await sell("Duala Market Women Group", 13, null, [
      ["padlock", 18],
      ["lamp", 9],
    ]);
    coming = await order(wholesale, 12, 5, [
      ["paint", 20, 1_480],
      ["cord", 15, 640],
    ]);
    await order(electric, 10, 2, [["lamp", 24, 1_680]]);
    await sell("Buchanan Fresh Fish", 7, null, [
      ["bulb", 16],
      ["cord", 5],
      ["padlock", 3],
    ]);
  });

  // What the staff did: they see how many there are, never what they cost.
  await asUser(ctx, use.staff, async () => {
    const wanted = await tx.unsafe<{ id: string; quantity: number }[]>(
      `select line_id as id, ordered::float8 as quantity from ${s}.goods_expected($1)`,
      [coming],
    );
    await call("take_delivery", [
      randomUUID(),
      {
        order: coming,
        date: ago(4),
        paper: "RL-D77",
        lines: wanted.map((l) => ({ order_line: l.id, quantity: l.quantity })),
      },
    ]);
    const shelf = await tx.unsafe<{ item: string; quantity: number }[]>(
      `select item_id as item, quantity::float8 as quantity from ${s}.on_hand()`,
    );
    await call("count_stock", [
      randomUUID(),
      {
        date: ago(1),
        note: "Main shop",
        lines: shelf.map((g) => ({
          item: g.item,
          counted: String(g.item === id.padlock ? g.quantity - 1 : g.quantity),
        })),
      },
    ]);
  });
}
