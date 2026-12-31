// Projects, branches and hours in Corex Finance: a label that never changes a total, and hours that are paid once
// and billed once. FIN-53, FIN-57, FIN-102, FIN-103, FIN-104. Worked out by hand first.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Business, NOW, openBusiness, type Person, type Row } from "./finance-helpers.ts";

let b: Business;
let bank = "";
let sales = "";
let rent = "";
let fuel = "";
let customer = "";
let supplier = "";
const [road, school, old] = [randomUUID(), randomUUID(), randomUUID()];
const [paynesville, workshop, office] = [randomUUID(), randomUUID(), randomUUID()];
const usd = (n: number) => Math.round(n * 100);
const SECRET = "h".repeat(40);

const one = async <T extends Row = Row>(query: string, params: unknown[] = []) =>
  (await b.rows<T>(query, params))[0] as T;
const line = (price: number, o: Row = {}) => ({
  description: "Work",
  quantity: 1,
  price: usd(price),
  ...o,
});
async function invoice(lines: Row[], date = "2027-01-05") {
  const id = randomUUID();
  await b.call("accountant", "save_sales_invoice", [
    id,
    customer,
    "USD",
    null,
    null,
    lines,
    { date },
  ]);
  await b.call("accountant", "issue_sales_invoice", [id, date]);
  return id;
}
async function bill(lines: Row[], date = "2027-01-05") {
  const id = randomUUID();
  await b.call("accountant", "save_bill", [
    id,
    { contact: supplier, currency: "USD", date, lines },
  ]);
  await b.call("accountant", "book_bill", [id, true]);
  return id;
}
const pay = (invoiceId: string, amount: number, date = "2027-01-10") => {
  const id = randomUUID();
  return b
    .call("accountant", "receive_customer_money", [
      id,
      customer,
      usd(amount),
      "bank",
      bank,
      date,
      [{ invoice: invoiceId, amount: usd(amount) }],
    ])
    .then(() => id);
};
const spend = async (parts: Row[], o: { who?: Person; date?: string; id?: string } = {}) => {
  const id = o.id ?? randomUUID();
  const total = parts.reduce((n, p) => n + Number(p.amount), 0);
  await b.call(o.who ?? "accountant", "record_money", [
    id,
    "out",
    o.date ?? "2027-01-06",
    bank,
    total,
    parts,
  ]);
  return id;
};
/** What the documents come to, by label: `road 300`. Income less costs, in the main currency. */
const places = async (ids: string[], by: "project" | "branch" = "project", basis = "billed") =>
  Object.fromEntries(
    (
      await b.rows<{ name: string; amount: number }>(
        `select coalesce(p.name, x.name, '-') as name, (sum(case l.type when 'income' then l.amount else -l.amount end) / 100.0)::float as amount
         from {s}.place_lines('2026-01-01', '2028-12-31', $2) l
         join {s}.journal_entries e on e.id = l.entry_id
         left join {s}.projects p on $3 = 'project' and p.id = l.project_id
         left join {s}.branches x on $3 = 'branch' and x.id = l.branch_id
         where e.source_id = any ($1::uuid[]) group by 1 having sum(l.amount) <> 0`,
        [ids, basis, by],
      )
    ).map((r) => [r.name, r.amount]),
  );
/** Income less costs of everything, and the same added up from its parts. */
async function whole(from = "2026-01-01", to = "2028-12-31") {
  for (const basis of ["billed", "paid"])
    for (const by of ["project", "branch"]) {
      const row = await one<{ all: string; parts: string }>(
        `select (select coalesce(sum(case c.type when 'income' then x.amount else -x.amount end), 0) from {s}.profit_and_loss($1, $2, $3) x
             join {s}.chart_accounts c on c.id = x.account_id) as all,
           (select coalesce(sum(case c.type when 'income' then x.amount else -x.amount end), 0) from {s}.profit_by_place($1, $2, $3, $4) x
             join {s}.chart_accounts c on c.id = x.account_id) as parts`,
        [from, to, basis, by],
      );
      expect(row.parts, `${basis} by ${by}`).toBe(row.all);
    }
}
const project = (id: string, name: string, o: Row = {}) =>
  b.call("accountant", "save_project", [
    id,
    { name, contact: customer, hour_currency: "USD", hour_price: usd(30), ...o },
  ]);
const place = (
  kind: string,
  id: string,
  p: string | null,
  x: string | null,
  who: Person = "accountant",
) => b.call(who, "set_place", [kind, id, p, x]);

let count = 0;
const employee = async (salary: number, o: Row = {}) => {
  count += 1;
  const v: Row = { pay_by: "month", start_date: "2026-01-01", ...o };
  return b.value(
    `insert into {s}.employees (first_name, last_name, employee_number, start_date, end_date, base_salary_minor, currency, pay_by, hourly_from,
       month_hours, branch_id, user_id)
     values ('Person', $1, $2, $3, $4, $5, 'USD', $6, $7, $8, $9, $10) returning id`,
    [
      `Number ${count}`,
      `H${count}`,
      v.start_date,
      v.end_date ?? null,
      usd(salary),
      v.pay_by,
      v.hourly_from ?? null,
      v.month_hours ?? null,
      v.branch_id ?? null,
      v.user_id ?? null,
    ],
  );
};
const alone = () =>
  b.rows(`update {s}.employees set status = 'inactive', user_id = null where status = 'active'`);
