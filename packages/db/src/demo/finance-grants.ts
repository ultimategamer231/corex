// The part of the Finance demo about money with a purpose: a donor pays a course for young electricians, an
// association gave money for books, and the rent of the workshop is divided between the course and the shop.
import { randomUUID } from "node:crypto";
import { caller } from "./finance-projects.ts";
import { addDays, asUser, day, insert, type SeedContext } from "./seed.ts";

export async function seedGrants(
  ctx: SeedContext,
  use: {
    accountant: string;
    bank: string;
    mobile: string;
    cat: (name: string) => string;
    /** The first day of the month so many months ago. */
    month: (back: number) => string;
  },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const { bank, mobile, cat, month } = use;
  const call = caller(ctx);
  const today = day();
  const id = () => randomUUID();
  const donor = { id: id(), name: "Harbor Skills Fund", type: "customer" };
  const association = { id: id(), name: "Duala Traders Association", type: "customer" };
  const landlord = { id: id(), name: "Clara Town Properties", type: "vendor" };
  await insert(ctx, "counterparties", [donor, association, landlord]);

  await asUser(ctx, use.accountant, async () => {
    const [made] = await tx.unsafe<{ id: string }[]>(`select ${s}.add_category($1, 'cost') as id`, [
      "Training",
    ]);
    const training = made?.id;
    const grant = id();
    await call("save_grant", [
      grant,
      {
        name: "Young electricians",
        code: "HSF-31",
        contact: donor.id,
        purpose: "A course of ten months for twenty young people in Duala",
        currency: "USD",
        amount: 1_800_000,
        starts_on: month(5),
        ends_on: addDays(month(0), 150),
        report_on: addDays(today, 9),
        lines: [
          { name: "Teachers", amount: 900_000, accounts: [training] },
          { name: "Tools and material", amount: 450_000, accounts: [cat("Office supplies")] },
          { name: "Travel", amount: 150_000, accounts: [cat("Transport and travel")] },
          { name: "Rent and everything else", amount: 300_000, accounts: [] },
        ],
      },
    ]);
    const gift = id();
    await call("save_grant", [
      gift,
      {
        kind: "gift",
        name: "Books for the evening class",
        contact: association.id,
        purpose: "Books for people who learn to read after work",
        currency: "LRD",
        amount: 25_000_000,
        rate: 192,
        divides: true,
        rate_from: month(3),
        starts_on: month(3),
      },
    ]);
    const projectOf = async (of: string) => {
      const [p] = await tx.unsafe<{ id: string }[]>(
        `select id from ${s}.projects where grant_id = $1`,
        [of],
      );
      return p?.id ?? null;
    };
    const [own] = await tx.unsafe<{ id: string }[]>(
      `select income_account_id as id from ${s}.grants where id = $1`,
      [grant],
    );
    const given = own?.id;
    const course = await projectOf(grant);
    const books = await projectOf(gift);
    const money = (
      kind: "in" | "out",
      date: string,
      account: string,
      amount: number,
      category: string | undefined,
      project: string | null,
      memo: string,
      contact: string | null = null,
    ) =>
      date > today
        ? undefined
        : call("record_money", [
            id(),
            kind,
            date,
            account,
            amount,
            [{ account: category, amount, project }],
            contact,
            memo,
          ]);
    await money("in", addDays(month(5), 3), bank, 900_000, given, course, "First part", donor.id);
    await money("in", addDays(month(2), 5), bank, 450_000, given, course, "Second part", donor.id);
    await money(
      "in",
      addDays(month(3), 6),
      mobile,
      25_000_000,
      given,
      books,
      "Gift for the books",
      association.id,
    );
    for (const back of [5, 4, 3, 2, 1, 0]) {
      const first = month(back);
      await money(
        "out",
        addDays(first, 4),
        bank,
        90_000,
        training,
        course,
        "Teachers of the course",
      );
      await money(
        "out",
        addDays(first, 7),
        bank,
        [142_500, 38_000, 21_500, 64_000, 18_750, 12_400][5 - back] ?? 0,
        cat("Office supplies"),
        course,
        back === 5 ? "Tool boxes for twenty people" : "Cable, switches and lamps",
      );
      await money(
        "out",
        addDays(first, 9),
        mobile,
        2_400_000,
        cat("Transport and travel"),
        course,
        "Bus to the workshop",
      );
    }
    await money(
      "out",
      addDays(month(2), 11),
      mobile,
      14_600_000,
      cat("Office supplies"),
      books,
      "Sixty books",
    );

    // The course pays two parts of the workshop, the shop three.
    const shared = id();
    await call("save_shared", [
      shared,
      {
        name: "Workshop rent",
        note: "The course uses the workshop two days a week.",
        from: month(5),
        parts: [
          { project: course, share: 2 },
          { project: null, share: 3 },
        ],
      },
    ]);
    for (const back of [2, 1]) {
      const bill = id();
      const date = month(back);
      await call("save_bill", [
        bill,
        {
          contact: landlord.id,
          currency: "USD",
          number: `CT-${date.slice(0, 7)}`,
          date,
          due: addDays(date, 10),
          lines: [
            {
              description: "Rent of the workshop",
              quantity: 1,
              price: 50_000,
              account: cat("Rent"),
              project: shared,
            },
          ],
          files: [],
        },
      ]);
      await call("book_bill", [bill, false]);
      await call("pay_supplier", [
        id(),
        landlord.id,
        50_000,
        "bank",
        bank,
        addDays(date, 8),
        [{ bill, amount: 50_000 }],
      ]);
    }
  });
}
