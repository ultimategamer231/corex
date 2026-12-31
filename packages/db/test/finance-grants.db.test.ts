// Grants in Corex Finance: money with a purpose, the donor report and costs that several grants share. FIN-59, FIN-60,
// FIN-61, FIN-64, FIN-111, FIN-112, FIN-113. Every figure was worked out by hand first.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOW, type Person, type Row } from "./finance-helpers.ts";
import { type Ngo, openNgo, usd } from "./finance-ngo.ts";

describe("what a grant means in the books (FIN-64, FIN-111)", () => {
  let n: Ngo;
  beforeAll(async () => {
    n = await openNgo("fin_grants", 20_000);
  }, 120_000);
  afterAll(() => n.close(), 300_000);

  it("counts as income as far as it is spent, and says what waits and what the donor owes", async () => {
    const g = await n.grant("Wells in Bong", 12_000);
    const p = g.project;
    await n.money("in", 5000, { project: p });
    expect(await n.state(g.id)).toEqual({ income: 0, cost: 0, ahead: 5000, owed: 0 });
    const first = await n.money("out", 1200, { project: p });
    expect(await n.state(g.id)).toEqual({ income: 1200, cost: 1200, ahead: 3800, owed: 0 });
    await n.money("out", 4500, { project: p, category: n.training });
    expect(await n.state(g.id)).toEqual({ income: 5700, cost: 5700, ahead: 0, owed: 700 });
    expect(await n.here(g.id)).toBe(-700);
    await n.money("in", 7000, { project: p });
    expect(await n.state(g.id)).toEqual({ income: 5700, cost: 5700, ahead: 6300, owed: 0 });
    // More than the donor agreed to is paid from the own money.
    const last = await n.bill([{ price: 7000, project: p }]);
    expect(await n.state(g.id)).toEqual({ income: 12_000, cost: 12_700, ahead: 0, owed: 0 });
    // On paid basis the bill counts when it is paid, and a grant when it comes.
    expect(await n.state(g.id, "paid")).toMatchObject({ income: 12_000, cost: 5700 });
    expect(await n.here(g.id)).toBe(6300);
    await n.payBill(last, 7000);
    expect(await n.here(g.id)).toBe(-700);
    // A cost that is taken back leaves room for the others.
    await n.call("accountant", "cancel_money", [first, "Paid by somebody else"]);
    expect(await n.state(g.id)).toEqual({ income: 11_500, cost: 11_500, ahead: 500, owed: 0 });
    // The receipt that is taken back: 5,000 came, 11,500 is spent, and the donor still agreed to 12,000.
    const [receipt] = await n.rows<{ id: string }>(
      `select id from {s}.money_entries where kind = 'in' and amount_minor = 700000`,
    );
    await n.call("accountant", "cancel_money", [receipt?.id, "It was for another year"]);
    expect(await n.state(g.id)).toEqual({ income: 11_500, cost: 11_500, ahead: 0, owed: 6500 });
  });

  it("counts a gift at once when that is chosen, and only what came without an agreed amount", async () => {
    const at = await n.grant("Roof of the clinic", null, { counts: "received" });
    await n.money("in", 800, { project: at.project, category: n.donations });
    await n.money("out", 100, { project: at.project });
    expect(await n.state(at.id)).toEqual({ income: 800, cost: 100, ahead: 0, owed: 0 });
    const later = await n.grant("School books", null);
    await n.money("in", 300, { project: later.project, category: n.donations });
    await n.money("out", 450, { project: later.project });
    // 150 of it was paid from the own money.
    expect(await n.state(later.id)).toEqual({ income: 300, cost: 450, ahead: 0, owed: 0 });
  });

  it("follows an amount the donor changed", async () => {
    const g = await n.grant("Pumps", 1000);
    await n.money("out", 1500, { project: g.project });
    expect(await n.state(g.id)).toEqual({ income: 1000, cost: 1500, ahead: 0, owed: 1000 });
    await n.call("accountant", "save_grant", [
      g.id,
      { name: "Pumps", contact: n.donor, amount: usd(1300) },
    ]);
    expect(await n.state(g.id)).toEqual({ income: 1300, cost: 1500, ahead: 0, owed: 1300 });
    // What decides about booked figures stays.
    for (const change of [
      { currency: "LRD" },
      { counts: "received" },
      { income_account: n.donations },
    ])
      await expect(
        n.call("accountant", "save_grant", [
          g.id,
          { name: "Pumps", contact: n.donor, amount: usd(1300), ...change },
        ]),
      ).rejects.toMatchObject({ detail: "booked" });
  });

  it("is finished only when nothing is left and nothing is owed, or the Owner says why", async () => {
    const g = await n.grant("Latrines", 1000);
    await n.money("in", 1000, { project: g.project });
    await n.money("out", 700, { project: g.project });
    const finish = (who: Person, rest: string | null = null, reason: string | null = null) =>
      n.call(who, "finish_grant", [g.id, rest, reason]);
    await expect(finish("accountant")).rejects.toMatchObject({ detail: "left" });
    for (const who of ["accountant", "admin"] as const)
      await expect(finish(who, "keep", "The donor agreed"), who).rejects.toMatchObject({
        detail: "owner",
      });
    await expect(finish("owner", "keep", " ")).rejects.toMatchObject({ detail: "reason" });
    // 100 goes back; not more than what is left; only the Owner.
    const back = (who: Person, amount: number, id = randomUUID()) =>
      n.call(who, "give_grant_back", [
        id,
        { grant: g.id, account: n.bank, amount: usd(amount), date: "2027-01-12" },
      ]);
    await expect(back("accountant", 100)).rejects.toThrow();
    await expect(back("admin", 100)).rejects.toThrow();
    await expect(back("owner", 300.01)).rejects.toMatchObject({ detail: "amount" });
    const twice = randomUUID();
    await Promise.all([back("owner", 100, twice), back("owner", 100, twice)]);
    expect(await n.state(g.id)).toEqual({ income: 700, cost: 700, ahead: 200, owed: 0 });
    expect(await n.here(g.id)).toBe(200);
    await finish("owner", "keep", "The donor lets us keep it");
    expect(await n.state(g.id)).toEqual({ income: 900, cost: 700, ahead: 0, owed: 0 });
    await expect(n.money("out", 1, { project: g.project })).rejects.toMatchObject({
      detail: "project_done",
    });
    await n.call("owner", "reopen_grant", [g.id]);
    expect(await n.state(g.id)).toEqual({ income: 700, cost: 700, ahead: 200, owed: 0 });

    const short = await n.grant("Trees", 500);
    await n.money("out", 400, { project: short.project });
    await expect(n.call("accountant", "finish_grant", [short.id])).rejects.toMatchObject({
      detail: "owed",
    });
    await n.call("owner", "finish_grant", [short.id, "waive", "The donor closed its office"]);
    expect(await n.state(short.id)).toEqual({ income: 0, cost: 400, ahead: 0, owed: 0 });
  });

  it("moves a booked cost to a grant and back with entries of the same day (FIN-113)", async () => {
    const a = await n.grant("Move A", 5000);
    const c = await n.grant("Move B", 5000);
    const put = (kind: string, id: string, p: string | null) =>
      n.call("accountant", "set_place", [kind, id, p, null]);
    const bill = await n.bill([{ price: 60 }, { price: 40, account: n.supplies }]);
    await n.payBill(bill, 30);
    await put("bill", bill, a.project);
    expect(await n.state(a.id)).toEqual({ income: 100, cost: 100, ahead: 0, owed: 100 });
    expect(await n.here(a.id)).toBe(-30);
    await put("bill", bill, c.project);
    expect(await n.state(a.id)).toEqual({ income: 0, cost: 0, ahead: 0, owed: 0 });
    expect(await n.state(c.id)).toEqual({ income: 100, cost: 100, ahead: 0, owed: 100 });
    await n.payBill(bill, 70);
    expect([await n.here(a.id), await n.here(c.id)]).toEqual([0, -100]);
    // A credit note after it was moved goes back where the cost is.
    const note = randomUUID();
    const [line] = await n.rows<{ id: string }>(
      `select id from {s}.bill_lines where bill_id = $1 order by line_no limit 1`,
      [bill],
    );
    await n.call("accountant", "credit_bill", [
      note,
      bill,
      "2027-01-12",
      "CN-1",
      "Too much",
      [{ line: line?.id, amount: usd(10) }],
    ]);
    expect((await n.state(c.id))?.cost).toBe(90);

    const spent = await n.money("out", 250);
    await put("money", spent, a.project);
    expect(await n.state(a.id)).toMatchObject({ income: 250, cost: 250 });
    // Cancelled, everything is as if it had never been.
    await n.call("accountant", "cancel_money", [spent, "Wrong"]);
    expect(await n.state(a.id)).toEqual({ income: 0, cost: 0, ahead: 0, owed: 0 });
    // What is counted for the own money again.
    await put("bill", bill, null);
    expect(await n.state(c.id)).toEqual({ income: 0, cost: 0, ahead: 0, owed: 0 });
    // Not in a closed month.
    const old = await n.money("out", 10, { date: "2026-02-03" });
    await n.rows(`update {s}.months set state = 'closed' where month = '2026-02-01'`);
    await expect(put("money", old, a.project)).rejects.toMatchObject({ detail: "month_closed" });
    await n.rows(`update {s}.months set state = 'open' where month = '2026-02-01'`);
  });

  it("refuses an entry that is equal in total and not for a grant, also by hand", async () => {
    const g = await n.grant("By hand", 100);
    await expect(
      n.book([
        { account: n.bank, debit: 100, grant: g.id },
        { key: "opening", credit: 100 },
      ]),
    ).resolves.toBeTruthy();
    // book() adds what is between them. Written directly, the database refuses it.
    await expect(
      n.sql.begin(async (tx) => {
        const [e] = await tx.unsafe<{ id: string }[]>(
          `insert into ${n.s}.journal_entries (entry_no, entry_date, source_kind, source_id) values (900001, '2027-01-05', 'test', gen_random_uuid()) returning id`,
        );
        await tx.unsafe(
          `insert into ${n.s}.journal_lines (entry_id, line_no, entry_date, account_id, currency, debit_minor, credit_minor, base_debit_minor, base_credit_minor, grant_id)
           values ($1, 1, '2027-01-05', $2, 'USD', 5, 0, 5, 0, $3), ($1, 2, '2027-01-05', $2, 'USD', 0, 5, 0, 5, null)`,
          [e?.id as never, n.bank as never, g.id as never],
        );
      }),
    ).rejects.toThrow("not equal");
  });
});