const worked = async (
  who: Person,
  p: Row,
  o: { id?: string; meanwhile?: boolean } = {},
): Promise<string> => {
  const id = o.id ?? randomUUID();
  const full = { date: "2027-01-05", minutes: 480, ...p };
  const run = o.meanwhile ? b.meanwhile : b.as;
  await run(who, (tx) =>
    tx.unsafe(`select ${b.s}.save_hours($1, $2::text::jsonb)`, [id, JSON.stringify(full)]),
  );
  return id;
};
const hour = (id: string) =>
  one(
    `select state, minutes, answer, payslip_id, invoice_id, request, project_id, billable from {s}.hours where id = $1`,
    [id],
  );
const prepare = (month: string) =>
  b.call<string>("accountant", "prepare_payroll_run", [`${month}-01`, {}]);
const month = async (m: string) => {
  const run = await prepare(m);
  await b.call("owner", "approve_payroll_run", [run]);
  return run;
};
const slip = (run: string, who: string) =>
  one<{ id: string; gross: number; minutes: number | null }>(
    `select id, (gross_minor / 100.0)::float as gross, minutes from {s}.payslips where payroll_run_id = $1 and employee_id = $2`,
    [run, who],
  );
const billHours = (hours: string[], o: Row = {}, id = randomUUID(), who: Person = "accountant") =>
  b
    .meanwhile(who, (tx) =>
      tx.unsafe(`select ${b.s}.bill_hours($1, $2::text::jsonb)`, [
        id,
        JSON.stringify({ project: road, hours, ...o }),
      ]),
    )
    .then(() => id);

beforeAll(async () => {
  b = await openBusiness("t_fin_projects");
  bank = randomUUID();
  await b.call("owner", "add_money_account", [
    bank,
    "Bank",
    "bank",
    "USD",
    usd(50_000),
    "2026-01-01",
  ]);
  sales = await b.account("sales");
  rent = await b.call("owner", "add_category", ["Rent of machines", "cost"]);
  fuel = await b.call("owner", "add_category", ["Diesel", "cost"]);
  customer = await b.value(
    `insert into {s}.counterparties (name, type) values ('Ministry', 'customer') returning id`,
  );
  supplier = await b.value(
    `insert into {s}.counterparties (name, type) values ('Machines', 'vendor') returning id`,
  );
  await b.call("accountant", "save_branch", [paynesville, { kind: "branch", name: "Paynesville" }]);
  await b.call("accountant", "save_branch", [
    workshop,
    { kind: "department", name: "Workshop", parent: paynesville },
  ]);
  await b.call("accountant", "save_branch", [office, { kind: "department", name: "Office" }]);
  await project(road, "Road");
  await project(school, "School", { code: "SCH-1" });
  await project(old, "Old");
}, 60_000);
afterAll(async () => {
  await whole();
  await b.close();
});

