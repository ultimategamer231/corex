// The part of the Finance demo about paying: where suppliers and employees get their money, a payment run of
// last week in which one payment failed, one that waits for the Owner, and a supplier with a new bank account
// that nobody confirmed yet.
import { randomUUID } from "node:crypto";
import { addDays, asUser, day, type SeedContext } from "./seed.ts";

type Who = { id: string; name: string };

export async function seedPaying(
  ctx: SeedContext,
  use: {
    owner: string;
    accountant: string;
    vendors: Who[];
    /** With the number that stands on their payslips. */
    employees: (Who & { kind: string; number: string })[];
    bank: string;
    cat: (name: string) => string;
  },
): Promise<void> {
  const { tx, schema: s, random } = ctx;
  const { owner, accountant } = use;
  const today = day();
  const ago = (days: number) => addDays(today, -days);
  const call = async (fn: string, args: unknown[]) => {
    const isJson = (a: unknown) => typeof a === "object" && a !== null;
    const places = args.map((a, i) => `$${i + 1}${isJson(a) ? "::text::jsonb" : ""}`);
    const [row] = await tx.unsafe<{ v: string }[]>(
      `select ${s}.${fn}(${places.join(", ")}) as v`,
      args.map((a) => (isJson(a) ? JSON.stringify(a) : a)) as never[],
    );
    return row?.v ?? "";
  };
  // The clock the seed runs with: a test builds the demo on other days.
  const [now] = await tx.unsafe<{ clock: string }[]>(
    "select coalesce(current_setting('corex.clock', true), '') as clock",
  );
  /** `days` ago at that time; without them, the clock as it was. */
  const at = (days?: number, time = "09:00") =>
    tx.unsafe("select set_config('corex.clock', $1, true)", [
      days === undefined ? (now?.clock ?? "") : `${ago(days)} ${time}:00+00`,
    ]);
  const supplier = (name: string) => {
    const found = use.vendors.find((v) => v.name === name);
    if (!found) throw new Error(`The demo needs ${name}.`);
    return found.id;
  };

  // Written down by the accountant, confirmed by the Owner.
  const details = (who: Record<string, string>, o: Record<string, string | null>) => ({
    id: randomUUID(),
    p: { ...who, branch: null, ...o },
  });
  const banks = ["Ecobank Liberia", "LBDI", "International Bank", "GT Bank Liberia"];
  const wallets = ["Orange Money", "Lonestar MoMo"];
  const suppliers = use.vendors.map((v) =>
    details(
      { contact: v.id },
      {
        kind: "bank",
        company: random.pick(banks),
        branch: random.pick(["Randall Street", "Sinkor", "Red Light"]),
        holder: v.name,
        number: `00${random.int(10, 99)}-${random.int(100_000, 999_999)}-${random.int(10, 99)}`,
      },
    ),
  );
  const staff = use.employees.map((e) =>
    details(
      { employee: e.id },
      {
        kind: e.kind,
        company: random.pick(e.kind === "bank" ? banks : wallets),
        holder: e.name,
        number: e.number,
      },
    ),
  );
  await at(30, "10:00");
  await asUser(ctx, accountant, async () => {
    for (const { id, p } of [...suppliers, ...staff]) await call("add_payee_detail", [id, p]);
  });
  await at(29, "09:30");
  await asUser(ctx, owner, async () => {
    for (const { id } of [...suppliers, ...staff]) await call("confirm_payee_detail", [id]);
  });
  await at();

  const goods = use.cat("Cost of goods sold");
  const bill = async (
    who: string,
    number: string,
    /** How long ago it was written, and in how many days it is due. */
    days: { back: number; due: number },
    [description, quantity, price, account = goods]: [string, number, number, string?],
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
        lines: [{ description, quantity, price, account }],
        files: [],
      },
    ]);
    await call("book_bill", [id, true]);
    return { bill: id, amount: quantity * price };
  };
  const prepare = async (days: number, note: string, uses: { bill: string; amount: number }[]) => {
    const id = randomUUID();
    await at(days, "10:15");
    await call("prepare_payment_run", [id, { account: use.bank, day: ago(days - 1), note, uses }]);
    await at();
    return id;
  };

  const last = await asUser(ctx, accountant, async () =>
    prepare(8, "Suppliers of this week", [
      await bill("Kakata Rice Mill", "KR-489", { back: 21, due: 9 }, [
        "Rice, 25 kg bag",
        20,
        2_700,
      ]),
      await bill("Voinjama Coffee Growers", "VC/0088", { back: 19, due: 11 }, [
        "Coffee beans, 10 kg",
        9,
        3_800,
      ]),
      await bill("Mamba Point Office Supplies", "3311", { back: 16, due: 14 }, [
        "Toner for the printer",
        4,
        4_500,
        use.cat("Office supplies"),
      ]),
    ]),
  );
  // The Owner approved it the same day; one account was closed.
  const key = randomUUID() + randomUUID();
  const asked = await call("ask_password", [owner, "approve_run", `${last}:1`]);
  await call("password_was_right", [asked, key]);
  await at(8, "15:40");
  await asUser(ctx, owner, () => call("approve_payment_run", [last, 1, key]));
  await asUser(ctx, accountant, async () => {
    await at(7, "08:50");
    await call("payment_file", [last]);
    await at(6, "11:20");
    const items = await tx.unsafe<{ id: string; line_no: number }[]>(
      `select id, line_no from ${s}.payment_run_items where run_id = $1 order by line_no`,
      [last],
    );
    await call("settle_payment_run", [
      last,
      items.map((i) =>
        i.line_no === 3
          ? { id: i.id, paid: false, reason: "The bank says this account is closed" }
          : { id: i.id, paid: true, reference: `BT-77${20 + i.line_no}` },
      ),
      ago(6),
    ]);
    await at();

    await prepare(1, "To be paid before the end of the week", [
      await bill("Kakata Rice Mill", "KR-503", { back: 4, due: 26 }, [
        "Rice, 25 kg bag",
        30,
        2_700,
      ]),
      await bill("Bomi Transport Union", "BT-124", { back: 3, due: 11 }, [
        "Truck to Gbarnga",
        2,
        11_000,
        use.cat("Transport and travel"),
      ]),
      await bill("Gardnersville Auto Parts", "INV-5561", { back: 3, due: 27 }, [
        "Brake pads, one box",
        3,
        11_500,
      ]),
    ]);
    // The columns their bank asks for.
    await call("save_payment_format", [
      use.bank,
      {
        kind: "xlsx",
        separator: ",",
        with_titles: true,
        columns: [
          { field: "line", title: "No." },
          { field: "holder", title: "Beneficiary" },
          { field: "number", title: "Account number" },
          { field: "company", title: "Bank" },
          { field: "branch", title: "Branch" },
          { field: "amount", title: "Amount" },
          { field: "currency", title: "Currency" },
          { field: "reference", title: "Details" },
        ],
      },
    ]);
    // A new account of a supplier, from a letter. The Owner calls them before confirming it.
    await call("add_payee_detail", [
      randomUUID(),
      {
        contact: supplier("Ganta Building Supplies"),
        kind: "mobile_money",
        company: "Orange Money",
        holder: "Ganta Building Supplies",
        number: "0776 555 019",
      },
    ]);
  });
}
