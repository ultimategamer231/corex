// The accountant's test of the NGO package: an organization for a whole year, worked out by hand before the first run.
// A grant in euros with its own bank account and two rates, a grant that is paid afterwards in Liberian dollars, a gift
// for one purpose, seeds of which the rest goes back, rent that is divided with a key that changes twice, and a trainer.
// FIN-59 to FIN-61, FIN-64, FIN-111 to FIN-113. On every day the reports agree with each other and with a device.
//
// By hand, in US dollars (LRD at 200, at 250 on 31 December; EUR at the agreed 1.10, from July 1.20):
//
//   Water:  4,400 pumps + 2,400 training + 3,600 a machine + 500.01 and 333.34 rent + 1,200 salary + 72 social
//           security = 12,505.35. 11,300 + 6,000 came, so 4,794.65 waits.
//   Meals:  2,000 + 1,500 food + 250.00 and 333.33 rent = 4,083.33; 2,500 + 1,583.33 came
//   Books:  300 came and counted at once, 180 spent. Seeds: 500 came, 380 spent, 120 went back
//   Rent:   1,000.01 over 2 : 1 : 1 is 500.01, 250.00, 250.00; 1,000.00 over 1 : 1 : 1 is 333.34, 333.33, 333.33
//   Bank:   5,000 + 500 + 1,000 + 300 + 1,583.33 + 2,105.35 (back from the water bank) - 1,000.01 - 2,000 - 380 - 120
//           - 1,000 - 180 - 1,152 (salary) - 120 (social security) = 4,536.67
//   Water bank: 11,300 + 6,000 - 4,400 - 2,400 - 3,600 - 2,105.35 = 4,794.65, exactly what waits
//   Cash:   L$500,000 - 300,000 = L$200,000, worth 1,000, and 800 on the last day
//   Income: grants 12,505.35 + 4,083.33 + 380 = 16,968.68, donations 1,000 + 300
//   Costs:  supplies 8,460, training 2,400, machine 3,600, rent 2,000.01, salary 1,200, social security 72, rates 200
//   Left over: 18,268.68 - 17,932.01 = 336.67, and 5,000 + 336.67 = 4,536.67 + 4,794.65 + 800 - 4,794.65
//   For the donor of the water: pumps 4,000.00 + 3,000.00; training 2,000.00 + 1,000.00 + 60.00; office 454.55 + 277.78
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { checkReports, type Person } from "./finance-helpers.ts";
import { type Ngo, openNgo, usd } from "./finance-ngo.ts";

let n: Ngo;
let water: { id: string; project: string };
let meals: { id: string; project: string };
let books: { id: string; project: string };
let seeds: { id: string; project: string };
let waterBank = "";
const list = async <T extends object>(query: string, who: Person = "accountant") =>
  (await n.as(who, (tx) => tx.unsafe(query.replaceAll("{s}", n.s)))) as unknown as T[];
const figures = async (call: string, who: Person = "accountant") =>
  Object.fromEntries(
    (
      await list<{ name: string; amount: number }>(
        `select c.name, (x.amount / 100.0)::float as amount from {s}.${call} x (account_id, amount)
         join {s}.chart_accounts c on c.id = x.account_id`,
        who,
      )
    ).map((r) => [r.name, r.amount]),
  );