describe("FIN-53 a label on every line", () => {
  it("shares an invoice, what is paid of it and a credit note over its projects", async () => {
    const id = await invoice([
      line(300, { project: road, branch: workshop }),
      line(200, { project: school }),
      line(100),
    ]);
    expect(await places([id])).toEqual({ Road: 300, School: 200, "-": 100 });
    expect(await places([id], "branch")).toEqual({ Workshop: 300, "-": 300 });
    // 240 of 600 is paid: 40% of each line.
    const money = await pay(id, 240);
    expect(await places([money], "project", "paid")).toEqual({ Road: 120, School: 80, "-": 40 });
    const [first] = await b.rows(
      `select id from {s}.sales_lines where invoice_id = $1 order by line_no`,
      [id],
    );
    const credit = randomUUID();
    await b.call("accountant", "credit_invoice", [
      credit,
      id,
      "2027-01-11",
      "Cheaper",
      [{ line: first?.id, amount: usd(50) }],
    ]);
    expect(await places([id, credit])).toEqual({ Road: 250, School: 200, "-": 100 });
    // What came in stays where it is; with the rest, every line has what it came to.
    expect(await places([money, credit], "project", "paid")).toEqual({
      Road: 120,
      School: 80,
      "-": 40,
    });
    const rest = await pay(id, 310);
    expect(await places([money, credit, rest], "project", "paid")).toEqual({
      Road: 250,
      School: 200,
      "-": 100,
    });
    await whole();
  });

  it("keeps the label of a draft that is worked out again, and drops one that was taken off", async () => {
    const id = randomUUID();
    const save = (l: Row) =>
      b.call("accountant", "save_sales_invoice", [id, customer, "USD", null, null, [l], {}]);
    await save(line(10, { project: road, branch: office }));
    await save(line(12, { project: null, branch: office }));
    await b.call("accountant", "issue_sales_invoice", [id, "2027-01-05"]);
    expect(await places([id])).toEqual({ "-": 12 });
    expect(await places([id], "branch")).toEqual({ Office: 12 });
  });

  it("shares bills and money by hand, and puts the tax in no project", async () => {
    const tax = randomUUID();
    await b.call("owner", "save_tax", [tax, "GST", 10, null, true, 50]);
    // Half of the tax of 10 may not be claimed back: it is a cost of the project.
    const cost = await bill([
      line(100, { account: rent, project: road, branch: workshop, tax }),
      line(40, { account: fuel, branch: paynesville }),
    ]);
    expect(await places([cost])).toEqual({ Road: -105, "-": -40 });
    expect(await places([cost], "branch")).toEqual({ Workshop: -105, Paynesville: -40 });
    const entry = await spend([
      { account: fuel, amount: usd(30), project: road },
      { account: fuel, amount: usd(20), project: school, branch: office },
    ]);
    expect(await places([entry])).toEqual({ Road: -30, School: -20 });
    // Nothing but income and costs has a label.
    expect(
      await b.rows(
        `select 1 from {s}.journal_lines l join {s}.chart_accounts c on c.id = l.account_id
         where c.type not in ('income', 'cost') and (l.project_id is not null or l.branch_id is not null)`,
      ),
    ).toEqual([]);
    await whole();
  });

  it("adds the departments to their branch when somebody opens the figure", async () => {
    const total = async (by: string, id: string | null) =>
      Number(
        await b.value(
          `select coalesce(sum(amount), 0) from {s}.entries_of_place($1, $2, null, '2026-01-01', '2028-12-31', 'billed')`,
          [by, id],
        ),
      );
    const of = async (id: string | null) =>
      Number(
        await b.value(
          `select coalesce(sum(case c.type when 'income' then x.amount else -x.amount end), 0)
           from {s}.profit_by_place('2026-01-01', '2028-12-31', 'billed', 'branch') x
           join {s}.chart_accounts c on c.id = x.account_id where x.place_id is not distinct from $1`,
          [id],
        ),
      );
    expect(await total("branch", paynesville)).toBe((await of(paynesville)) + (await of(workshop)));
    expect(await total("branch", null)).toBe(await of(null));
    expect(
      (await total("branch", paynesville)) +
        (await total("branch", office)) +
        (await total("branch", null)),
    ).toBe(
      (await total("project", road)) +
        (await total("project", school)) +
        (await total("project", old)) +
        (await total("project", null)),
    );
  });

  it("puts a finished project and unknown ones out of the way", async () => {
    await b.call("accountant", "finish_project", [old, true]);
    await expect(spend([{ account: fuel, amount: 100, project: old }])).rejects.toThrow(
      'The project "Old" is finished',
    );
    await expect(
      spend([{ account: fuel, amount: 100, project: randomUUID() }]),
    ).rejects.toMatchObject({ code: "23503" });
    await b.call("accountant", "finish_project", [old, false]);
    expect(await places([await spend([{ account: fuel, amount: 100, project: old }])])).toEqual({
      Old: -1,
    });
  });

  it("leaves the label out when the part is not in use, so nothing that repeats stops", async () => {
    await b.call("owner", "set_feature", ["projects", false]);
    const id = await spend([{ account: fuel, amount: 100, project: road, branch: office }]);
    await b.call("owner", "set_feature", ["projects", true]);
    expect(await places([id])).toEqual({ "-": -1 });
    expect(await places([id], "branch")).toEqual({ Office: -1 });
  });

  it("puts the days of a shop on its branch", async () => {
    const send = () =>
      b.sql.unsafe<{ v: { id: string } }[]>(`select ${b.s}.receive_day($1::text::jsonb) as v`, [
        JSON.stringify({
          version: 1,
          system: "pos",
          shop: "red-light",
          shop_name: "Red Light",
          day: "2027-01-08",
          revision: 1,
          currency: "USD",
          sales: [{ group: "Rice", net_minor: 5_000, tax_code: null, tax_minor: 0 }],
          received: [{ way: "cash", name: "Till", amount_minor: 5_000 }],
          rounding_minor: 0,
          cash_difference_minor: 0,
          cost_of_goods_minor: 0,
        }),
      ]);
    const [day] = await send();
    const shop = await b.value(`select id from {s}.day_shops where shop = 'red-light'`);
    await b.call("accountant", "set_shop_branch", [shop, paynesville]);
    await b.call("accountant", "place_day_names", [
      shop,
      [
        { kind: "group", code: "Rice", account: sales },
        { kind: "way", code: "cash:Till", account: bank },
      ],
      false,
    ]);
    expect(await b.value(`select status from {s}.day_totals where id = $1`, [day?.v.id])).toBe(
      "booked",
    );
    expect(await places([day?.v.id ?? ""], "branch")).toMatchObject({
      Paynesville: expect.any(Number) as number,
    });
    expect(Object.keys(await places([day?.v.id ?? ""], "branch"))).toEqual(["Paynesville"]);
  });
});

