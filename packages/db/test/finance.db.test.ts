// Financial Management (SPEC.md 9.3): FIN-01 to FIN-07 with mixed USD and LRD data, sales
// invoices with their payments, and payroll; and FIN-11, every document booked once, also when
// it is sent twice or two people press at the same moment (docs/finance-plan.md, block F2).
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
const ids = {} as Record<
  "cashUsd" | "mobileUsd" | "bankLrd" | "sales" | "fees" | "rent" | "salaries" | "customer",
  string
>;

type Entry = {
  id?: string;
  kind: "in" | "out";
  account: string;
  amount: number;
  /** One category for the whole amount, or several parts. */
  category?: string | null;
  parts?: { account: string; amount: number }[];
  date?: string;
  rate?: number | null;
  divides?: boolean;
};

const recordAs = (tx: TransactionSql, e: Entry) =>
  tx.unsafe(
    `select ${b.s}.record_money($1, $2, $3, $4, $5, $6::text::jsonb, null, null, null, $7, $8)`,
    [
      e.id ?? randomUUID(),
      e.kind,
      e.date ?? "2026-10-01",
      e.account,
      e.amount,
      JSON.stringify(e.parts ?? [{ account: e.category ?? null, amount: e.amount }]),
      e.rate ?? null,
      e.divides ?? false,
    ],
  );

async function record(who: Person, e: Entry): Promise<string> {
  const id = e.id ?? randomUUID();
  await b.as(who, (tx) => recordAs(tx, { ...e, id }));
  return id;
}

const move = (who: Person, from: string, to: string, amount: number, id: string = randomUUID()) =>
  b.call(who, "move_money", [id, "2026-10-01", from, to, amount]);

const entry = async (id: string) => {
  const [row] = await b.rows(`select * from {s}.money_entries where id = $1`, [id]);
  if (!row) throw new Error("no entry");
  return row;
};

const balance = async (account: string) =>
  Number(
    await b.value(`select balance_minor from {s}.account_balances where account_id = $1`, [
      account,
    ]),
  );

/** What all cash boxes and banks are worth together, in US dollars. */
const totalBase = async () =>
  Number(await b.value(`select coalesce(sum(base_minor), 0)::text from {s}.account_balances`));

async function invoice(
  lines: { price: number; quantity?: number; account?: string }[],
  o: { date?: string; currency?: string; draft?: boolean } = {},
): Promise<string> {
  const id = randomUUID();
  await b.as("accountant", (tx) =>
    tx.unsafe(`select ${b.s}.save_sales_invoice($1, $2, $3, null, null, $4::text::jsonb)`, [
      id,
      ids.customer,
      o.currency ?? "USD",
      JSON.stringify(
        lines.map((l, i) => ({
          description: `Line ${i + 1}`,
          quantity: String(l.quantity ?? 1),
          price: l.price,
          account: l.account ?? null,
        })),
      ),
    ]),
  );
  if (!o.draft) await b.call("accountant", "issue_sales_invoice", [id, o.date ?? "2026-10-01"]);
  return id;
}

const payAs = (
  tx: TransactionSql,
  invoiceId: string,
  amount: number,
  o: { id?: string; account?: string; date?: string; rate?: number; divides?: boolean } = {},
) =>
  tx.unsafe<{ receipt_number: string; invoice_status: string }[]>(
    `select * from ${b.s}.record_sales_payment($1, $2, $3, 'cash', $4, $5, null, $6, $7)`,
    [
      o.id ?? randomUUID(),
      invoiceId,
      amount,
      o.account ?? ids.cashUsd,
      o.date ?? "2026-10-05",
      o.rate ?? null,
      o.divides ?? false,
    ],
  );

const pay = async (invoiceId: string, amount: number, o: Parameters<typeof payAs>[3] = {}) => {
  const [row] = await b.as("accountant", (tx) => payAs(tx, invoiceId, amount, o));
  return row;
};

/** FIN-11: what the open invoices say is what the ledger says, for each customer. */
async function customersAgree() {
  const differ = await b.rows(
    `select x.contact_id, x.open, y.booked from (
       select i.contact_id, sum(i.base_minor - coalesce((select sum(a.base_minor) from {s}.allocations a
         where a.invoice_id = i.id and a.status = 'posted'), 0))::bigint as open
       from {s}.sales_invoices i where i.status in ('issued', 'partially_paid', 'paid') group by 1
     ) x full join (
       select contact_id, sum(base_debit_minor - base_credit_minor)::bigint as booked from {s}.journal_lines
       where account_id = $1 group by 1
     ) y using (contact_id) where coalesce(x.open, 0) <> coalesce(y.booked, 0)`,
    [await b.account("customers")],
  );
  expect(differ).toEqual([]);
}