beforeAll(async () => {
  n = await openNgo("t_fin_year_n", 5_000);
  await n.call("owner", "use_currency", ["LRD", true]);
  await n.call("owner", "use_currency", ["EUR", true]);
  await n.rows(`insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values
    ('2026-01-01', 'USD', 'LRD', 200), ('2026-12-31', 'USD', 'LRD', 250)`);
  waterBank = await n.account2("Water bank");
  const cash = await n.account2("Cash", "LRD");
  const machine = await n.code("5030");
  const [salaries, social] = await Promise.all([
    n.account("salaries"),
    n.account("employer_social"),
  ]);

  water = await n.grant("Clean water", 20_000, {
    currency: "EUR",
    rate: 1.1,
    starts_on: "2026-01-01",
    ends_on: "2027-06-30",
    account: waterBank,
    lines: [
      { name: "Pumps", amount: usd(12_000), accounts: [n.supplies, machine] },
      { name: "Training", amount: usd(5_000), accounts: [n.training, salaries, social] },
      { name: "Office", amount: usd(3_000), accounts: [] },
    ],
  });
  await n.call("accountant", "save_grant_rate", [water.id, "2026-07-01", 1.2, false]);
  meals = await n.grant("School meals", 6_000);
  books = await n.grant("Library books", null, { counts: "received" });
  seeds = await n.grant("Seeds", null, { income_account: n.grants });
  const rent = randomUUID();
  const divide = (from: string, parts: [string | null, number][]) =>
    n.call("accountant", "save_shared", [
      rent,
      { name: "Office rent", from, parts: parts.map(([project, share]) => ({ project, share })) },
    ]);
  await divide("2026-01-01", [
    [water.project, 2],
    [meals.project, 1],
    [null, 1],
  ]);

  await n.money("in", 11_300, { project: water.project, account: waterBank, date: "2026-01-10" });
  await n.money("out", 4_400, { project: water.project, account: waterBank, date: "2026-01-20" });
  const first = await n.bill([{ price: 1_000.01, project: rent }], "2026-02-05");
  await n.payBill(first, 1_000.01, "2026-02-20");
  await n.money("in", 500, { project: seeds.project, date: "2026-03-01" });
  await n.money("out", 2_000, { project: meals.project, date: "2026-03-15" });
  await n.money("out", 380, { project: seeds.project, date: "2026-04-01" });
  await n.money("in", 500_000, { project: meals.project, account: cash, date: "2026-04-10" });
  await n.call("owner", "give_grant_back", [
    randomUUID(),
    { grant: seeds.id, account: n.bank, amount: usd(120), date: "2026-05-01" },
  ]);
  await n.call("accountant", "finish_grant", [seeds.id]);
  await n.money("out", 300_000, { project: meals.project, account: cash, date: "2026-05-10" });
  await n.money("in", 1_000, { category: n.donations, date: "2026-06-15" });
  await n.money("in", 300, { project: books.project, category: n.donations, date: "2026-06-20" });

  await divide("2026-07-01", [
    [water.project, 1],
    [meals.project, 1],
    [null, 1],
  ]);
  const second = await n.bill([{ price: 1_000, project: rent }], "2026-07-05");
  await n.payBill(second, 1_000, "2026-07-20");
  await n.money("out", 2_400, {
    project: water.project,
    account: waterBank,
    category: n.training,
    date: "2026-09-10",
  });
  await n.money("out", 180, { project: books.project, date: "2026-10-10" });
  await n.money("out", 3_600, {
    project: water.project,
    account: waterBank,
    category: machine,
    date: "2026-10-20",
  });

  await n.call("accountant", "save_pay_rule", [
    randomUUID(),
    {
      name: "Social security",
      kind: "share",
      owed: "social_security_due",
      from: "2026-01-01",
      currency: "USD",
      employee: 4,
      employer: 6,
    },
  ]);
  await n.rows(
    `insert into {s}.employees (first_name, last_name, employee_number, start_date, base_salary_minor, currency, pay_by, project_id)
     values ('Mary', 'Kollie', 'N1', '2026-01-01', $1, 'USD', 'month', $2)`,
    [usd(1_200), water.project],
  );
  const run = await n.call<string>("accountant", "prepare_payroll_run", ["2026-11-01", {}]);
  await n.call("owner", "approve_payroll_run", [run]);
  await n.call("owner", "pay_payroll_run", [run, "2026-11-30", null, { USD: n.bank }, {}]);
  const [due] = await n.rows<{ id: string }>(`select id from {s}.payroll_dues`);
  await n.call("accountant", "pay_payroll_dues", [
    randomUUID(),
    [{ due: due?.id, amount: usd(120) }],
    n.bank,
    usd(120),
    "2026-12-10",
  ]);
  await n.money("in", 6_000, { project: water.project, account: waterBank, date: "2026-12-05" });
  await n.money("in", 1_583.33, { project: meals.project, date: "2026-12-15" });
}, 120_000);
afterAll(() => n.close(), 300_000);