describe("FIN-102 the label is chosen again", () => {
  it("moves an invoice with its payment and credit note, and changes no amount", async () => {
    const id = await invoice([line(100, { project: road }), line(100)]);
    const money = await pay(id, 100);
    const before = await b.rows(
      `select entry_id, line_no, account_id, base_debit_minor, base_credit_minor, memo from {s}.journal_lines order by 1, 2`,
    );
    await place("invoice", id, school, office);
    expect(await places([id])).toEqual({ School: 200 });
    expect(await places([money], "project", "paid")).toEqual({ School: 100 });
    expect(await places([id], "branch")).toEqual({ Office: 200 });
    expect(
      await b.rows(
        `select entry_id, line_no, account_id, base_debit_minor, base_credit_minor, memo from {s}.journal_lines order by 1, 2`,
      ),
    ).toEqual(before);
    // The rest that is paid later follows, and so does a payment that is taken back.
    const rest = await pay(id, 100);
    expect(await places([rest], "project", "paid")).toEqual({ School: 100 });
    await b.call("accountant", "cancel_sales_payment", [money, "Bounced"]);
    expect(await places([money, rest], "project", "paid")).toEqual({ School: 100 });
    expect(
      await b.rows(
        `select project_id, branch_id, was, made_name from {s}.place_changes where document_id = $1`,
        [id],
      ),
    ).toEqual([
      {
        project_id: school,
        branch_id: office,
        was: expect.arrayContaining([
          { project: road, branch: null },
          { project: null, branch: null },
        ]) as unknown,
        made_name: "accountant",
      },
    ]);
    // The same choice again is no change.
    await place("invoice", id, school, office);
    expect(
      await b.value(`select count(*)::int from {s}.place_changes where document_id = $1`, [id]),
    ).toBe(1);
  });

  it("moves a bill and money that went out", async () => {
    const cost = await bill([line(70, { account: rent })]);
    await place("bill", cost, road, null);
    expect(await places([cost])).toEqual({ Road: -70 });
    const entry = await spend([{ account: fuel, amount: usd(9) }]);
    await place("money", entry, road, workshop);
    expect(await places([entry], "branch")).toEqual({ Workshop: -9 });
    // Taken back afterwards, nothing is left anywhere.
    await b.call("accountant", "cancel_money", [entry, "Twice"]);
    expect(await places([entry])).toEqual({});
    await expect(place("money", entry, school, null)).rejects.toThrow("This is cancelled.");
  });

  it("is refused in a closed month, for money that settles something, and to staff", async () => {
    const id = await invoice([line(50, { project: road })], "2026-02-10");
    const money = await pay(id, 50);
    await expect(place("money", money, road, null)).rejects.toThrow(
      "no project or branch of its own",
    );
    await b.rows(`update {s}.months set state = 'closed' where month = '2026-02-01'`);
    await expect(place("invoice", id, school, null)).rejects.toMatchObject({
      detail: "month_closed",
    });
    await b.rows(`update {s}.months set state = 'open' where month = '2026-02-01'`);
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(place("invoice", id, school, null, who), who).rejects.toMatchObject({
        code: "42501",
      });
    expect(await places([id])).toEqual({ Road: 50 });
  });

  it("changes nothing else in the ledger, whoever asks", async () => {
    const [l] = await b.rows(
      `select entry_id, line_no from {s}.journal_lines where project_id is not null limit 1`,
    );
    const at = [l?.entry_id, l?.line_no];
    await expect(
      b.rows(
        `update {s}.journal_lines set project_id = null where entry_id = $1 and line_no = $2`,
        at,
      ),
    ).rejects.toThrow("never changes");
    await expect(
      b.sql.begin(async (tx) => {
        await tx.unsafe(`select set_config('corex.new_place', 'on', true)`);
        await tx.unsafe(
          `update ${b.s}.journal_lines set memo = 'x' where entry_id = $1 and line_no = $2`,
          at as never[],
        );
      }),
    ).rejects.toThrow("never changes");
    // A signed-in person cannot reach the lines at all, also with the setting.
    for (const table of [
      "journal_lines",
      "paid_lines",
      "sales_lines",
      "money_entry_parts",
      "hours",
      "projects",
    ])
      await expect(
        b.as("owner", async (tx) => {
          await tx.unsafe(`select set_config('corex.new_place', 'on', true)`);
          await tx.unsafe(
            `update ${b.s}.${table} set project_id = null where true`.replace(
              "projects set project_id",
              "projects set branch_id",
            ),
          );
        }),
        table,
      ).rejects.toMatchObject({ code: "42501" });
  });

  it("keeps a cost that is spread on its projects, to the cent", async () => {
    const cost = await bill([
      line(100.01, { account: rent, project: road }),
      line(50, { account: rent, project: school, branch: office }),
    ]);
    const spread = randomUUID();
    await b.call("accountant", "spread_cost", [
      spread,
      {
        name: "Insurance",
        source_kind: "bill",
        source_id: cost,
        account: rent,
        amount: usd(150.01),
        first_month: "2027-01-01",
        months: 3,
      },
    ]);
    // 50.01 of the first month, shared as 100.01 to 50.
    expect(await places([cost, spread])).toEqual({ Road: -33.34, School: -16.67 });
    // The bill goes to another project: the months that were booked and those to come go with it.
    await place("bill", cost, school, null);
    expect(await places([cost, spread])).toEqual({ School: -50.01 });
    await b.setClock("2027-03-02 10:00+00");
    await b.call("accountant", "run_spreads", []);
    expect(await places([cost, spread])).toEqual({ School: -150.01 });
    await b.setClock(NOW);
  });
});