beforeAll(async () => {
  b = await openBusiness("fin");
  const account = (name: string, type: string, currency: string, opening: number) =>
    b.call<string>("accountant", "add_money_account", [
      randomUUID(),
      name,
      type,
      currency,
      opening,
      "2026-01-01",
      currency === "USD" ? null : 200,
      currency !== "USD",
    ]);
  ids.cashUsd = await account("Cash box", "cash", "USD", 10_000);
  ids.mobileUsd = await account("Mobile money", "mobile_money", "USD", 0);
  ids.bankLrd = await account("Bank LRD", "bank", "LRD", 5_000_000);
  ids.sales = await b.account("sales");
  ids.salaries = await b.account("salaries");
  ids.rent = await b.value(`select id from {s}.chart_accounts where name = 'Rent'`);
  ids.fees = await b.call<string>("accountant", "add_category", ["Course fees", "income"]);
  ids.customer = await b.value(
    `insert into {s}.counterparties (name, type) values ('Kollie Supermarket', 'customer') returning id`,
  );
  // 1 USD = 200 LRD on 1 October.
  await b.rows(
    `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2026-10-01', 'USD', 'LRD', 200)`,
  );
});

afterAll(() => b.close());

describe("FIN-01 entries need valid details", () => {
  it.each([
    ["no category", { kind: "in", amount: 500, category: null }, /Choose a category/],
    ["a zero amount", { kind: "in", amount: 0 }, /greater than zero/],
    ["a category of the other type", { kind: "out", amount: 500 }, /Choose a cost category/],
    ["an unknown account", { kind: "in", amount: 500, account: randomUUID() }, /Choose an account/],
  ] as const)("rejects %s", async (_label, e, error) => {
    await expect(
      record("accountant", { account: ids.cashUsd, category: ids.sales, ...e }),
    ).rejects.toThrow(error);
  });

  it("rejects parts that do not make the whole amount", async () => {
    await expect(
      record("accountant", {
        kind: "out",
        account: ids.cashUsd,
        amount: 500,
        parts: [
          { account: ids.rent, amount: 300 },
          { account: ids.salaries, amount: 199 },
        ],
      }),
    ).rejects.toThrow(/do not make the whole amount/);
  });

  it("never books to customers, tax or a cash box by hand", async () => {
    for (const account of [
      await b.account("customers"),
      await b.account("tax_collected"),
      ids.mobileUsd,
    ])
      await expect(
        record("owner", { kind: "in", account: ids.cashUsd, amount: 100, category: account }),
      ).rejects.toThrow(/Choose an income category/);
  });

  it("takes the currency from the account", async () => {
    const id = await record("staff", {
      kind: "out",
      account: ids.bankLrd,
      amount: 100_000,
      category: ids.rent,
    });
    expect((await entry(id)).currency).toBe("LRD");
  });

  it("splits one receipt over several costs and keeps the total in the main currency", async () => {
    const id = await record("staff", {
      kind: "out",
      account: ids.bankLrd,
      amount: 1_000,
      parts: [
        { account: ids.rent, amount: 333 },
        { account: ids.salaries, amount: 333 },
        { account: ids.rent, amount: 334 },
      ],
    });
    expect(Number((await entry(id)).base_minor)).toBe(5);
    expect(
      await b.rows(
        `select base_minor::int as base from {s}.money_entry_parts where entry_id = $1 order by line_no`,
        [id],
      ),
    ).toEqual([{ base: 2 }, { base: 1 }, { base: 2 }]);
  });
});

describe("FIN-02 retries", () => {
  it("records one entry for a retried id and refuses changed details", async () => {
    const e = {
      id: randomUUID(),
      kind: "in",
      account: ids.cashUsd,
      amount: 2_500,
      category: ids.sales,
    } as const;
    await record("staff", e);
    await record("staff", e);
    expect(
      await b.value<number>(`select count(*)::int from {s}.money_entries where id = $1`, [e.id]),
    ).toBe(1);
    expect(
      await b.value<number>(`select count(*)::int from {s}.journal_entries where source_id = $1`, [
        e.id,
      ]),
    ).toBe(1);
    await expect(record("staff", { ...e, amount: 2_600 })).rejects.toThrow(
      /already saved with other details/,
    );
  });

  it("records one entry when the same form arrives ten times at the same moment", async () => {
    const before = await balance(ids.cashUsd);
    const e = {
      id: randomUUID(),
      kind: "in",
      account: ids.cashUsd,
      amount: 700,
      category: ids.sales,
    } as const;
    await Promise.all(
      Array.from({ length: 10 }, () => b.meanwhile("staff", (tx) => recordAs(tx, e))),
    );
    expect(await balance(ids.cashUsd)).toBe(before + 700);
  });
});

describe("FIN-03 saved exchange rates", () => {
  it("keeps the rate and the value when saved rates change later", async () => {
    const id = await record("accountant", {
      kind: "in",
      account: ids.bankLrd,
      amount: 2_000_000,
      category: ids.sales,
    });
    expect(await entry(id)).toMatchObject({
      rate: "200.0000000000",
      rate_divides: true,
      base_minor: "10000",
    });
    await b.rows(`update {s}.exchange_rates set rate = 100`);
    expect((await entry(id)).base_minor).toBe("10000");
    await b.rows(`update {s}.exchange_rates set rate = 200`);
  });

  it("takes a rate said in either way", async () => {
    const one = await record("accountant", {
      kind: "in",
      account: ids.bankLrd,
      amount: 1_000_000,
      category: ids.sales,
      rate: 184.5,
      divides: true,
    });
    const other = await record("accountant", {
      kind: "in",
      account: ids.bankLrd,
      amount: 1_000_000,
      category: ids.sales,
      rate: 0.0054,
    });
    expect((await entry(one)).base_minor).toBe("5420");
    expect((await entry(other)).base_minor).toBe("5400");
  });

  it("asks for a rate when none was saved before that day", async () => {
    await expect(
      record("accountant", {
        kind: "in",
        account: ids.bankLrd,
        amount: 1_000,
        category: ids.sales,
        date: "2026-01-05",
      }),
    ).rejects.toThrow(/Enter the exchange rate from LRD to USD/);
  });
});