describe("the donor report (FIN-60)", () => {
  let n: Ngo;
  /** As the accountant: nobody else gets the figures of a donor. */
  const read = <T extends Row = Row>(query: string, values: unknown[] = []) =>
    n.as("accountant", (tx) =>
      tx.unsafe(query.replaceAll("{s}", n.s), values as never[]),
    ) as unknown as Promise<T[]>;
  beforeAll(async () => {
    n = await openNgo("fin_donor", 5000);
  }, 120_000);
  afterAll(() => n.close(), 300_000);

  it("has the figures of the ledger in the currency of the donor, at the two rates that were agreed", async () => {
    await n.call("owner", "use_currency", ["EUR", true]);
    const euros = await n.account2("Euro bank", "EUR");
    const id = randomUUID();
    await n.call("accountant", "save_grant", [
      id,
      {
        name: "Teachers",
        contact: n.donor,
        currency: "EUR",
        amount: usd(10_000),
        starts_on: "2026-12-01",
        rate: 1.1,
        lines: [
          { name: "Supplies", amount: usd(4000), accounts: [n.supplies] },
          { name: "Training", amount: usd(5000), accounts: [n.training] },
          { name: "Office", amount: usd(1000), accounts: [] },
        ],
      },
    ]);
    await n.call("accountant", "save_grant_rate", [id, "2027-01-01", 1.2, false]);
    const project = await n.value(`select id from {s}.projects where grant_id = $1`, [id]);
    await n.money("in", 2000, { project, account: euros, date: "2026-12-03", rate: 1.14 });
    await n.money("in", 1200, { project, date: "2027-01-04" });
    await n.money("out", 110, { project, date: "2026-12-10" }); // 100.00
    await n.money("out", 333.33, { project }); // 277.78
    await n.money("out", 50, { project, account: euros, date: "2027-01-06", rate: 1.15 }); // 50.00, worth 57.50
    await n.bill([{ price: 100.01, project, account: n.training }], "2027-01-08"); // 83.34
    await n.money("out", 60, { project, category: n.rent, date: "2027-01-07" }); // 50.00
    await n.money("out", 999, {}); // not for the grant

    const report = await read(
      `select line_no, name, budget::int, before::int, spent::int, spent_base::int from {s}.donor_report($1, '2027-01-01', '2027-01-31')`,
      [id],
    );
    expect(report).toEqual([
      {
        line_no: 1,
        name: "Supplies",
        budget: 400_000,
        before: 10_000,
        spent: 32_778,
        spent_base: 39_083,
      },
      { line_no: 2, name: "Training", budget: 500_000, before: 0, spent: 8334, spent_base: 10_001 },
      { line_no: 3, name: "Office", budget: 100_000, before: 0, spent: 5000, spent_base: 6000 },
    ]);
    // The same as the ledger, and as the entries behind it.
    const [ledger] = await n.rows(
      `select sum(l.base_debit_minor - l.base_credit_minor)::int as base from {s}.journal_lines l
       join {s}.chart_accounts c on c.id = l.account_id and c.type = 'cost' where l.grant_id = $1 and l.entry_date >= '2027-01-01'`,
      [id],
    );
    expect(ledger?.base).toBe(39_083 + 10_001 + 6000);
    const entries = await read<{ donor: string; total: string }>(
      `select donor, total from {s}.grant_entries($1, '2027-01-01', '2027-01-31')`,
      [id],
    );
    expect(entries.reduce((sum, e) => sum + Number(e.donor), 0)).toBe(32_778 + 8334 + 5000);
    expect(entries.map((e) => Number(e.total))).toEqual([4, 4, 4, 4]);
    const [f] = await read(
      `select came::int, spent::int, came_base::int, spent_base::int from {s}.grant_figures(array[$1]::uuid[])`,
      [id],
    );
    // 2,000.00 and 1,200 at 1.20.
    expect(f).toEqual({
      came: 300_000,
      spent: 56_112,
      came_base: 228_000 + 120_000,
      spent_base: 66_084,
    });
    // A rate that figures of a closed month used stays.
    await n.rows(`select {s}.ensure_month('2026-12-01')`);
    await n.rows(`update {s}.months set state = 'closed' where month = '2026-12-01'`);
    await expect(
      n.call("accountant", "save_grant_rate", [id, "2026-12-05", 1.3, false]),
    ).rejects.toMatchObject({ detail: "month_closed" });
    await n.rows(`update {s}.months set state = 'open' where month = '2026-12-01'`);
  });

  it("shows what is in no line of the budget, and refuses a budget that does not add up", async () => {
    const lines = [{ name: "Supplies", amount: usd(100), accounts: [n.supplies] }];
    const g = await n.grant("Seeds", 100, { lines });
    await n.money("out", 5, { project: g.project, category: n.rent });
    const [row] = await read(
      `select line_no, name, spent::int from {s}.donor_report($1, '2027-01-01', '2027-01-31')`,
      [g.id],
    );
    expect(row).toEqual({ line_no: 0, name: null, spent: 500 });
    for (const wrong of [
      [{ name: "Supplies", amount: usd(99), accounts: [n.supplies] }],
      [
        { name: "A", amount: usd(50), accounts: [n.supplies] },
        { name: "B", amount: usd(50), accounts: [n.supplies] },
      ],
      [
        { name: "A", amount: usd(50), accounts: [] },
        { name: "B", amount: usd(50), accounts: [] },
      ],
      [{ name: "A", amount: usd(100), accounts: [n.grants] }],
      [{ name: " ", amount: usd(100), accounts: [] }],
    ])
      await expect(n.grant("Wrong", 100, { lines: wrong })).rejects.toMatchObject({
        detail: "lines",
      });
  });

  it("shows income that somebody wrote under another category", async () => {
    const g = await n.grant("Benches", 100);
    await n.money("in", 60, { project: g.project });
    await n.money("in", 25, { project: g.project, category: n.donations });
    const [row] = await read(
      `select came::int, other_base::int from {s}.grant_figures(array[$1::uuid])`,
      [g.id],
    );
    expect(row).toEqual({ came: usd(60), other_base: usd(25) });
  });

  it("keeps who changed a budget, and only when it changed", async () => {
    const lines = (a: number) => [
      { name: "Supplies", amount: usd(a), accounts: [n.supplies] },
      { name: "The rest", amount: usd(100 - a), accounts: [] },
    ];
    const g = await n.grant("Desks", 100, { lines: lines(60) });
    const changes = async () =>
      Number(
        await n.value(
          `select count(*) from {s}.audit_events
           where table_name = 'grant_lines' and coalesce(after, before) ->> 'grant_id' = $1`,
          [g.id],
        ),
      );
    const before = await changes();
    expect(before).toBe(2);
    const save = (a: number) =>
      n.call("accountant", "save_grant", [
        g.id,
        { name: "Desks", contact: n.donor, amount: usd(100), lines: lines(a) },
      ]);
    await save(60);
    expect(await changes()).toBe(before);
    await save(70);
    expect(await changes()).toBe(before + 2);
  });

  it("is open to everybody who reads the books, and only the office writes", async () => {
    const g = await n.grant("Who may", 100);
    for (const who of ["owner", "admin", "accountant", "auditor"] as const)
      expect(
        (await n.as(who, (tx) => tx.unsafe(`select id from ${n.s}.grants where id = $1`, [g.id])))
          .length,
        who,
      ).toBe(1);
    for (const who of ["staff", "outsider"] as const)
      expect(await n.as(who, (tx) => tx.unsafe(`select id from ${n.s}.grants`)), who).toEqual([]);
    for (const who of ["staff", "auditor", "outsider"] as const) {
      await expect(
        n.call(who, "save_grant", [g.id, { name: "Mine", amount: 1 }]),
        who,
      ).rejects.toThrow();
      await expect(n.call(who, "finish_grant", [g.id]), who).rejects.toThrow();
      await expect(n.call(who, "save_shared", [randomUUID(), {}]), who).rejects.toThrow();
      await expect(
        n.call(who, "allow_purpose", [randomUUID(), null, 1, "Because"]),
        who,
      ).rejects.toThrow();
    }
    for (const who of ["accountant", "admin"] as const)
      await expect(
        n.call(who, "allow_purpose", [randomUUID(), null, 1, "Because"]),
        who,
      ).rejects.toThrow();
    // A smaller package keeps what is there and takes no new grant.
    await n.rows(`select {s}.set_package('business')`);
    await expect(n.grant("Too much", 100)).rejects.toThrow("not in your package");
    await n.money("out", 7, { project: g.project });
    expect((await n.state(g.id))?.cost).toBe(7);
    await n.rows(`select {s}.set_package('ngo')`);
    await expect(n.call("owner", "set_feature", ["grants", false])).rejects.toThrow("not finished");
  });
});