describe("FIN-103 what people cost", () => {
  it("stands on the branch of each person and on the projects of their hours", async () => {
    await alone();
    const share = randomUUID();
    await b.call("accountant", "save_pay_rule", [
      share,
      {
        name: "Social security",
        authority: "Office",
        kind: "share",
        owed: "social_security_due",
        from: "2026-01-01",
        currency: "USD",
        employee: 4,
        employer: 6,
        due_day: 10,
      },
    ]);
    // 800 a month for 160 hours, 40 of them for the road and 20 for the school.
    const mechanic = await employee(800, { month_hours: 160, branch_id: workshop });
    const clerk = await employee(500, { branch_id: office });
    // 5 an hour: 30 hours for the road and 10 for nothing in particular.
    const driver = await employee(5, { pay_by: "hour", hourly_from: "2026-11-01" });
    const hours = async (who: string, minutes: number, p: string | null, day: string) =>
      worked("accountant", { employee: who, minutes, project: p, date: day });
    for (const day of ["02", "03", "04", "05"]) await hours(mechanic, 600, road, `2026-11-${day}`);
    await hours(mechanic, 600, school, "2026-11-06");
    await hours(mechanic, 600, school, "2026-11-07");
    await hours(clerk, 600, road, "2026-11-06");
    for (const day of ["02", "03", "04"]) await hours(driver, 600, road, `2026-11-${day}`);
    await hours(driver, 600, null, "2026-11-05");
    const run = await month("2026-11");
    expect(await slip(run, driver)).toMatchObject({ gross: 200, minutes: 2_400 });
    expect(await slip(run, clerk)).toMatchObject({ gross: 500, minutes: null });
    // Salaries and the part of the employer (6%): road 200 + 150, school 100, the rest 500 + 500 + 50.
    expect(await places([run])).toEqual({ Road: -371, School: -106, "-": -1_113 });
    expect(await places([run], "branch")).toEqual({ Workshop: -848, Office: -530, "-": -212 });
    // 1,500 less 60 for social security is paid to them: 1,440 over 350, 100 and 1,050.
    await b.call("owner", "pay_payroll_run", [run, "2026-12-01", null, { USD: bank }, {}]);
    const net = await b.value(`select id from {s}.money_entries where payroll_run_id = $1`, [run]);
    expect(await places([net], "project", "paid")).toEqual({
      Road: -336,
      School: -96,
      "-": -1_008,
    });
    expect(await places([net], "branch", "paid")).toEqual({
      Workshop: -768,
      Office: -480,
      "-": -192,
    });
    // Half of the 150 for the office, from both sides.
    const [due] = await b.rows(
      `select id, amount_minor::int as amount from {s}.payroll_dues where run_id = $1 and kind <> 'net' and status = 'open'`,
      [run],
    );
    expect(due?.amount).toBe(usd(150));
    const half = randomUUID();
    await b.call("accountant", "pay_payroll_dues", [
      half,
      [{ due: due?.id, amount: usd(75) }],
      bank,
      usd(75),
      "2026-12-01",
      "FT",
    ]);
    expect(await places([half], "project", "paid")).toEqual({
      Road: -17.5,
      School: -5,
      "-": -52.5,
    });
    await whole();
    for (const paid of [half, net]) {
      await b.call("accountant", "cancel_money", [paid, "Wrong account"]);
      expect(await places([paid], "project", "paid")).toEqual({});
    }
    // Taken back, the cost and the hours are free again.
    await b.call("owner", "reopen_payroll_run", [run, "One day is missing"]);
    expect(await places([run])).toEqual({});
    expect(await b.value(`select count(*)::int from {s}.hours where payslip_id is not null`)).toBe(
      0,
    );
    await b.rows(`update {s}.pay_rules set active = false where id = $1`, [share]);
  });
});