describe("the year of an NGO, to the cent", () => {
  it("takes from the water bank what the main bank paid for the water, and not a cent more", async () => {
    expect(await n.here(water.id)).toBe(4_794.65);
    const move = (amount: number) =>
      n.call("accountant", "move_money", [
        randomUUID(),
        "2026-12-20",
        waterBank,
        n.bank,
        usd(amount),
      ]);
    await expect(move(2_105.36)).rejects.toMatchObject({ detail: "purpose" });
    await move(2_105.35);
  });

  it("finishes the meals when everything is paid and the rent asks nothing of them any more", async () => {
    await expect(n.call("accountant", "finish_grant", [meals.id])).rejects.toMatchObject({
      detail: "shared",
    });
    const rent = await n.value(`select id from {s}.projects where kind = 'shared'`);
    await n.call("accountant", "save_shared", [
      rent,
      {
        name: "Office rent",
        from: "2026-12-16",
        parts: [
          { project: water.project, share: 1 },
          { project: null, share: 1 },
        ],
      },
    ]);
    await n.call("accountant", "finish_grant", [meals.id]);
    await n.call("accountant", "value_month", [
      "2026-12-01",
      { LRD: { rate: 250, divides: true } },
    ]);
  });

  it("has the statement of activities worked out by hand", async () => {
    expect(await figures("profit_and_loss('2026-01-01', '2026-12-31', 'billed')")).toEqual({
      Grants: 16_968.68,
      Donations: 1_300,
      "Exchange rate gains and losses": -200,
      "Project supplies": 8_460,
      "Workshops and training": 2_400,
      "Equipment for projects": 3_600,
      Rent: 2_000.01,
      Salaries: 1_200,
      "Social security, employer's part": 72,
    });
  });

  it("has the statement of financial position worked out by hand", async () => {
    const sheet = await figures("balances_on('2026-12-31')");
    expect(sheet).toMatchObject({
      "Main bank": 4_536.67,
      "Water bank": 4_794.65,
      Cash: 800,
      "Grants received for later": -4_794.65,
      "Starting balances": -5_000,
    });
    for (const none of [
      "Between grants and own money",
      "Grants donors still owe",
      "Suppliers we owe",
      "Social security to hand over",
      "Salaries to pay",
    ])
      expect(sheet[none] ?? 0, none).toBe(0);
  });

  it("has the statement of cash flows worked out by hand", async () => {
    const parts = await list<{ part: string; amount: number }>(
      `select part, (sum(amount) / 100.0)::float as amount from {s}.cash_flow('2026-01-01', '2026-12-31') group by part having sum(amount) <> 0`,
    );
    expect(Object.fromEntries(parts.map((p) => [p.part, p.amount]))).toEqual({
      start: 5_000,
      // 23,183.33 of donors, less 17,852.01.
      daily: 5_331.32,
      rates: -200,
    });
  });

  it("tells every donor what the books say", async () => {
    expect(
      await list(
        `select name, (budget / 100.0)::float as budget, (before / 100.0)::float as before, (spent / 100.0)::float as spent
         from {s}.donor_report('${water.id}', '2026-07-01', '2026-12-31')`,
      ),
    ).toEqual([
      { name: "Pumps", budget: 12_000, before: 4_000, spent: 3_000 },
      { name: "Training", budget: 5_000, before: 0, spent: 3_060 },
      { name: "Office", budget: 3_000, before: 454.55, spent: 277.78 },
    ]);
    const all = await list<{ grant_id: string }>(
      `select grant_id, (came / 100.0)::float as came, (spent / 100.0)::float as spent, (came_base / 100.0)::float as came_base,
         (spent_base / 100.0)::float as spent_base, (here_base / 100.0)::float as here
       from {s}.grant_figures(array(select id from {s}.grants))`,
    );
    const of = (g: { id: string }) => all.find((x) => x.grant_id === g.id);
    // 10,272.73 and 5,000.00 came, in euros.
    expect(of(water)).toMatchObject({
      came: 15_272.73,
      spent: 10_792.33,
      came_base: 17_300,
      spent_base: 12_505.35,
      here: 4_794.65,
    });
    expect(of(meals)).toMatchObject({ came: 4_083.33, spent: 4_083.33, here: 0 });
    expect(of(books)).toMatchObject({ came: 300, spent: 180, here: 120 });
    expect(of(seeds)).toMatchObject({ came: 380, spent: 380, here: 0 });
    expect(await n.state(water.id)).toEqual({
      income: 12_505.35,
      cost: 12_505.35,
      ahead: 4_794.65,
      owed: 0,
    });
  });

  it("knows the own part: donations, a third of the rent and the rates", async () => {
    // Each grant is even, or has what counted at once. The rest is the own money.
    const [own] = await list<{ amount: number }>(
      `select (sum(case c.type when 'income' then x.amount else -x.amount end) / 100.0)::float as amount
       from {s}.profit_by_place('2026-01-01', '2026-12-31', 'billed', 'project') x
       join {s}.chart_accounts c on c.id = x.account_id where x.place_id is null`,
    );
    // 1,000 - 250.00 - 333.33 - 200. The books add 120, together 336.67.
    expect(own?.amount).toBe(216.67);
  });

  it("is in balance on every day, and an auditor sees the same", async () => {
    await checkReports(n, "2026-01-01", "2027-01-15");
    for (const report of [
      "profit_and_loss('2026-01-01', '2026-12-31', 'paid')",
      "balances_on('2026-12-31')",
      `donor_report('${water.id}', '2026-01-01', '2026-12-31')`,
      `grant_entries('${water.id}', '2026-01-01', '2026-12-31')`,
      "profit_by_place('2026-01-01', '2026-12-31', 'billed', 'project')",
    ]) {
      const [owner, auditor] = await Promise.all(
        (["owner", "auditor"] as const).map((who) => list(`select * from {s}.${report}`, who)),
      );
      expect(owner?.length, report).toBeGreaterThan(0);
      expect(auditor, report).toEqual(owner);
    }
  });
});