describe("costs that several grants share (FIN-61)", () => {
  let n: Ngo;
  let parts: { id: string; project: string }[] = [];
  const key = randomUUID();
  const share = (from: string, shares: [string | null, number][], id = key, name = "Office rent") =>
    n.call("accountant", "save_shared", [
      id,
      { name, from, parts: shares.map(([project, x]) => ({ project, share: x })) },
    ]);
  const costs = async () => Promise.all(parts.map(async (g) => (await n.state(g.id))?.cost));
  /** How much of a document each part has: in the ledger, or on paid basis. */
  const split = async (ids: string[], table = "journal_lines") =>
    (
      await n.rows<{ name: string; amount: number }>(
        `select coalesce(p.name, 'own') as name, (sum(l.base_debit_minor - l.base_credit_minor) / 100.0)::float as amount
         from {s}.${table} l join {s}.journal_entries e on e.id = l.entry_id join {s}.chart_accounts c on c.id = l.account_id and c.type = 'cost'
         left join {s}.projects p on p.id = l.project_id where e.source_id = any ($1::uuid[]) group by p.id, p.name order by p.name nulls last`,
        [ids],
      )
    ).map((r) => [r.name, r.amount]);
  beforeAll(async () => {
    n = await openNgo("fin_shared", 9000);
    parts = [
      await n.grant("Share 1", 9000),
      await n.grant("Share 2", 9000),
      await n.grant("Share 3", 9000),
    ];
    await share(
      "2026-01-01",
      parts.map((p) => [p.project, 33.33]),
    );
  }, 120_000);
  afterAll(() => n.close(), 300_000);

  it("divides everything, to the last cent, also a payment in parts", async () => {
    const bill = await n.bill([{ price: 100, project: key }], "2026-12-20");
    expect(await split([bill])).toEqual([
      ["Share 1", 33.34],
      ["Share 2", 33.33],
      ["Share 3", 33.33],
    ]);
    const one = await n.payBill(bill, 50.01, "2026-12-22");
    expect(await split([one], "paid_lines")).toEqual([
      ["Share 1", 16.67],
      ["Share 2", 16.67],
      ["Share 3", 16.67],
    ]);
    const two = await n.payBill(bill, 49.99, "2027-01-11");
    const [paid] = await n.rows(
      `select (sum(base_debit_minor - base_credit_minor) / 100.0)::float as amount, count(*)::int as n from {s}.paid_lines
       where source_line_id in (select id from {s}.bill_lines where bill_id = $1)`,
      [bill],
    );
    expect(paid).toEqual({ amount: 100, n: 6 });
    // Taken back, nothing of it stays.
    await n.call("accountant", "cancel_supplier_payment", [two, "Bounced"]);
    expect(await split([one, two], "paid_lines")).toEqual([
      ["Share 1", 16.67],
      ["Share 2", 16.67],
      ["Share 3", 16.67],
    ]);
    const cent = await n.money("out", 0.01, { project: key, date: "2026-12-29" });
    expect(await split([cent])).toEqual([["Share 1", 0.01]]);
  });

  it("uses the key that was valid on that day, with a part for the own money", async () => {
    const before = await costs();
    await share("2027-01-01", [
      [parts[0]?.project ?? "", 50],
      [parts[1]?.project ?? "", 25],
      [null, 25],
    ]);
    const january = await n.bill([{ price: 10.01, project: key }], "2027-01-08");
    // 5.005, 2.5025, 2.5025: the first one lost most.
    expect(await split([january])).toEqual([
      ["Share 1", 5.01],
      ["Share 2", 2.5],
      ["own", 2.5],
    ]);
    // A bill of December that is written down in January, and a credit note of January for it.
    const december = await n.bill([{ price: 30, project: key }], "2026-12-28");
    expect(await split([december])).toEqual([
      ["Share 1", 10],
      ["Share 2", 10],
      ["Share 3", 10],
    ]);
    const [line] = await n.rows<{ id: string }>(
      `select id from {s}.bill_lines where bill_id = $1`,
      [december],
    );
    const note = randomUUID();
    await n.call("accountant", "credit_bill", [
      note,
      december,
      "2027-01-09",
      "CN-7",
      "Too much",
      [{ line: line?.id, amount: usd(3) }],
    ]);
    expect(await split([note])).toEqual([
      ["Share 1", -1],
      ["Share 2", -1],
      ["Share 3", -1],
    ]);
    expect(await costs()).toEqual([
      Number(((before[0] ?? 0) + 14.01).toFixed(2)),
      Number(((before[1] ?? 0) + 11.5).toFixed(2)),
      Number(((before[2] ?? 0) + 9).toFixed(2)),
    ]);
    // A key that was used cannot become another one; a new day can.
    await expect(
      share("2027-01-01", [
        [parts[0]?.project ?? "", 1],
        [null, 1],
      ]),
    ).rejects.toMatchObject({ detail: "from" });
    await share("2027-02-01", [
      [parts[0]?.project ?? "", 1],
      [null, 1],
    ]);
    await share("2027-02-01", [
      [parts[0]?.project ?? "", 1],
      [null, 2],
    ]);
  });

  it("takes only what makes sense", async () => {
    const [a, , c] = parts.map((p) => p.project);
    const id = randomUUID();
    for (const wrong of [
      [[a, 1]],
      [
        [a, 1],
        [a, 2],
      ],
      [
        [a, 1],
        [null, 0],
      ],
      [
        [a, 1],
        [key, 1],
      ],
      [
        [a, 1],
        [randomUUID(), 1],
      ],
    ] as [string | null, number][][])
      await expect(share("2027-01-01", wrong, id, "Wrong")).rejects.toMatchObject({
        detail: "parts",
      });
    // Income, hours and one project that ends.
    await expect(n.money("in", 5, { project: key })).rejects.toMatchObject({
      detail: "project_shared",
    });
    await share(
      "2027-01-01",
      [
        [c ?? null, 1],
        [null, 1],
      ],
      id,
      "Night guard",
    );
    await expect(n.call("accountant", "finish_project", [c, true])).rejects.toMatchObject({
      detail: "shared",
    });
    await n.call("accountant", "finish_project", [id, true]);
    await n.call("accountant", "finish_project", [c, true]);
    await n.call("accountant", "finish_project", [c, false]);
    // A bill that is paid in part cannot be divided afterwards; one that is not can, and back.
    const bill = await n.bill([{ price: 9 }]);
    const place = (project: string | null) =>
      n.call("accountant", "set_place", ["bill", bill, project, null]);
    await place(key);
    expect(
      await split([
        bill,
        await n.value(`select id from {s}.journal_entries where source_id = $1`, [bill]),
      ]),
    ).toEqual([
      ["Share 1", 4.5],
      ["Share 2", 2.25],
      ["own", 2.25],
    ]);
    await place(c ?? null);
    await n.payBill(bill, 4);
    await expect(place(key)).rejects.toMatchObject({ detail: "project_shared" });
    await place(null);
  });

  it("pays a salary from the grants it belongs to", async () => {
    const who = await n.value(
      `insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency, pay_by, month_hours, project_id)
       values ('Mary', 'Kollie', 'N1', '2026-01-01', $1, 'USD', 'month', null, $2) returning id`,
      [usd(100), key],
    );
    const run = await n.call<string>("accountant", "prepare_payroll_run", ["2026-12-01", {}]);
    await n.call("owner", "approve_payroll_run", [run]);
    expect(await split([run])).toEqual([
      ["Share 1", 33.34],
      ["Share 2", 33.33],
      ["Share 3", 33.33],
    ]);
    await n.call("owner", "pay_payroll_run", [run, "2027-01-02", null, { USD: n.bank }, {}]);
    const net = await n.value(`select id from {s}.money_entries where payroll_run_id = $1`, [run]);
    expect(await split([net], "paid_lines")).toEqual([
      ["Share 1", 33.34],
      ["Share 2", 33.33],
      ["Share 3", 33.33],
    ]);
    await n.rows(`update {s}.employees set status = 'inactive' where id = $1`, [who]);
  });
});