describe("FIN-04 transfers", () => {
  it("moves money between accounts and leaves the total unchanged", async () => {
    const before = await totalBase();
    await move("accountant", ids.cashUsd, ids.mobileUsd, 3_000);
    expect(await totalBase()).toBe(before);
    expect(await balance(ids.mobileUsd)).toBe(3_000);
  });

  it("is neither income nor cost", async () => {
    const result = () =>
      b.rows(
        `select type, amount_minor from {s}.profit_by('2026-01-01', '2026-12-31', 'paid', '{}')`,
      );
    const before = await result();
    await move("accountant", ids.mobileUsd, ids.cashUsd, 500);
    expect(await result()).toEqual(before);
  });

  it("asks what arrived in another currency, and refuses the same account and Staff", async () => {
    await expect(move("accountant", ids.cashUsd, ids.bankLrd, 100)).rejects.toThrow(
      /Enter how much arrived in LRD/,
    );
    await expect(move("accountant", ids.cashUsd, ids.cashUsd, 100)).rejects.toThrow(
      /different account/,
    );
    await expect(move("staff", ids.cashUsd, ids.mobileUsd, 100)).rejects.toThrow(
      /Only the Owner or Accountant/,
    );
  });
});

describe("FIN-05 cancelling", () => {
  it("books it back, keeps the entry visible and restores the balance", async () => {
    const before = await balance(ids.cashUsd);
    const id = await record("staff", {
      kind: "out",
      account: ids.cashUsd,
      amount: 1_200,
      category: ids.rent,
    });
    expect(await balance(ids.cashUsd)).toBe(before - 1_200);
    await expect(b.call("staff", "cancel_money", [id, "Mistake"])).rejects.toThrow(
      /Only the Owner or Accountant/,
    );
    await expect(b.call("accountant", "cancel_money", [id, "  "])).rejects.toThrow(
      /Write down why/,
    );
    await b.call("accountant", "cancel_money", [id, "Entered twice"]);
    expect(await balance(ids.cashUsd)).toBe(before);
    expect(await entry(id)).toMatchObject({
      status: "void",
      void_reason: "Entered twice",
      voided_by: b.users.accountant,
    });
    expect(
      await b.rows(
        `select purpose, kind, reason, corrects_id is not null as corrects from {s}.journal_entries
         where source_id = $1 order by entry_no`,
        [id],
      ),
    ).toEqual([
      { purpose: "booking", kind: "normal", reason: null, corrects: false },
      { purpose: "reversal", kind: "correction", reason: "Entered twice", corrects: true },
    ]);
  });

  it("cancels once, also when two people press at the same moment", async () => {
    const before = await balance(ids.cashUsd);
    const id = await record("staff", {
      kind: "out",
      account: ids.cashUsd,
      amount: 900,
      category: ids.rent,
    });
    const done = await Promise.allSettled(
      (["owner", "accountant", "admin"] as const).map((who) =>
        b.meanwhile(who, (tx) => tx.unsafe(`select ${b.s}.cancel_money($1, 'Twice')`, [id])),
      ),
    );
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect(await balance(ids.cashUsd)).toBe(before);
  });

  it("never edits or deletes a saved entry, whoever asks", async () => {
    const id = await b.value(`select id from {s}.money_entries where status = 'posted' limit 1`);
    await expect(
      b.rows(`update {s}.money_entries set amount_minor = 1 where id = $1`, [id]),
    ).rejects.toThrow(/cannot be edited/);
    await expect(b.rows(`delete from {s}.money_entries where id = $1`, [id])).rejects.toThrow(
      /never deleted/,
    );
    await expect(
      b.rows(`update {s}.money_entry_parts set amount_minor = 1 where entry_id = $1`, [id]),
    ).rejects.toThrow(/never changes/);
  });
});