describe("FIN-57 hours are paid once and billed once", () => {
  it("pays each hour in one payroll, and a late one in the next", async () => {
    await alone();
    const who = await employee(6, { pay_by: "hour", hourly_from: "2026-12-01" });
    const before = await worked("accountant", { employee: who, date: "2026-11-30", minutes: 60 });
    const first = await worked("accountant", { employee: who, date: "2026-12-01", minutes: 450 });
    const december = await prepare("2026-12");
    expect(await slip(december, who)).toMatchObject({ gross: 45, minutes: 450 });
    await b.call("owner", "approve_payroll_run", [december]);
    expect(await hour(first)).toMatchObject({ payslip_id: (await slip(december, who)).id });
    // Written down after December was approved.
    const late = await worked("accountant", { employee: who, date: "2026-12-02", minutes: 50 });
    const january = await month("2027-01");
    // 50 minutes at 6.00 are 5.00; December is not paid again, and November belongs to a monthly salary.
    expect(await slip(january, who)).toMatchObject({ gross: 5, minutes: 50 });
    expect(await hour(late)).toMatchObject({ payslip_id: (await slip(january, who)).id });
    expect(await hour(before)).toMatchObject({ payslip_id: null });
    // Paid hours stay as they are.
    const seen = (await hour(first)).request;
    await expect(
      worked("owner", { employee: who, date: "2026-12-01", minutes: 600, seen }, { id: first }),
    ).rejects.toMatchObject({ detail: "paid" });
    await expect(b.call("owner", "answer_hours", [[first], false, "No"])).rejects.toMatchObject({
      detail: "used",
    });
    await expect(
      b.rows(`update {s}.hours set state = 'waiting' where id = $1`, [first]),
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("pays somebody who left for hours that were approved late", async () => {
    await alone();
    const who = await employee(10, {
      pay_by: "hour",
      hourly_from: "2026-01-01",
      end_date: "2026-08-20",
    });
    await worked("accountant", { employee: who, date: "2026-08-19", minutes: 120 });
    const run = await month("2026-09");
    expect(await slip(run, who)).toMatchObject({ gross: 20 });
    // Nothing is left, so the next payroll does not know them.
    expect(await slip(await prepare("2026-10"), who)).toBeUndefined();
  });

  it("never marks hours as paid that no payslip counted", async () => {
    await alone();
    const [a, c] = [
      await employee(6, { pay_by: "hour", hourly_from: "2026-01-01" }),
      await employee(100),
    ];
    await b.rows(`update {s}.employees set user_id = $1 where id = $2`, [b.users.staff, a]);
    const ids = await Promise.all(
      Array.from({ length: 8 }, (_x, i) =>
        worked("staff", { date: `2026-07-0${i + 1}`, minutes: 60 }, { meanwhile: true }),
      ),
    );
    const run = await prepare("2026-07");
    // Approving hours and approving the payroll at the same moment, a few times over.
    await Promise.allSettled([
      ...ids.map((id) =>
        b.meanwhile("accountant", (tx) =>
          tx.unsafe(`select ${b.s}.answer_hours($1::uuid[], true, null)`, [[id]]),
        ),
      ),
      b.meanwhile("owner", (tx) => tx.unsafe(`select ${b.s}.approve_payroll_run($1)`, [run])),
    ]);
    const row = await one<{ counted: number; marked: number; status: string }>(
      `select s.minutes as counted, (select coalesce(sum(h.minutes), 0)::int from {s}.hours h where h.payslip_id = s.id) as marked, w.status
       from {s}.payslips s join {s}.payroll_runs w on w.id = s.payroll_run_id where w.id = $1 and s.employee_id = $2`,
      [run, a],
    );
    expect(row.status).not.toBe("draft");
    expect(row.marked).toBe(row.counted);
    expect(c).toBeTruthy();
  });

  it("bills hours once, also when two people press at the same moment", async () => {
    await alone();
    const who = await employee(400);
    const ids = [
      await worked("accountant", {
        employee: who,
        project: road,
        billable: true,
        date: "2027-01-05",
        minutes: 90,
      }),
      await worked("accountant", {
        employee: who,
        project: road,
        billable: true,
        date: "2027-01-06",
        minutes: 50,
      }),
    ];
    const other = await worked("accountant", {
      employee: who,
      project: school,
      billable: true,
      date: "2027-01-07",
    });
    const answers = await Promise.allSettled([
      billHours(ids),
      billHours(ids),
      billHours(ids.slice(0, 1)),
    ]);
    expect(answers.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const id = (answers.find((x) => x.status === "fulfilled") as PromiseFulfilledResult<string>)
      .value;
    const billed = await b.rows(`select id from {s}.hours where invoice_id is not null`);
    expect(billed.length).toBe(
      Number(await b.value(`select count(*) from {s}.hours where invoice_id = $1`, [id])),
    );
    await expect(billHours([other])).rejects.toMatchObject({ detail: "changed" });
    await b.call("accountant", "delete_sales_draft", [id]);
    expect(await b.value(`select count(*)::int from {s}.hours where invoice_id is not null`)).toBe(
      0,
    );

    // 140 minutes at 30 an hour are 70.00: 2.3333 hours.
    const draft = await billHours(ids, { text: "Work in January" });
    // The same press again is the same invoice.
    expect(await billHours(ids, { text: "Work in January" }, draft)).toBe(draft);
    expect(
      await b.rows(
        `select l.description, l.quantity::float as quantity, l.project_id, i.total_minor::int as total, i.status
         from {s}.sales_lines l join {s}.sales_invoices i on i.id = l.invoice_id where i.id = $1`,
        [draft],
      ),
    ).toEqual([
      {
        description: "Work in January",
        quantity: 2.3333,
        project_id: road,
        total: 7_000,
        status: "draft",
      },
    ]);
    await b.call("accountant", "issue_sales_invoice", [draft, "2027-01-10"]);
    expect(await places([draft])).toEqual({ Road: 70 });
    await expect(b.call("accountant", "take_hours_off", [draft])).rejects.toThrow(
      "Only the hours of a draft",
    );
    await expect(billHours(ids)).rejects.toMatchObject({ detail: "changed" });
    // Cancelled, the hours can be billed again, by day this time.
    await b.call("accountant", "cancel_sales_invoice", [draft, "Wrong price"]);
    const again = await billHours(ids, { per: "day", price: usd(24) });
    expect(
      await b.rows(
        `select description, quantity::float as quantity, amount_minor::int as amount from {s}.sales_lines where invoice_id = $1 order by line_no`,
        [again],
      ),
    ).toEqual([
      { description: "Road, 5 January 2027", quantity: 1.5, amount: 3_600 },
      { description: "Road, 6 January 2027", quantity: 0.8333, amount: 2_000 },
    ]);
    expect(await b.call("accountant", "take_hours_off", [again])).toBe(2);
    expect(await hour(ids[0] ?? "")).toMatchObject({ invoice_id: null, state: "approved" });
  });

  it("asks what is missing before hours can be billed", async () => {
    const own = randomUUID();
    await project(own, "Own work", { contact: null, hour_price: null });
    const who = await employee(300);
    await expect(
      worked("accountant", { employee: who, project: own, billable: true }),
    ).rejects.toThrow("a customer who pays");
    await expect(worked("accountant", { employee: who, billable: true })).rejects.toThrow(
      "a customer who pays",
    );
    await project(own, "Own work", { hour_price: null });
    const id = await worked("accountant", { employee: who, project: own, billable: true });
    await expect(billHours([id], { project: own })).rejects.toMatchObject({ detail: "price" });
    await expect(billHours([], { project: own })).rejects.toMatchObject({ detail: "hours" });
    await expect(project(own, "Own work", { contact: null })).rejects.toMatchObject({
      detail: "contact",
    });
    for (const p of ["staff", "auditor", "outsider"] as const)
      await expect(
        billHours([id], { project: own, price: 100 }, randomUUID(), p),
        p,
      ).rejects.toMatchObject({ code: "42501" });
  });
});

describe("FIN-104 who writes and approves hours", () => {
  let mine = "";
  let books = "";

  it("lets staff write down their own, which then wait", async () => {
    await alone();
    mine = await employee(300, { user_id: b.users.staff });
    books = await employee(600, { user_id: b.users.accountant });
    const id = await worked("staff", { project: road, minutes: 480 });
    expect(await hour(id)).toMatchObject({ state: "waiting", minutes: 480 });
    // The same message twice is one row; with other hours it is refused.
    await worked("staff", { project: road, minutes: 480 }, { id });
    await expect(worked("staff", { project: road, minutes: 300 }, { id })).rejects.toMatchObject({
      code: "23505",
    });
    await expect(worked("staff", { employee: books, date: "2027-01-06" })).rejects.toMatchObject({
      code: "42501",
    });
    await expect(worked("staff2", { date: "2027-01-06" })).rejects.toMatchObject({
      detail: "employee",
    });
    for (const who of ["auditor", "outsider"] as const)
      await expect(worked(who, { employee: mine, date: "2027-01-06" }), who).rejects.toMatchObject({
        code: "42501",
      });
    // They see their own, and nobody's pay.
    const seen = await b.as("staff", (tx) => tx.unsafe(`select employee_id from ${b.s}.hours`));
    expect(new Set(seen.map((r) => String(r.employee_id)))).toEqual(new Set([mine]));
    expect(await b.as("staff2", (tx) => tx.unsafe(`select 1 from ${b.s}.hours`))).toEqual([]);
    expect(await b.as("staff", (tx) => tx.unsafe(`select 1 from ${b.s}.employees`))).toEqual([]);
    expect(await b.as("staff", (tx) => tx.unsafe(`select * from ${b.s}.project_plans`))).toEqual(
      [],
    );
    expect(
      await b.as("staff", (tx) => tx.unsafe(`select name, me from ${b.s}.hours_people()`)),
    ).toEqual([{ name: expect.stringMatching(/^Person/) as string, me: true }]);
  });

  it("lets nobody but the Owner approve their own", async () => {
    const id = await worked("accountant", { employee: books, minutes: 60 });
    expect(await hour(id)).toMatchObject({ state: "waiting" });
    await expect(b.call("accountant", "answer_hours", [[id], true])).rejects.toMatchObject({
      detail: "own",
    });
    // Not by becoming somebody else for a moment.
    await expect(
      b.as("accountant", (tx) =>
        tx.unsafe(`update ${b.s}.employees set user_id = null where id = $1`, [books]),
      ),
    ).rejects.toMatchObject({ detail: "user" });
    await expect(b.call("staff", "answer_hours", [[id], true])).rejects.toMatchObject({
      code: "42501",
    });
    expect(await b.call("owner", "answer_hours", [[id], true])).toBe(1);
    expect(await hour(id)).toMatchObject({ state: "approved" });
  });

  it("sends hours back with a reason, and takes the corrected ones", async () => {
    const id = await worked("staff", { minutes: 700, date: "2027-01-11" });
    await expect(b.call("accountant", "answer_hours", [[id], false, " "])).rejects.toMatchObject({
      detail: "reason",
    });
    await b.call("accountant", "answer_hours", [[id], false, "You left at four"]);
    const back = await hour(id);
    expect(back).toMatchObject({ state: "sent_back", answer: "You left at four" });
    // Two people change the same hours: the second one looks again.
    await worked("staff", { minutes: 420, date: "2027-01-11", seen: back.request }, { id });
    await expect(
      worked("staff", { minutes: 400, date: "2027-01-11", seen: back.request }, { id }),
    ).rejects.toMatchObject({ detail: "changed" });
    await b.call("accountant", "answer_hours", [[id], true]);
    const now = await hour(id);
    expect(now).toMatchObject({ state: "approved", minutes: 420, answer: null });
    await expect(
      worked("staff", { minutes: 400, date: "2027-01-11", seen: now.request }, { id }),
    ).rejects.toMatchObject({ detail: "approved" });
    await expect(b.call("staff", "drop_hours", [id])).rejects.toMatchObject({ detail: "approved" });
    const wrong = await worked("staff", { minutes: 10, date: "2027-01-12" });
    await expect(b.call("staff2", "drop_hours", [wrong])).rejects.toMatchObject({ code: "42501" });
    await b.call("staff", "drop_hours", [wrong]);
    expect(await hour(wrong)).toBeUndefined();
  });

  it("refuses days and hours that cannot be", async () => {
    await expect(worked("staff", { date: "2027-01-16" })).rejects.toMatchObject({ detail: "date" });
    await expect(worked("staff", { date: "2025-12-31" })).rejects.toMatchObject({ detail: "date" });
    await expect(worked("staff", { minutes: 0 })).rejects.toMatchObject({ detail: "minutes" });
    await worked("staff", { date: "2027-01-13", minutes: 1_000 });
    await expect(worked("staff", { date: "2027-01-13", minutes: 441 })).rejects.toThrow(
      "more than 24 hours",
    );
    await worked("staff", { date: "2027-01-13", minutes: 440 });
    await b.call("accountant", "finish_project", [old, true]);
    await expect(worked("staff", { date: "2027-01-14", project: old })).rejects.toMatchObject({
      detail: "project",
    });
    await b.call("accountant", "finish_project", [old, false]);
  });

  it("takes hours from a device without internet, also for a month that is closed", async () => {
    await b.call("owner", "allow_device", [randomUUID(), "Phone", SECRET]).catch(async () => {
      await b.rows(`update {s}.device_rules set most = 99 where id`);
      await b.rows(`insert into {s}.devices (name, series, secret_hash, asked_name, answered_at)
        values ('Phone', {s}.free_series(), {s}.secret_hash('${SECRET}'), 'test', now())`);
    });
    await b.rows(`update {s}.months set state = 'closed' where month = '2026-03-01'`);
    const id = randomUUID();
    const send = () =>
      b.as("staff", async (tx) => {
        const [row] = await tx.unsafe<{ v: Row }[]>(
          `select ${b.s}.receive_device_work($1, $2, 1, 'hours', $3::text::jsonb, $4, '0', $4, null) as v`,
          [SECRET, id, JSON.stringify({ date: "2026-03-03", minutes: 90, project: road }), NOW],
        );
        return row?.v;
      });
    expect(await send()).toMatchObject({ state: "booked" });
    expect(await send()).toMatchObject({ state: "booked" });
    expect(await hour(id)).toMatchObject({ state: "waiting", minutes: 90, project_id: road });
    await b.rows(`update {s}.months set state = 'open' where month = '2026-03-01'`);
  });

  it("does not forget hours when somebody goes back to a monthly salary", async () => {
    const who = await employee(5, { pay_by: "hour", hourly_from: "2027-01-01" });
    await worked("accountant", { employee: who, minutes: 60 });
    await expect(
      b.rows(`update {s}.employees set pay_by = 'month' where id = $1`, [who]),
    ).rejects.toMatchObject({ detail: "hours_open" });
    await expect(
      b.rows(`update {s}.employees set hourly_from = '2027-02-01' where id = $1`, [who]),
    ).rejects.toMatchObject({ detail: "hours_open" });
    const other = await employee(5, { pay_by: "hour" });
    expect(
      await b.value(`select hourly_from::text from {s}.employees where id = $1`, [other]),
    ).toBe("2027-01-01");
  });

  it("adds up the hours of a project and of each person", async () => {
    const f = await one<Row>(`select * from {s}.project_figures(array[$1]::uuid[], 'billed')`, [
      road,
    ]);
    const all = await one<Row>(
      `select coalesce(sum(minutes) filter (where state = 'approved'), 0) as minutes, coalesce(sum(minutes) filter (where state = 'waiting'), 0) as waiting
       from {s}.hours where project_id = $1`,
      [road],
    );
    expect(f.minutes).toBe(all.minutes);
    expect(f.waiting_minutes).toBe(all.waiting);
    const net = await one<{ n: string }>(
      `select coalesce(sum(case c.type when 'income' then x.amount else -x.amount end), 0) as n
       from {s}.profit_by_place('2020-01-01', '2030-01-01', 'billed', 'project') x join {s}.chart_accounts c on c.id = x.account_id where x.place_id = $1`,
      [road],
    );
    expect(Number(f.income) - Number(f.cost)).toBe(Number(net.n));
    const [mineRow] = await b.rows(
      `select * from {s}.hours_totals('2026-01-01', '2027-12-31') where employee_id = $1`,
      [mine],
    );
    expect(Number(mineRow?.minutes) + Number(mineRow?.waiting)).toBe(
      Number(
        await b.value(
          `select sum(minutes) from {s}.hours where employee_id = $1 and state <> 'sent_back'`,
          [mine],
        ),
      ),
    );
  });
});

describe("projects and branches themselves", () => {
  it("have a name of their own, and a branch keeps its departments", async () => {
    await expect(project(randomUUID(), " road ")).rejects.toMatchObject({ detail: "name" });
    await expect(project(randomUUID(), "Another", { code: "sch-1" })).rejects.toMatchObject({
      detail: "code",
    });
    await expect(project(randomUUID(), "")).rejects.toMatchObject({ detail: "name" });
    await expect(project(randomUUID(), "Bridge", { contact: supplier })).rejects.toMatchObject({
      detail: "contact",
    });
    const branch = (id: string, p: Row, who: Person = "accountant") =>
      b.call(who, "save_branch", [id, p]);
    await expect(
      branch(paynesville, { kind: "department", name: "Paynesville" }),
    ).rejects.toMatchObject({ detail: "kind" });
    await expect(
      branch(randomUUID(), { kind: "department", name: "Deep", parent: workshop }),
    ).rejects.toMatchObject({ detail: "parent" });
    await expect(branch(randomUUID(), { kind: "branch", name: "workshop" })).rejects.toMatchObject({
      detail: "name",
    });
    for (const who of ["staff", "auditor", "outsider"] as const)
      await expect(
        branch(randomUUID(), { kind: "branch", name: who }, who),
        who,
      ).rejects.toMatchObject({ code: "42501" });
  });

  it("are part of the package", async () => {
    await b
      .rows(`select {s}.set_package('basic', null)`)
      .catch(() => b.rows(`update {s}.package set name = 'basic' where id`));
    expect(
      await b.rows(
        `select id from {s}.features where bought and id in ('projects', 'branches', 'hours')`,
      ),
    ).toEqual([]);
    await expect(project(randomUUID(), "Bridge")).rejects.toThrow();
    await expect(worked("accountant", { employee: await employee(1) })).rejects.toThrow();
    await b
      .rows(`select {s}.set_package('business', null)`)
      .catch(() => b.rows(`update {s}.package set name = 'business' where id`));
    await project(randomUUID(), "Bridge");
  });
});