describe("money with a purpose (FIN-59)", () => {
  let n: Ngo;
  let gift = { id: "", project: "" };
  const refused = { detail: "purpose" };
  beforeAll(async () => {
    n = await openNgo("fin_purpose", 1000);
    gift = await n.grant("Books for the school", null);
    await n.money("in", 500, { project: gift.project, category: n.donations });
  }, 120_000);
  afterAll(() => n.close(), 300_000);
  const spend = (who: Person, amount: number, o: Row = {}, id = randomUUID()) =>
    n.call<string>(who, "spend", [
      id,
      {
        what: "money",
        kind: "out",
        date: "2027-01-08",
        account: n.bank,
        amount: usd(amount),
        parts: [{ account: n.rent, amount: usd(amount) }],
        ...o,
      },
    ]);

  it("warns before it is spent on something else, whoever tries, also in parts", async () => {
    for (const who of ["staff", "accountant", "admin", "owner"] as const) {
      await expect(n.money("out", 1000.01, { who, category: n.rent }), who).rejects.toMatchObject(
        refused,
      );
      await expect(spend(who, 1200), who).rejects.toMatchObject({
        ...refused,
        hint: JSON.stringify({ need: usd(200), grant: null })
          .replaceAll(":", ": ")
          .replaceAll(",", ", "),
      });
    }
    await n.money("out", 600, { category: n.rent, who: "staff" });
    await n.money("out", 300, { category: n.rent, who: "staff" });
    await expect(n.money("out", 100.01, { category: n.rent, who: "staff2" })).rejects.toMatchObject(
      refused,
    );
    // A bill is written down as always; paying it with this money is refused.
    const bill = await n.bill([{ price: 150 }]);
    await expect(n.payBill(bill, 150)).rejects.toMatchObject(refused);
    await n.payBill(bill, 100);
    // For its own purpose it is there.
    await n.money("out", 200, { project: gift.project, who: "staff" });
    expect(await n.here(gift.id)).toBe(300);
    await expect(n.money("out", 0.01, { who: "staff" })).rejects.toMatchObject(refused);
  });

  it("lets the Owner decide with a reason, and only for as long as it takes", async () => {
    await expect(spend("accountant", 50, { purpose_reason: "It is urgent" })).rejects.toThrow();
    await expect(spend("owner", 50, { purpose_reason: "x" })).rejects.toMatchObject(refused);
    expect(
      await spend("owner", 50, {
        purpose_reason: "Rent is due, the donation of May comes on Monday",
      }),
    ).toBe("booked");
    expect(
      await n.rows(
        `select base_minor::int as minor, made_name, state, reason from {s}.purpose_uses`,
      ),
    ).toEqual([
      {
        minor: 5000,
        made_name: "owner",
        state: "open",
        reason: "Rent is due, the donation of May comes on Monday",
      },
    ]);
    // Exactly that much and no more.
    await expect(n.money("out", 0.01, { who: "staff" })).rejects.toMatchObject(refused);
    // The gift itself is still paid for, although not all of its money is there.
    await n.money("out", 10, { project: gift.project });
    // Allowed before, for a way that cannot ask: 30 more.
    await n.call("owner", "allow_purpose", [randomUUID(), null, usd(30), "Salary of the guard"]);
    await n.money("out", 30, { who: "staff" });
    await expect(n.money("out", 1, { who: "staff" })).rejects.toMatchObject(refused);
    // There is enough again: the permission is used up.
    await n.money("in", 100, { category: n.donations });
    await n.money("out", 5);
    expect(await n.rows(`select 1 from {s}.purpose_uses where state = 'open'`)).toEqual([]);
    // 1,500 + 100 came; 290 of the gift are left and 15 of the own money.
    await expect(n.money("out", 15.01)).rejects.toMatchObject(refused);
  });

  it("holds when two people spend the last of the own money at the same moment", async () => {
    const both = await Promise.allSettled(
      ["staff", "staff2"].map((who) =>
        n.meanwhile(who as Person, (tx) =>
          tx.unsafe(`select ${n.s}.record_money($1, 'out', '2027-01-09', $2, 1500, $3)`, [
            randomUUID(),
            n.bank,
            [{ account: n.rent, amount: 1500 }] as never,
          ]),
        ),
      ),
    );
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("keeps the own account of a grant for that grant, also against a transfer", async () => {
    const own = await n.account2("Account of the clinic");
    const g = await n.grant("Clinic", 1000, { account: own });
    await expect(n.grant("Another", 1000, { account: own })).rejects.toMatchObject({
      detail: "account",
    });
    await n.money("in", 400, { project: g.project, account: own });
    await expect(n.transfer(own, n.bank, 100, "staff")).rejects.toThrow();
    await expect(n.transfer(own, n.bank, 100)).rejects.toMatchObject(refused);
    await expect(n.money("out", 20, { account: own })).rejects.toMatchObject(refused);
    await n.money("out", 150, { project: g.project, account: own });
    // Paid from the main bank first, so 60 may go back to it, and not 61.
    await n.money("in", 60, { category: n.donations });
    await n.money("out", 60, { project: g.project });
    await expect(n.transfer(own, n.bank, 61)).rejects.toMatchObject(refused);
    await n.transfer(own, n.bank, 60);
    const move = randomUUID();
    expect(
      await n.call("owner", "spend", [
        move,
        {
          what: "transfer",
          date: "2027-01-09",
          account: own,
          to_account: n.bank,
          amount: usd(25),
          purpose_reason: "Back on Friday",
        },
      ]),
    ).toBe("booked");
    expect(
      await n.rows(
        `select grant_id, base_minor::int as minor from {s}.purpose_uses where state = 'open'`,
      ),
    ).toEqual([{ grant_id: g.id, minor: 2500 }]);
    await n.transfer(n.bank, own, 25);
    expect(await n.rows(`select 1 from {s}.purpose_uses where state = 'open'`)).toEqual([]);
  });

  it("cannot be tricked by moving a cost, or by income that was never there", async () => {
    const t = await openNgo("fin_trick", 100);
    const g = await t.grant("Well", 1000);
    await t.money("in", 1000, { project: g.project });
    const place = (kind: string, id: string, project: string | null = null) =>
      t.call("accountant", "set_place", [kind, id, project, null]);
    const check = async () =>
      (
        await t.rows(
          `select state, about from {s}.closing_check('2026-12-01') where what = 'purpose'`,
        )
      )[0];
    // 1. Spent for the grant, and then it was not for the grant.
    const spent = await t.money("out", 300, { project: g.project });
    await expect(place("money", spent)).rejects.toMatchObject({ detail: "purpose" });
    const bill = await t.bill([{ price: 250, project: g.project }]);
    await t.payBill(bill, 250);
    await expect(place("bill", bill)).rejects.toMatchObject({ detail: "purpose" });
    // As much as the own money is, it may.
    const small = await t.money("out", 100, { project: g.project });
    await place("money", small);
    await place("money", small, g.project);
    expect(await check()).toBeUndefined();
    await t.call("owner", "allow_purpose", [randomUUID(), null, usd(200), "The donor knows"]);
    await place("money", spent);
    await expect(place("money", small)).rejects.toMatchObject({ detail: "purpose" });
    expect(await check()).toEqual({ state: "info", about: { count: 1, short: 0 } });
    // 2. Income that is written down, used and cancelled. The books take it, and say what is missing.
    const never = await t.money("in", 500, { category: t.donations });
    await t.money("out", 300, { category: t.rent });
    await t.call("accountant", "cancel_money", [never, "It never came"]);
    expect(await check()).toEqual({ state: "open", about: { count: 0, short: usd(500) } });
    const [work] = await t.as("owner", (tx) =>
      tx.unsafe(`select (${t.s}.waiting_work() -> 'grants' ->> 'short')::int as short`),
    );
    expect(work).toEqual({ short: usd(500) });
    await expect(t.money("out", 1, { category: t.rent })).rejects.toMatchObject({
      detail: "purpose",
    });
    await t.close();
  }, 120_000);

  it("stops nothing while there is no such money, or the part is not used", async () => {
    await n.rows(`select {s}.set_package('business')`);
    await n.money("out", 30, { who: "staff" });
    await n.rows(`select {s}.set_package('ngo')`);
    expect(NOW).toContain("2027-01-15");
  });

  it("lets work without internet wait for a person", async () => {
    const secret = "g".repeat(40);
    await n.call("owner", "add_device", [randomUUID(), "Tablet", secret]);
    const id = randomUUID();
    const answer = await n.as("staff", async (tx) => {
      const [row] = await tx.unsafe(
        `select ${n.s}.receive_device_work($1, $2, 1, 'money', $3, '2027-01-15 09:00+00', '0', '2027-01-15 14:20+00') as v`,
        [
          secret,
          id,
          {
            kind: "out",
            date: "2027-01-15",
            account: n.bank,
            amount: usd(500),
            parts: [{ account: n.rent, amount: usd(500) }],
          },
        ] as never[],
      );
      return row?.v as Row;
    });
    expect(answer.state).toBe("waiting");
    expect(String(answer.problem)).toContain("Books for the school");
    expect(await n.rows(`select 1 from {s}.money_entries where id = $1`, [id])).toEqual([]);
  });
});