describe("sales invoices", () => {
  it("rounds each line once and gives no number to a draft", async () => {
    const id = await invoice([{ price: 333, quantity: 1.5 }, { price: 1_000 }], { draft: true });
    expect(
      await b.rows(
        `select amount_minor::int as a from {s}.sales_lines where invoice_id = $1 order by line_no`,
        [id],
      ),
    ).toEqual([{ a: 500 }, { a: 1_000 }]);
    expect(
      await b.rows(
        `select number, status, total_minor::int as total from {s}.sales_invoices where id = $1`,
        [id],
      ),
    ).toEqual([{ number: null, status: "draft", total: 1_500 }]);
    await expect(b.as("accountant", (tx) => payAs(tx, id, 100))).rejects.toThrow(
      /Send the invoice first/,
    );
    await b.call("accountant", "delete_sales_draft", [id]);
    expect(
      await b.value<number>(`select count(*)::int from {s}.sales_invoices where id = $1`, [id]),
    ).toBe(0);
  });

  it("records a part payment with its receipt, once, and takes both back", async () => {
    const id = await invoice([{ price: 4_000, quantity: 10 }]);
    const payment = randomUUID();
    const first = await pay(id, 15_000, { id: payment });
    expect(first?.invoice_status).toBe("partially_paid");
    expect(await pay(id, 15_000, { id: payment })).toEqual(first);
    expect(await entry(payment)).toMatchObject({
      amount_minor: "15000",
      contact_id: ids.customer,
      for_kind: "sales_payment",
    });
    await customersAgree();

    await expect(b.call("accountant", "cancel_money", [payment, "x"])).rejects.toThrow(
      /belongs to an invoice or a bill. Cancel it there/,
    );
    await expect(b.call("accountant", "cancel_sales_invoice", [id, "x"])).rejects.toThrow(
      /Cancel the payments of this invoice first/,
    );
    await b.call("accountant", "cancel_sales_payment", [payment, "Cheque bounced"]);
    expect(
      await b.value(
        `select sum(l.base_debit_minor - l.base_credit_minor)::text from {s}.journal_lines l
         join {s}.journal_entries e on e.id = l.entry_id where e.source_id = $1 and l.account_id = $2`,
        [payment, ids.cashUsd],
      ),
    ).toBe("0");
    expect(await b.value(`select status from {s}.sales_invoices where id = $1`, [id])).toBe(
      "issued",
    );
    await expect(b.call("accountant", "cancel_sales_payment", [payment, "Again"])).rejects.toThrow(
      /already cancelled/,
    );
    await b.call("accountant", "cancel_sales_invoice", [id, "Wrong customer"]);
    expect(await b.value(`select status from {s}.sales_invoices where id = $1`, [id])).toBe("void");
    await customersAgree();
  });

  it("counts when it is sent, and on paid basis when the money comes, line by line (FIN-31)", async () => {
    const month = async (basis: string, day: string) =>
      Object.fromEntries(
        (
          await b.rows<{ account_id: string; a: number }>(
            `select account_id, amount_minor::int as a from {s}.profit_by($1, $1, $2, '{account}') where type = 'income'`,
            [day, basis],
          )
        ).map((r) => [r.account_id, r.a]),
      );
    const id = await invoice([{ price: 1_000 }, { price: 500, account: ids.fees }], {
      date: "2026-11-02",
    });
    expect(await month("billed", "2026-11-02")).toEqual({ [ids.sales]: 1_000, [ids.fees]: 500 });
    expect(await month("paid", "2026-11-02")).toEqual({});
    await pay(id, 100, { date: "2026-11-03" });
    expect(await month("paid", "2026-11-03")).toEqual({ [ids.sales]: 67, [ids.fees]: 33 });
    expect(await month("billed", "2026-11-03")).toEqual({});
    await pay(id, 1_400, { date: "2026-11-04" });
    expect(await month("paid", "2026-11-04")).toEqual({ [ids.sales]: 933, [ids.fees]: 467 });
  });

  it("books the difference between two rates, and nothing stays open", async () => {
    // 10,000.00 LRD at 200 is 50.00; it is paid at 160 and 250: 31.25 and 20.00.
    const id = await invoice([{ price: 1_000_000 }], { currency: "LRD", date: "2026-10-02" });
    await pay(id, 500_000, { account: ids.bankLrd, rate: 160, divides: true });
    await pay(id, 500_000, { account: ids.bankLrd, rate: 250, divides: true });
    const gain = await b.value(
      `select sum(l.base_credit_minor - l.base_debit_minor)::text from {s}.journal_lines l
       join {s}.journal_entries e on e.id = l.entry_id
       where l.account_id = $2 and e.source_id in (select payment_id from {s}.allocations where invoice_id = $1)`,
      [id, await b.account("exchange")],
    );
    expect(gain).toBe(String(3_125 + 2_000 - 5_000));
    await customersAgree();
  });

  it("never changes after it was sent, whoever asks", async () => {
    const id = await invoice([{ price: 1_000 }]);
    await expect(
      b.as("owner", (tx) =>
        tx.unsafe(`select ${b.s}.save_sales_invoice($1, $2, 'USD', null, null, '[]')`, [
          id,
          ids.customer,
        ]),
      ),
    ).rejects.toThrow(/does not change/);
    for (const change of [
      "total_minor = 5",
      "contact_id = gen_random_uuid()",
      "number = 999",
      "status = 'draft'",
    ])
      await expect(
        b.rows(`update {s}.sales_invoices set ${change} where id = $1`, [id]),
      ).rejects.toThrow(/does not change/);
    await expect(
      b.rows(`update {s}.sales_lines set amount_minor = 5 where invoice_id = $1`, [id]),
    ).rejects.toThrow(/does not change/);
    await expect(b.rows(`delete from {s}.sales_invoices where id = $1`, [id])).rejects.toThrow(
      /never deleted/,
    );
  });

  it("refuses a payment before the invoice, too much, and in another currency", async () => {
    const id = await invoice([{ price: 1_000 }]);
    await expect(pay(id, 100, { date: "2026-09-30" })).rejects.toThrow(
      /before the day of the invoice/,
    );
    await expect(pay(id, 1_001)).rejects.toThrow(/more than what is still open/);
    await expect(pay(id, 100, { account: ids.bankLrd })).rejects.toThrow(
      /Choose an account in USD/,
    );
    await expect(pay(id, 0)).rejects.toThrow(/greater than zero/);
  });
});

describe("FIN-11 and FIN-18 at the same moment", () => {
  it("gives twenty invoices twenty numbers without a gap", async () => {
    const last = Number(await b.value(`select coalesce(max(number), 0) from {s}.sales_invoices`));
    const drafts = await Promise.all(
      Array.from({ length: 20 }, () => invoice([{ price: 100 }], { draft: true })),
    );
    const numbers = await Promise.all(
      drafts.map(async (id) =>
        b.meanwhile("accountant", async (tx) => {
          const [row] = await tx.unsafe<{ n: string }[]>(
            `select ${b.s}.issue_sales_invoice($1, '2026-10-01') as n`,
            [id],
          );
          return Number(row?.n);
        }),
      ),
    );
    expect(numbers.sort((x, y) => x - y)).toEqual(
      Array.from({ length: 20 }, (_v, i) => last + 1 + i),
    );
  });

  it("sends an invoice once when it is pressed five times", async () => {
    const id = await invoice([{ price: 100 }], { draft: true });
    const numbers = await Promise.all(
      Array.from({ length: 5 }, () =>
        b.meanwhile("owner", async (tx) => {
          const [row] = await tx.unsafe<{ n: string }[]>(
            `select ${b.s}.issue_sales_invoice($1, '2026-10-01') as n`,
            [id],
          );
          return row?.n;
        }),
      ),
    );
    expect(new Set(numbers).size).toBe(1);
    expect(
      await b.value<number>(`select count(*)::int from {s}.journal_entries where source_id = $1`, [
        id,
      ]),
    ).toBe(1);
  });

  it("lets only one of two full payments through (FIN-20)", async () => {
    const id = await invoice([{ price: 5_000 }]);
    const done = await Promise.allSettled(
      Array.from({ length: 4 }, () => b.meanwhile("accountant", (tx) => payAs(tx, id, 5_000))),
    );
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect(await b.value(`select paid_minor from {s}.sales_invoices where id = $1`, [id])).toBe(
      "5000",
    );
    await customersAgree();
  });

  it("saves the same payment once when it arrives five times at once", async () => {
    const id = await invoice([{ price: 5_000 }]);
    const payment = randomUUID();
    const receipts = await Promise.all(
      Array.from({ length: 5 }, () =>
        b.meanwhile("accountant", (tx) => payAs(tx, id, 2_000, { id: payment })),
      ),
    );
    expect(new Set(receipts.map(([r]) => r?.receipt_number)).size).toBe(1);
    expect(await b.value(`select paid_minor from {s}.sales_invoices where id = $1`, [id])).toBe(
      "2000",
    );
  });

  it("cannot cancel an invoice while it is being paid", async () => {
    for (let i = 0; i < 5; i++) {
      const id = await invoice([{ price: 1_000 }]);
      await Promise.allSettled([
        b.meanwhile("accountant", (tx) => payAs(tx, id, 1_000)),
        b.meanwhile("owner", (tx) =>
          tx.unsafe(`select ${b.s}.cancel_sales_invoice($1, 'x')`, [id]),
        ),
      ]);
      const [row] = await b.rows(
        `select status, paid_minor::int as paid from {s}.sales_invoices where id = $1`,
        [id],
      );
      expect([
        { status: "paid", paid: 1_000 },
        { status: "void", paid: 0 },
      ]).toContainEqual(row);
    }
    await customersAgree();
  });

  it("gives receipts numbers without a gap, also when a payment fails", async () => {
    const numbers = (
      await b.rows<{ n: number }>(
        `select receipt_number::int as n from {s}.sales_payments order by 1`,
      )
    ).map((r) => r.n);
    expect(numbers).toEqual(numbers.map((_n, i) => i + 1));
  });
});

describe("FIN-11 many payments in random order", () => {
  it("keeps invoices, ledger and paid basis equal after every step", async () => {
    let seed = 42;
    const random = (n: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % n;
    };
    for (let round = 0; round < 12; round++) {
      const lrd = round % 2 === 0;
      const id = await invoice(
        Array.from({ length: 1 + random(4) }, (_v, n) => ({
          price: 1 + random(99_999),
          account: n % 2 ? ids.fees : ids.sales,
        })),
        { currency: lrd ? "LRD" : "USD" },
      );
      const paid: string[] = [];
      for (;;) {
        const open = Number(
          await b.value(`select total_minor - paid_minor from {s}.sales_invoices where id = $1`, [
            id,
          ]),
        );
        if (open === 0) break;
        if (paid.length > 0 && random(4) === 0) {
          await b.call("owner", "cancel_sales_payment", [
            paid.splice(random(paid.length), 1)[0],
            "Bounced",
          ]);
          continue;
        }
        const payment = randomUUID();
        await pay(id, random(3) === 0 ? open : 1 + random(open), {
          id: payment,
          account: lrd ? ids.bankLrd : ids.cashUsd,
          ...(lrd ? { rate: 150 + random(100), divides: true } : {}),
        });
        paid.push(payment);
      }
      // Every line counts for exactly its amount, and customers owe nothing for this invoice.
      expect(
        await b.rows(
          `select l.id from {s}.sales_lines l where l.invoice_id = $1
           and l.amount_minor <> (select sum(p.amount_minor) from {s}.paid_lines p where p.source_line_id = l.id)`,
          [id],
        ),
      ).toEqual([]);
      await customersAgree();
    }
  }, 120_000);

  it("shows money received on paid basis exactly as it was received", async () => {
    const received = await b.value(
      `select sum(base_minor)::text from {s}.money_entries where for_kind = 'sales_payment' and status = 'posted'`,
    );
    expect(
      await b.value(`select sum(base_credit_minor - base_debit_minor)::text from {s}.paid_lines`),
    ).toBe(received);
  });
});

describe("statement of an account (FIN-84)", () => {
  it("runs on without a gap and ends at the balance", async () => {
    const lines = (from: string, to: string) =>
      b.as("accountant", (tx) =>
        tx.unsafe<{ line: number; money_in: string; money_out: string; balance: string }[]>(
          `select * from ${b.s}.account_statement($1, $2, $3)`,
          [ids.cashUsd, from, to],
        ),
      );
    const all = await lines("2026-01-01", "2027-12-31");
    let running = Number(all[0]?.balance);
    for (const l of all.slice(1)) {
      running += Number(l.money_in) - Number(l.money_out);
      expect(Number(l.balance)).toBe(running);
    }
    expect(running).toBe(await balance(ids.cashUsd));
    const first = await lines("2026-01-01", "2026-10-04");
    const second = await lines("2026-10-05", "2027-12-31");
    expect(second[0]?.balance).toBe(first.at(-1)?.balance);
  });
});

describe("FIN-06 payroll", () => {
  let runId = "";

  beforeAll(async () => {
    const employee = (number: string, first: string, salary: number, currency: string) =>
      b.value(
        `insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency)
         values ($1, 'Test', $2, '2025-01-01', $3, $4) returning id`,
        [first, number, salary, currency],
      );
    const musu = await employee("E001", "Musu", 60_000, "USD");
    const varney = await employee("E002", "Varney", 9_000_000, "LRD");
    const transport = await b.value(
      `insert into {s}.pay_components (name, kind, calc, default_value) values ('Transport', 'allowance', 'fixed', 5000) returning id`,
    );
    const pension = await b.value(
      `insert into {s}.pay_components (name, kind, calc, default_value) values ('Pension', 'deduction', 'percent_of_base', 3) returning id`,
    );
    await b.rows(
      `insert into {s}.employee_components (employee_id, pay_component_id, value) values
       ($1, $3, null), ($1, $4, null), ($2, $4, 4)`,
      [musu, varney, transport, pension],
    );
  });

  it("lets the Accountant prepare but only the Owner approve", async () => {
    runId = await b.call<string>("accountant", "prepare_payroll_run", ["2026-10-15"]);
    await expect(b.call("accountant", "approve_payroll_run", [runId])).rejects.toThrow(
      /Only the Owner can approve/,
    );
    await b.call("owner", "approve_payroll_run", [runId]);
    expect(
      await b.rows(
        `select e.employee_number, p.gross_minor, p.total_deductions_minor, p.net_minor
         from {s}.payslips p join {s}.employees e on e.id = p.employee_id order by 1`,
      ),
    ).toEqual([
      {
        employee_number: "E001",
        gross_minor: "65000",
        total_deductions_minor: "1800",
        net_minor: "63200",
      },
      {
        employee_number: "E002",
        gross_minor: "9000000",
        total_deductions_minor: "360000",
        net_minor: "8640000",
      },
    ]);
  });

  it("keeps approved payslips as they were when components change", async () => {
    await b.rows(`update {s}.pay_components set default_value = 10 where name = 'Pension'`);
    expect(
      await b.value(
        `select p.net_minor from {s}.payslips p join {s}.employees e on e.id = p.employee_id where e.employee_number = 'E001'`,
      ),
    ).toBe("63200");
    await expect(b.rows(`update {s}.payslips set net_minor = 1`)).rejects.toThrow(/read-only/);
    await expect(b.call("accountant", "prepare_payroll_run", ["2026-10-01"])).rejects.toThrow(
      /already approved/,
    );
  });

  it("creates the entries when the Owner marks the run paid, once", async () => {
    const before = await totalBase();
    const payRun = (who: Person) =>
      b.meanwhile(who, (tx) =>
        tx.unsafe(`select ${b.s}.pay_payroll_run($1, '2026-10-30', $2, $3::text::jsonb)`, [
          runId,
          ids.salaries,
          JSON.stringify({ USD: ids.cashUsd, LRD: ids.bankLrd }),
        ]),
      );
    await expect(payRun("accountant")).rejects.toThrow(/Only the Owner can mark payroll paid/);
    const done = await Promise.allSettled([payRun("owner"), payRun("admin")]);
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect(
      await b.rows(
        `select currency, amount_minor from {s}.money_entries where payroll_run_id = $1 order by currency`,
        [runId],
      ),
    ).toEqual([
      { currency: "LRD", amount_minor: "8640000" },
      { currency: "USD", amount_minor: "63200" },
    ]);
    // 63,200 USD cents + 8,640,000 LRD cents at 200 LRD per USD.
    expect(await totalBase()).toBe(before - 63_200 - 43_200);
    expect(await b.value(`select status from {s}.payroll_runs where id = $1`, [runId])).toBe(
      "paid",
    );
  });
});

describe("accounts and categories", () => {
  it("books what was in a new account, also a debt, with the other side on starting balances", async () => {
    const id = await b.call<string>("accountant", "add_money_account", [
      randomUUID(),
      "Overdrawn bank",
      "bank",
      "USD",
      -4_321,
      "2026-06-01",
    ]);
    expect(await balance(id)).toBe(-4_321);
    expect(
      await b.value(
        `select l.debit_minor from {s}.journal_lines l join {s}.journal_entries e on e.id = l.entry_id
         where e.source_id = $1 and l.account_id = $2`,
        [id, await b.account("opening")],
      ),
    ).toBe("4321");
  });

  it("takes any currency, also one without cents", async () => {
    const id = await b.call<string>("accountant", "add_money_account", [
      randomUUID(),
      "Abidjan",
      "bank",
      "XOF",
      600_000,
      "2026-06-01",
      600,
      true,
    ]);
    expect(
      await b.rows(
        `select balance_minor, base_minor from {s}.account_balances where account_id = $1`,
        [id],
      ),
    ).toEqual([{ balance_minor: "600000", base_minor: "100000" }]);
  });

  it("refuses a second account or category with the same name, and Staff", async () => {
    await expect(
      b.call("accountant", "add_money_account", [randomUUID(), " cash box ", "cash", "USD", 0]),
    ).rejects.toThrow(/already an account named/);
    await expect(b.call("accountant", "add_category", ["course FEES", "income"])).rejects.toThrow(
      /already a category/,
    );
    await expect(b.call("staff", "add_category", ["Mine", "cost"])).rejects.toThrow(
      /with your role/,
    );
  });

  it("gives ten new categories ten numbers at the same moment", async () => {
    await Promise.all(
      Array.from({ length: 10 }, (_v, i) =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.add_category($1, 'cost')`, [`Cost ${i}`]),
        ),
      ),
    );
    expect(
      await b.value<number>(
        `select count(distinct code)::int from {s}.chart_accounts where name like 'Cost _'`,
      ),
    ).toBe(10);
  });

  it("hides a category from Staff but keeps its history", async () => {
    await b.call("accountant", "show_category", [ids.rent, false]);
    await expect(
      record("staff", { kind: "out", account: ids.cashUsd, amount: 100, category: ids.rent }),
    ).rejects.toThrow(/Choose a cost category/);
    await b.call("accountant", "show_category", [ids.rent, true]);
  });

  it("takes no entries in a closed account", async () => {
    const id = await b.call<string>("accountant", "add_money_account", [
      randomUUID(),
      "Old box",
      "cash",
      "USD",
      0,
    ]);
    await b.call("accountant", "change_money_account", [id, "Old box", false]);
    await expect(
      record("owner", { kind: "in", account: id, amount: 100, category: ids.sales }),
    ).rejects.toThrow(/Old box is closed/);
  });
});

describe("FIN-07 and FIN-44, who may what", () => {
  it("shows Staff no payroll, no invoices, no balances, and only their own entries", async () => {
    await b.as("staff", async (tx) => {
      for (const table of [
        "employees",
        "pay_components",
        "payroll_runs",
        "payslips",
        "payslip_lines",
        "pay_changes",
        "staff_loans",
        "staff_loan_steps",
        "sales_invoices",
        "sales_lines",
        "sales_payments",
        "allocations",
        "journal_entries",
        "journal_lines",
        "paid_lines",
        "transactions where created_by is distinct from auth.uid()",
        "moved_figures",
      ])
        expect(await tx.unsafe(`select 1 from ${b.s}.${table}`), table).toHaveLength(0);
      expect(
        await tx.unsafe(`select 1 from ${b.s}.money_entries where created_by is distinct from $1`, [
          b.users.staff,
        ]),
      ).toHaveLength(0);
      expect((await tx.unsafe(`select 1 from ${b.s}.money_entries`)).length).toBeGreaterThan(0);
      expect((await tx.unsafe(`select 1 from ${b.s}.money_entry_parts`)).length).toBeGreaterThan(0);
      const balances = await tx.unsafe<Row[]>(`select balance_minor from ${b.s}.account_balances`);
      expect(balances.every((r) => r.balance_minor === null)).toBe(true);
    });
  });

  it("lets the outside accountant read everything and change nothing", async () => {
    await b.as("auditor", async (tx) => {
      for (const table of [
        "money_entries",
        "sales_invoices",
        "sales_payments",
        "journal_lines",
        "paid_lines",
      ])
        expect((await tx.unsafe(`select 1 from ${b.s}.${table} limit 1`)).length, table).toBe(1);
    });
    await expect(
      record("auditor", { kind: "in", account: ids.cashUsd, amount: 100, category: ids.sales }),
    ).rejects.toThrow(/with your role/);
    await expect(move("auditor", ids.cashUsd, ids.mobileUsd, 100)).rejects.toThrow(
      /Only the Owner or Accountant/,
    );
  });

  it("lets nobody write to the tables directly, not even the server", async () => {
    for (const who of ["owner", "accountant", "staff", "auditor"] as const)
      for (const table of [
        "money_entries",
        "money_entry_parts",
        "money_files",
        "sales_invoices",
        "sales_lines",
        "sales_payments",
        "allocations",
        "accounts",
        "chart_accounts",
      ])
        await expect(
          b.as(who, (tx) => tx.unsafe(`delete from ${b.s}.${table}`)),
          `${who} ${table}`,
        ).rejects.toThrow(/permission denied/);
    await expect(
      b.sql.begin(async (tx) => {
        await tx.unsafe("set local role service_role");
        await tx.unsafe(
          `insert into ${b.s}.sales_invoices (contact_id, currency) values ('${ids.customer}', 'USD')`,
        );
      }),
    ).rejects.toThrow(/permission denied/);
  });

  it("keeps the internal functions closed", async () => {
    for (const call of [
      "undo_money(gen_random_uuid(), 'x')",
      "sides_of_sale('[]', 'credit', 1, 'USD', 1, false, null)",
      "price_lines('[]', '2026-10-01', false)",
      "paper_of(gen_random_uuid())",
      "document_data('invoice', gen_random_uuid())",
      "spread_paid(gen_random_uuid(), '2026-10-01', gen_random_uuid(), 1, 1)",
      "spread_again(gen_random_uuid(), '2026-10-01', gen_random_uuid(), 1, 1)",
      "settle_state(gen_random_uuid(), 1, 0)",
      "take_credit(gen_random_uuid(), 1, '2026-10-01')",
      "unsettle(gen_random_uuid(), null, gen_random_uuid())",
      "linked_document('x')",
      "link_seen('x')",
      "leave_paid_message('x', 'cash', null, null)",
      "book_money(gen_random_uuid())",
      "book_sales_invoice(gen_random_uuid())",
      "book('2026-10-01', 'x', gen_random_uuid(), '[]')",
      "next_number('receipt')",
      "number_sales_invoice(gen_random_uuid(), '2026-10-01', 1, false, 'A', 1)",
      "staff_account(null, 'Somebody', 'USD')",
      "book_value('2026-10-01', 'revaluation', 'x', gen_random_uuid(), 'USD', 1)",
      "value_account(gen_random_uuid(), '2026-10-01', 'revaluation')",
      "value_documents('2026-10-01')",
      "after_booking(gen_random_uuid())",
      "device_with('x')",
    ])
      await expect(
        b.as("owner", (tx) => tx.unsafe(`select ${b.s}.${call}`)),
        call,
      ).rejects.toThrow(/permission denied/);
  });

  it("gives non-members nothing", async () => {
    await b.as("outsider", async (tx) => {
      for (const table of ["accounts", "money_entries", "sales_invoices", "chart_accounts"])
        expect(await tx.unsafe(`select 1 from ${b.s}.${table}`)).toHaveLength(0);
    });
    await expect(
      record("outsider", { kind: "in", account: ids.cashUsd, amount: 100, category: ids.sales }),
    ).rejects.toThrow(/with your role/);
  });
});

describe("a closed month (FIN-32)", () => {
  it("takes no entry, no cancelling back into it, and says which month", async () => {
    const id = await record("staff", {
      kind: "out",
      account: ids.cashUsd,
      amount: 100,
      category: ids.rent,
      date: "2026-08-05",
    });
    await b.rows(
      `update {s}.months set state = 'closed', closed_at = now() where month = '2026-08-01'`,
    );
    await expect(
      record("owner", {
        kind: "in",
        account: ids.cashUsd,
        amount: 100,
        category: ids.sales,
        date: "2026-08-31",
      }),
    ).rejects.toThrow(/August 2026 is closed/);
    await b.call("owner", "cancel_money", [id, "Late mistake"]);
    // The correction stands in the open month, today by the clock of the business.
    expect(
      await b.value(
        `select entry_date::text from {s}.journal_entries where source_id = $1 and purpose = 'reversal'`,
        [id],
      ),
    ).toBe("2027-01-15");
    await b.rows(
      `update {s}.months set state = 'open', closed_at = null where month = '2026-08-01'`,
    );
  });
});
