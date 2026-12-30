// Payroll in Corex Finance: tax with steps, parts of employee and employer, advances, two currencies, a start
// in the middle of a year, bonus and leaving, and what is owed to staff and to the authorities.
// FIN-06, FIN-51, FIN-97, FIN-98. Every amount here was worked out by hand first.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Business,
  checkReports,
  openBusiness,
  type Person,
  type Row,
} from "./finance-helpers.ts";

let b: Business;
let bank = "";
let lrd = "";
const usd = (n: number) => Math.round(n * 100);

/** Of a year in Liberian dollars: nothing to 70,000; 5% to 200,000; 15% to 800,000; 25% above. */
const STEPS = [
  { from: 0, percent: 0 },
  { from: usd(70_000), percent: 5 },
  { from: usd(200_000), percent: 15 },
  { from: usd(800_000), percent: 25 },
];
const RATE = { LRD: { rate: 200, divides: true } };

const rule = (id: string, o: Row = {}) =>
  b.call("accountant", "save_pay_rule", [
    id,
    {
      name: `Tax ${id.slice(0, 6)}`,
      authority: "Tax office",
      kind: "steps",
      owed: "staff_tax_due",
      from: "2026-01-01",
      currency: "LRD",
      steps: STEPS,
      due_day: 10,
      ...o,
    },
  ]);
const share = (id: string, o: Row = {}) =>
  rule(id, {
    name: `Part ${id.slice(0, 6)}`,
    kind: "share",
    owed: "social_security_due",
    authority: "Social security",
    steps: null,
    employee: 4,
    employer: 6,
    ...o,
  });
const active = (id: string, on: boolean) =>
  b.rows(`update {s}.pay_rules set active = $2 where id = $1`, [id, on]);

let count = 0;
const employee = async (salary: number, o: Row = {}) => {
  count += 1;
  const v = { currency: "USD", start_date: "2025-01-01", end_date: null, ...o };
  return b.value(
    `insert into {s}.employees (first_name, last_name, employee_number, start_date, end_date, base_salary_minor, currency)
     values ('Musu', 'Test', $1, $2, $3, $4, $5) returning id`,
    [`P${count}`, v.start_date, v.end_date, usd(salary), v.currency],
  );
};
/** Everybody from the tests before works here no more. */
const alone = () => b.rows(`update {s}.employees set status = 'inactive' where status = 'active'`);

const prepare = (month: string, rates: Row = RATE) =>
  b.call<string>("accountant", "prepare_payroll_run", [`${month}-01`, rates]);
const approve = (run: string, who: Person = "owner") => b.call(who, "approve_payroll_run", [run]);
const month = async (m: string, rates: Row = RATE) => {
  const run = await prepare(m, rates);
  await approve(run);
  return run;
};
type Slip = {
  gross: number;
  taken: number;
  net: number;
  employer: number;
  lines: [string, number][];
  note: Row[] | null;
};
const slip = async (run: string, who: string): Promise<Slip> => {
  const [s] = await b.rows<Row & Slip>(
    `select (s.gross_minor / 100.0)::float as gross, (s.total_deductions_minor / 100.0)::float as taken,
       (s.net_minor / 100.0)::float as net, (s.employer_minor / 100.0)::float as employer, s.year_note as note,
       (select jsonb_agg(jsonb_build_array(l.kind, (l.amount_minor / 100.0)::float) order by l.line_no)
        from {s}.payslip_lines l where l.payslip_id = s.id) as lines
     from {s}.payslips s where s.payroll_run_id = $1 and s.employee_id = $2`,
    [run, who],
  );
  return s as Slip;
};
const tax = async (run: string, who: string) =>
  (await slip(run, who)).lines.find(([k]) => k === "tax")?.[1];
const change = (who: string, m: string, kind: string, amount: number, o: Row = {}) =>
  b.call<string>("accountant", "save_pay_change", [
    randomUUID(),
    { employee: who, month: `${m}-01`, kind, name: "Bonus", amount: usd(amount), ...o },
  ]);
const dues = (run: string) =>
  b.rows<{
    id: string;
    kind: string;
    name: string;
    currency: string;
    employee: number;
    employer: number;
    amount: number;
    base: number;
    paid: number;
    due: string | null;
  }>(
    `select id, kind, name, currency, (employee_minor / 100.0)::float as employee, (employer_minor / 100.0)::float as employer,
       (amount_minor / 100.0)::float as amount, (base_minor / 100.0)::float as base, (paid_minor / 100.0)::float as paid, due_on::text as due
     from {s}.payroll_dues where run_id = $1 and status = 'open' order by kind, name, currency`,
    [run],
  );
/** What the entries of a payroll or a payment come to, by account, in the main currency. */
const booked = async (source: string) =>
  Object.fromEntries(
    (
      await b.rows<{ name: string; amount: number }>(
        `select c.key || coalesce(' ' || nullif(l.currency, 'USD'), '') as name, (sum(l.base_debit_minor - l.base_credit_minor) / 100.0)::float as amount
         from {s}.journal_entries e join {s}.journal_lines l on l.entry_id = e.id join {s}.chart_accounts c on c.id = l.account_id
         where e.source_id = $1 and c.key is not null group by 1 having sum(l.base_debit_minor - l.base_credit_minor) <> 0`,
        [source],
      )
    ).map((r) => [r.name, r.amount]),
  );
const statusOf = (run: string) =>
  b.value(`select status from {s}.payroll_runs where id = $1`, [run]);
const loan = (who: string, amount: number, monthly: number, o: Row = {}) =>
  b.call<string>("accountant", "give_staff_loan", [
    randomUUID(),
    {
      employee: who,
      kind: "advance",
      amount: usd(amount),
      monthly: usd(monthly),
      account: bank,
      day: "2026-01-10",
      ...o,
    },
  ]);
const loanOf = async (id: string) =>
  (
    await b.rows(
      `select status, (back_minor / 100.0)::float as back from {s}.staff_loans where id = $1`,
      [id],
    )
  )[0];
const payDue = (uses: { due: string; amount: number }[], o: Row = {}) => {
  const v = {
    id: randomUUID(),
    account: bank,
    date: "2027-01-10",
    rate: null,
    amount: uses.reduce((s, u) => s + u.amount, 0),
    who: "accountant",
    ...o,
  };
  return b.call<string>(v.who as Person, "pay_payroll_dues", [
    v.id,
    uses.map((u) => ({ ...u, amount: usd(u.amount) })),
    v.account,
    usd(v.amount),
    v.date,
    "FT-1",
    v.rate,
    v.rate !== null,
  ]);
};
const payRun = (run: string, o: { date?: string; rates?: Row; who?: Person } = {}) =>
  b.call(o.who ?? "owner", "pay_payroll_run", [
    run,
    o.date ?? "2027-01-10",
    null,
    { USD: bank, LRD: lrd },
    o.rates ?? RATE,
  ]);

beforeAll(async () => {
  b = await openBusiness("t_fin_payroll", { start: "2025-01-01" });
  await b.call("owner", "use_currency", ["LRD", true]);
  await b.call("owner", "use_currency", ["EUR", true]);
  [bank, lrd] = [randomUUID(), randomUUID()];
  await b.call("owner", "add_money_account", [
    bank,
    "Bank",
    "bank",
    "USD",
    usd(50_000),
    "2025-01-01",
  ]);
  await b.call("owner", "add_money_account", [
    lrd,
    "Cash LRD",
    "cash",
    "LRD",
    usd(5_000_000),
    "2025-01-01",
    200,
    true,
  ]);
}, 60_000);
afterAll(() => b.close());

describe("FIN-51 the steps", () => {
  it("takes nothing below the first step, and each part of the pay at its own rate", async () => {
    const of = async (pay: number) =>
      Number(await b.value(`select {s}.steps_tax($1::jsonb, $2::numeric)`, [STEPS, usd(pay)])) /
      100;
    expect(await of(0)).toBe(0);
    expect(await of(70_000)).toBe(0);
    expect(await of(70_001)).toBe(0.05);
    // 130,000 at 5%.
    expect(await of(200_000)).toBe(6_500);
    expect(await of(200_100)).toBe(6_515);
    // 6,500 and 600,000 at 15%.
    expect(await of(800_000)).toBe(96_500);
    expect(await of(1_000_000)).toBe(146_500);
  });

  it("works out one month, with the parts of the employee and the employer", async () => {
    await alone();
    const [t, s] = [randomUUID(), randomUUID()];
    await rule(t);
    await share(s, { ceiling: usd(100_000) });
    // On the first step, above the last one, and exactly on a step.
    const [low, high, on] = [
      await employee(5_000, { currency: "LRD" }),
      await employee(120_000, { currency: "LRD" }),
      await employee(1_000 / 12, { currency: "USD", start_date: "2026-01-31" }),
    ];
    const run = await prepare("2026-01");
    // 60,000 a year is below the first step. 4% of 5,000 is 200.
    expect(await slip(run, low)).toMatchObject({
      gross: 5_000,
      net: 4_800,
      employer: 300,
      lines: [
        ["base", 5_000],
        ["share", 200],
        ["employer", 300],
        ["tax", 0],
      ],
    });
    // 1,440,000 a year: 96,500 + 25% of 640,000 = 256,500, a month 21,375. The parts count up to 100,000.
    expect(await slip(run, high)).toMatchObject({
      net: 120_000 - 4_000 - 21_375,
      employer: 6_000,
      lines: [
        ["base", 120_000],
        ["share", 4_000],
        ["employer", 6_000],
        ["tax", 21_375],
      ],
    });
    // US$83.33 at 200 is L$16,666; a year 199,992: 5% of 129,992 = 6,499.60, a month 541.63, which is US$2.71.
    expect(await slip(run, on)).toMatchObject({
      gross: 83.33,
      lines: [
        ["base", 83.33],
        ["share", 3.33],
        ["employer", 5],
        ["tax", 2.71],
      ],
    });
    const [line] = await b.rows(
      `select l.table_currency as currency, l.table_pay_minor::int as pay, l.table_tax_minor::int as tax, s.rates
       from {s}.payslip_lines l join {s}.payslips s on s.id = l.payslip_id where s.payroll_run_id = $1 and s.employee_id = $2 and l.kind = 'tax'`,
      [run, on],
    );
    expect(line).toMatchObject({
      currency: "LRD",
      pay: usd(16_666),
      tax: usd(541.63),
      rates: { LRD: { rate: 200, divides: true, day: "2026-01-31", source: "hand" } },
    });
    await b.call("accountant", "set_pay_rule_for", [t, high, false]);
    await prepare("2026-01");
    expect(await tax(run, high)).toBeUndefined();
    await active(t, false);
    await active(s, false);
  });

  it("takes parts off before the tax when the law says so, and allowances by what they count for", async () => {
    await alone();
    const [t, s] = [randomUUID(), randomUUID()];
    await rule(t, { currency: "USD", period: "month", steps: [{ from: 0, percent: 10 }] });
    await share(s, { currency: "USD", lowers_tax: true });
    const who = await employee(1_000);
    const part = async (name: string, kind: string, value: number, o: Row = {}) => {
      const v = {
        calc: "fixed",
        taxable: true,
        in_shares: true,
        before_tax: false,
        handed_over: true,
        ...o,
      };
      const id = await b.value(
        `insert into {s}.pay_components (name, kind, calc, default_value, taxable, in_shares, before_tax, handed_over)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
        [name, kind, v.calc, value, v.taxable, v.in_shares, v.before_tax, v.handed_over],
      );
      await b.rows(
        `insert into {s}.employee_components (employee_id, pay_component_id, value) values ($1, $2, null)`,
        [who, id],
      );
      return id;
    };
    await part("Transport", "allowance", usd(50), { taxable: false, in_shares: false });
    await part("Housing", "allowance", 10, { calc: "percent_of_base" });
    await part("Pension", "deduction", 3, { calc: "percent_of_base", before_tax: true });
    await part("Uniform", "deduction", usd(12), { handed_over: false });
    const run = await month("2026-02");
    // Parts on 1,100: 44 and 66. Taxed is 1,100 - 30 - 44 = 1,026. Net 1,150 - 44 - 102.60 - 30 - 12.
    expect(await slip(run, who)).toMatchObject({
      gross: 1_150,
      net: 961.4,
      employer: 66,
      taken: 188.6,
    });
    // What the business keeps makes salaries cost less.
    expect(await booked(run)).toEqual({
      salaries: 1_138,
      employer_social: 66,
      salaries_due: -961.4,
      staff_tax_due: -102.6,
      social_security_due: -110,
      other_deductions_due: -30,
    });
    expect((await dues(run)).map((d) => [d.kind, d.employee, d.employer, d.due])).toEqual([
      ["component", 30, 0, null],
      ["net", 961.4, 0, null],
      ["rule", 44, 66, "2026-03-10"],
      ["rule", 102.6, 0, "2026-03-10"],
    ]);
    await active(t, false);
    await active(s, false);
  });

  it("uses a new rate from its first month, and never changes what was worked out", async () => {
    await alone();
    const t = randomUUID();
    await rule(t, {
      currency: "USD",
      period: "month",
      steps: [{ from: 0, percent: 10 }],
      due_day: null,
    });
    const who = await employee(1_000);
    const march = await month("2026-03");
    await expect(
      rule(t, { currency: "USD", period: "month", steps: [{ from: 0, percent: 12 }] }),
    ).rejects.toThrow("Choose a later month");
    // No day was given, so nothing is ever late.
    const [due] = await b.rows(
      `select due_on from {s}.payroll_dues where run_id = $1 and rule_id = $2`,
      [march, t],
    );
    expect(due).toEqual({ due_on: null });
    // The day it is due and the source may still change.
    await rule(t, {
      currency: "USD",
      period: "month",
      steps: [{ from: 0, percent: 10 }],
      due_day: 15,
      source: "Act of 2026",
    });
    await rule(t, {
      currency: "USD",
      period: "month",
      steps: [{ from: 0, percent: 12 }],
      from: "2026-05-01",
    });
    expect(await tax(march, who)).toBe(100);
    expect(await tax(await month("2026-04"), who)).toBe(100);
    expect(await tax(await month("2026-05"), who)).toBe(120);
    await expect(rule(t, { steps: [{ from: 100, percent: 5 }] })).rejects.toThrow("start at zero");
    await expect(rule(t, { kind: "share", employee: 4 })).rejects.toThrow("cannot become");
    await active(t, false);
  });

  it("is written by the Owner and the accountant, and salaries are read by nobody else", async () => {
    for (const who of ["staff", "auditor", "outsider"] as const) {
      await expect(b.call(who, "save_pay_rule", [randomUUID(), {}])).rejects.toThrow();
      await expect(b.call(who, "give_staff_loan", [randomUUID(), {}])).rejects.toThrow();
      await expect(
        b.call(who, "pay_payroll_dues", [randomUUID(), [], bank, 1, "2027-01-10"]),
      ).rejects.toThrow();
      await expect(b.call(who, "save_pay_change", [randomUUID(), {}])).rejects.toThrow();
      await expect(b.call(who, "reopen_payroll_run", [randomUUID(), "x"])).rejects.toThrow();
    }
    await expect(b.call("accountant", "approve_payroll_run", [randomUUID()])).rejects.toThrow(
      "Only the Owner",
    );
    const seen = async (who: Person, table: string) =>
      b.as(who, async (tx) => (await tx.unsafe(`select 1 from ${b.s}.${table} limit 1`)).length);
    await change(await employee(10), "2026-06", "bonus", 5);
    for (const table of ["pay_rules", "pay_rule_versions", "payroll_dues"])
      expect(
        [await seen("accountant", table), await seen("auditor", table), await seen("staff", table)],
        table,
      ).toEqual([1, 1, 0]);
    for (const table of ["pay_changes", "audit_events where table_name = 'pay_changes'"])
      expect(
        [await seen("owner", table), await seen("auditor", table), await seen("staff", table)],
        table,
      ).toEqual([1, 0, 0]);
    for (const table of ["pay_rules", "pay_changes", "staff_loans", "payroll_dues"])
      await expect(b.as("owner", (tx) => tx.unsafe(`delete from ${b.s}.${table}`))).rejects.toThrow(
        /permission denied/,
      );
  });
});

describe("FIN-97 salary and tax in two currencies", () => {
  it("changes the salary at the rate of the payroll, and an approved payslip never changes", async () => {
    await alone();
    const t = randomUUID();
    await rule(t);
    const who = await employee(500);
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2026-06-20', 'USD', 'LRD', 190)`,
    );
    const run = await prepare("2026-06", {});
    // US$500 at 190 is L$95,000, a year 1,140,000: 96,500 + 85,000 = 181,500, a month 15,125, which is US$79.61.
    expect(await tax(run, who)).toBe(79.61);
    const rates = () => b.value<Row>(`select rates from {s}.payroll_runs where id = $1`, [run]);
    expect(await rates()).toEqual({
      LRD: { rate: 190, divides: true, day: "2026-06-20", source: "list" },
    });
    // At 200: L$100,000, a year 1,200,000, tax 196,500, a month 16,375, US$81.88.
    await prepare("2026-06");
    expect(await tax(run, who)).toBe(81.88);
    // What was entered by hand stays when it is worked out again.
    await prepare("2026-06", {});
    await approve(run);
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2026-06-29', 'USD', 'LRD', 150)`,
    );
    expect(await tax(run, who)).toBe(81.88);
    await expect(prepare("2026-06")).rejects.toThrow("already approved");
    await expect(
      b.rows(
        `update {s}.payslip_lines set amount_minor = 0 where payslip_id in (select id from {s}.payslips where payroll_run_id = $1)`,
        [run],
      ),
    ).rejects.toThrow("read-only");
    await active(t, false);
  });

  it("asks for a rate when there is none, and refuses a payroll that changed since it was opened", async () => {
    await alone();
    const t = randomUUID();
    await rule(t);
    const who = await employee(500);
    const euro = randomUUID();
    await rule(euro, { currency: "EUR" });
    await expect(prepare("2026-07")).rejects.toThrow("Enter the exchange rate from EUR to USD");
    await active(euro, false);
    const run = await prepare("2026-07", { LRD: { rate: 200, divides: true } });
    const print = await b.call<string>("owner", "payroll_print", [run]);
    await b.rows(`update {s}.employees set base_salary_minor = $2 where id = $1`, [who, usd(501)]);
    await expect(b.call("owner", "approve_payroll_run", [run, print])).rejects.toThrow(
      "Something changed",
    );
    await prepare("2026-07");
    await b.call("owner", "approve_payroll_run", [
      run,
      await b.call<string>("owner", "payroll_print", [run]),
    ]);
    await expect(prepare("2027-02").then(approve)).rejects.toThrow("has not started yet");
    await active(t, false);
  });
});

describe("FIN-98 the tax of a year", () => {
  const steps = [
    { from: 0, percent: 0 },
    { from: usd(6_000), percent: 10 },
    { from: usd(12_000), percent: 20 },
  ];
  const yearly = (id: string, o: Row = {}) =>
    rule(id, { currency: "USD", steps, from: "2025-01-01", ...o });
  const year = async (
    salary: number,
    o: {
      way: string;
      more?: Row;
      who?: Row;
      before?: (who: string, t: string) => Promise<unknown>;
      months?: string[];
    },
  ) => {
    await alone();
    const t = randomUUID();
    await yearly(t, { way: o.way, ...o.more });
    const who = await employee(salary, o.who);
    await o.before?.(who, t);
    const found: (number | undefined)[] = [];
    const runs: string[] = [];
    try {
      for (const m of o.months ?? ["2025-10", "2025-11", "2025-12"]) {
        const run = await prepare(m);
        found.push(await tax(run, who));
        await approve(run);
        runs.push(run);
      }
      return { found, last: await slip(runs.at(-1) ?? "", who) };
    } finally {
      // The next test starts with the same months.
      for (const run of runs) await b.call("owner", "reopen_payroll_run", [run, "Next test"]);
      await active(t, false);
    }
  };

  it("counts each month alone, a bonus as the difference it makes to a year", async () => {
    // 1,500 a month is 18,000 a year: 600 + 1,200 = 1,800, a month 150. A bonus of 1,000 on top at 20%.
    const { found } = await year(1_500, {
      way: "month",
      before: (who) => change(who, "2025-11", "bonus", 1_000),
    });
    expect(found).toEqual([150, 350, 150]);
    // 900 a month is 10,800: 480 a year, 40 a month. A bonus of 3,000 goes over the step: 1,200 at 10%, 1,800 at 20%.
    expect(
      (await year(900, { way: "month", before: (who) => change(who, "2025-11", "bonus", 3_000) }))
        .found,
    ).toEqual([40, 520, 40]);
    // A bonus that is not taxed changes nothing.
    expect(
      (
        await year(900, {
          way: "month",
          before: (who) => change(who, "2025-11", "bonus", 3_000, { taxable: false }),
        })
      ).found,
    ).toEqual([40, 40, 40]);
  });

  it("counts the year so far, for somebody who starts in the middle of it", async () => {
    // First month October, the tenth of the year. 1,500 so far is 1,800 for a year: no tax. After November 3,000 is
    // 3,272.73 for a year; after December 4,500, below the first step of 6,000.
    expect((await year(1_500, { way: "so_far", who: { start_date: "2025-10-01" } })).found).toEqual(
      [0, 0, 0],
    );
    // 3,000: October 3,600 for a year; November 6,000 is 6,545.45, 54.55 at 10% for 11 of 12 months = 50;
    // December 9,000: 300, less the 50.
    expect((await year(3_000, { way: "so_far", who: { start_date: "2025-10-01" } })).found).toEqual(
      [0, 50, 250],
    );
    // Month by month the same person pays the tax of 36,000 a year: 600 + 4,800 = 5,400, a month 450.
    expect((await year(3_000, { way: "month", who: { start_date: "2025-10-01" } })).found).toEqual([
      450, 450, 450,
    ]);
  });

  it("takes in what was earned and paid this year before Corex", async () => {
    // Nine months of 3,000 and 4,050 tax. Then 30,000 for ten months is 36,000 a year: 5,400 * 10 / 12 = 4,500.
    const opening = (who: string, t: string) =>
      b.call("accountant", "save_pay_opening", [t, who, "2025-01-01", usd(27_000), usd(4_050)]);
    expect((await year(3_000, { way: "so_far", before: opening })).found).toEqual([450, 450, 450]);
  });

  it("gives tax back when the year asks for less than was kept", async () => {
    // October 36,000 so far for ten months would be 43,200; a month without pay brings the year down.
    const { found } = await year(3_000, {
      way: "so_far",
      before: async (who, t) => {
        await b.call("accountant", "save_pay_opening", [
          t,
          who,
          "2025-01-01",
          usd(27_000),
          usd(4_050),
        ]);
        await change(who, "2025-11", "base", 0, { name: "Days without pay" });
      },
    });
    // November: 30,000 for eleven months is 32,727.27: 600 + 4,145.45 = 4,745.45, of eleven months 4,350; 4,500 was kept.
    // December: 33,000 is 600 + 4,200 = 4,800, less 4,350.
    expect(found).toEqual([450, -150, 450]);
  });

  it("shows the year on the last payslip of somebody who leaves, and settles it if the rule says so", async () => {
    const who = { start_date: "2025-10-01", end_date: "2025-12-15" };
    const before = (id: string) => change(id, "2025-12", "base", 1_500, { name: "Half a month" });
    // 3,000 + 3,000 + 1,500 = 7,500 in the year: 150 of tax. Kept back month by month: 450 + 450 + 150.
    const shown = await year(3_000, { way: "month", who, before });
    expect(shown.found).toEqual([450, 450, 150]);
    expect(shown.last.note).toMatchObject([
      { pay: usd(7_500), due: usd(150), kept: usd(1_050), settled: false },
    ]);
    const settled = await year(3_000, { way: "month", who, before, more: { settle: true } });
    expect(settled.found).toEqual([450, 450, -750]);
    expect(settled.last).toMatchObject({ gross: 1_500, net: 2_250 });
    // Nobody gets a payslip after they left.
    await alone();
    await employee(3_000, { end_date: "2025-10-31" });
    await expect(prepare("2025-11").then(approve)).rejects.toThrow("no active employees");
  });
});

describe("FIN-51 advances and loans", () => {
  it("gives one, takes it back with each payslip, and never more than was given", async () => {
    await alone();
    const who = await employee(300);
    const id = await loan(who, 250, 100, { day: "2026-08-03" });
    expect(await booked(id)).toEqual({ staff_loans: 250 });
    const [aug, sep, oct] = [
      await month("2026-08"),
      await month("2026-09"),
      await month("2026-10"),
    ];
    expect((await slip(aug, who)).net).toBe(200);
    expect((await slip(sep, who)).net).toBe(200);
    expect(await slip(oct, who)).toMatchObject({
      net: 250,
      lines: [
        ["base", 300],
        ["loan", 50],
      ],
    });
    expect(await loanOf(id)).toEqual({ status: "done", back: 250 });
    // The advance was money before; now it is a salary.
    expect(await booked(oct)).toEqual({ salaries: 300, salaries_due: -250, staff_loans: -50 });
    await expect(b.call("accountant", "cancel_money", [id, "Never given"])).rejects.toThrow(
      "paid back already",
    );
  });

  it("takes only what is left of the pay, and money that somebody brings", async () => {
    await alone();
    const who = await employee(80);
    const id = await loan(who, 500, 200, { day: "2026-11-02" });
    const run = await month("2026-11");
    expect((await slip(run, who)).net).toBe(0);
    // Nobody gets money, so nothing waits to be paid.
    expect(await statusOf(run)).toBe("paid");
    const back = randomUUID();
    const bring = (amount: number, key = back) =>
      b.call("accountant", "take_loan_back", [key, id, usd(amount), bank, "2026-12-01"]);
    await bring(400);
    await bring(400);
    expect(await loanOf(id)).toEqual({ status: "open", back: 480 });
    await expect(bring(20.01, randomUUID())).rejects.toThrow("more than what is still open");
    await expect(bring(100)).rejects.toThrow("other details");
    await b.call("accountant", "cancel_money", [back, "Wrong person"]);
    expect(await loanOf(id)).toEqual({ status: "open", back: 80 });
    await b.call("accountant", "change_staff_loan", [id, usd(50), "2027-01-01"]);
    await expect(loan(who, 10, 20)).rejects.toThrow("up to the whole amount");
    await expect(loan(who, 10, 10, { account: lrd })).rejects.toThrow("Choose a USD account");
  });

  it("takes an advance once when two payrolls are approved at the same moment", async () => {
    await alone();
    const who = await employee(300);
    const id = await loan(who, 100, 100, { day: "2026-12-01" });
    const [dec, jan] = [await prepare("2026-12"), await prepare("2027-01")];
    const done = await Promise.allSettled(
      [dec, jan, dec].map((run) =>
        b.meanwhile("owner", (tx) => tx.unsafe(`select ${b.s}.approve_payroll_run($1)`, [run])),
      ),
    );
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(2);
    expect((await slip(dec, who)).net + (await slip(jan, who)).net).toBe(500);
    expect(await loanOf(id)).toEqual({ status: "done", back: 100 });
    for (const run of [jan, dec]) await b.call("owner", "reopen_payroll_run", [run, "Next test"]);
    expect(await loanOf(id)).toEqual({ status: "open", back: 0 });
  });
});

describe("FIN-51 what is owed, and paying it", () => {
  let run = "";
  const [t, s] = [randomUUID(), randomUUID()];
  const at = async (kind: string, currency: string) => {
    const d = (await dues(run)).find(
      (x) => x.currency === currency && (x.kind === kind || x.name === kind),
    );
    if (!d) throw new Error(`No ${kind} in ${currency}`);
    return d;
  };

  it("books the cost and every debt when the payroll is approved", async () => {
    await alone();
    await rule(t, { name: "Income tax" });
    await share(s, { name: "Social security" });
    await employee(500);
    await employee(40_000, { currency: "LRD" });
    run = await month("2026-12");
    // USD: tax 81.88 (above), parts 20 and 30. LRD: 480,000 a year is 6,500 + 42,000 = 48,500, a month 4,041.67; parts 1,600 and 2,400.
    expect((await dues(run)).map((d) => [d.name, d.currency, d.amount, d.base, d.due])).toEqual([
      ["Salaries", "LRD", 34_358.33, 171.79, null],
      ["Salaries", "USD", 398.12, 398.12, null],
      ["Income tax", "LRD", 4_041.67, 20.21, "2027-01-10"],
      ["Income tax", "USD", 81.88, 81.88, "2027-01-10"],
      ["Social security", "LRD", 4_000, 20, "2027-01-10"],
      ["Social security", "USD", 50, 50, "2027-01-10"],
    ]);
    expect(await booked(run)).toEqual({
      salaries: 500,
      "salaries LRD": 200,
      employer_social: 30,
      "employer_social LRD": 12,
      salaries_due: -398.12,
      "salaries_due LRD": -171.79,
      staff_tax_due: -81.88,
      "staff_tax_due LRD": -20.21,
      social_security_due: -50,
      "social_security_due LRD": -20,
    });
    const work = await b.call<{ payroll_dues: Row }>("accountant", "waiting_work");
    expect(work.payroll_dues).toMatchObject({ late: expect.any(Number) as number });
  });

  it("pays staff, with the difference of the rate as a gain or a loss", async () => {
    await expect(payRun(run, { who: "accountant" })).rejects.toThrow("Only the Owner");
    // L$34,358.33 at 250 is 137.43; it was worth 171.79.
    await payRun(run, { rates: { LRD: { rate: 250, divides: true } } });
    expect(await statusOf(run)).toBe("paid");
    const paid = await b.rows<{ id: string; currency: string; memo: string }>(
      `select id, currency, memo from {s}.money_entries where payroll_run_id = $1 and status = 'posted' order by currency`,
      [run],
    );
    expect(paid.map((p) => p.memo)).toEqual([
      "Payroll December 2026 (1 payslip)",
      "Payroll December 2026 (1 payslip)",
    ]);
    expect(await booked(paid[0]?.id ?? "")).toMatchObject({
      "salaries_due LRD": 171.79,
      exchange: -34.36,
    });
    await expect(b.call("owner", "reopen_payroll_run", [run, "Wrong"])).rejects.toThrow(
      "paid already",
    );
    // One payment is cancelled: only that one is open again.
    await b.call("owner", "cancel_money", [paid[1]?.id, "The bank sent it back"]);
    expect(await statusOf(run)).toBe("approved");
    expect([(await at("net", "USD")).paid, (await at("net", "LRD")).paid]).toEqual([0, 34_358.33]);
    const offered = await b.rows(
      `select currency from {s}.payable_salaries where payroll_run_id = $1`,
      [run],
    );
    expect(offered).toEqual([{ currency: "USD" }]);
    await payRun(run);
    expect(
      await b.value(
        `select count(*)::int from {s}.money_entries where payroll_run_id = $1 and status = 'posted'`,
        [run],
      ),
    ).toBe(2);
    expect(await statusOf(run)).toBe("paid");
  });

  it("hands over to the tax office in parts, from another currency, and never too much", async () => {
    const usdTax = await at("Income tax", "USD");
    const lrdTax = await at("Income tax", "LRD");
    await payDue([{ due: usdTax.id, amount: 50 }]);
    await expect(payDue([{ due: usdTax.id, amount: 31.89 }])).rejects.toThrow(
      "more than what is still open",
    );
    await expect(
      payDue([
        { due: usdTax.id, amount: 1 },
        { due: lrdTax.id, amount: 1 },
      ]),
    ).rejects.toThrow("each currency");
    await expect(payDue([{ due: (await at("net", "USD")).id, amount: 1 }])).rejects.toThrow(
      "Choose what to pay",
    );
    await expect(payDue([{ due: usdTax.id, amount: 31.88 }], { amount: 30 })).rejects.toThrow(
      "whole amount",
    );
    // The rest of US$31.88 from the cash in Liberian dollars: L$6,400 at 200 is 32.00, a loss of 0.12.
    const id = await payDue([{ due: usdTax.id, amount: 31.88 }], {
      account: lrd,
      amount: 6_400,
      rate: 200,
    });
    expect(await booked(id)).toMatchObject({ staff_tax_due: 31.88, exchange: 0.12 });
    expect(await b.value(`select memo from {s}.money_entries where id = $1`, [id])).toBe(
      "Income tax, December 2026",
    );
    await b.call("accountant", "cancel_money", [id, "Paid twice"]);
    expect((await at("Income tax", "USD")).paid).toBe(50);
  });

  it("is paid once, also when it is sent twice or by two people at the same moment", async () => {
    const d = await at("Social security", "USD");
    const id = randomUUID();
    const send = (key: string) =>
      b.meanwhile("accountant", (tx) =>
        tx.unsafe(`select ${b.s}.pay_payroll_dues($1, $2::jsonb, $3, $4, '2027-01-10')`, [
          key,
          [{ due: d.id, amount: usd(50) }] as never,
          bank,
          usd(50),
        ]),
      );
    const done = await Promise.allSettled([send(id), send(id), send(randomUUID())]);
    expect(done.filter((x) => x.status === "fulfilled").length).toBeLessThanOrEqual(2);
    expect((await at("Social security", "USD")).paid).toBe(50);
    expect(
      await b.value(
        `select count(*)::int from {s}.money_entries where for_kind = 'payroll_due' and memo like 'Social%' and status = 'posted'`,
      ),
    ).toBe(1);
  });

  it("counts on paid basis when the money moves", async () => {
    // Social security of 50: 20 of the employee is salary, 30 is the employer's own cost.
    const lines = await b.rows(
      `select c.key, (p.base_debit_minor / 100.0)::float as amount from {s}.paid_lines p join {s}.chart_accounts c on c.id = p.account_id
       join {s}.journal_entries e on e.id = p.entry_id join {s}.money_entries m on m.id = e.source_id
       where m.memo like 'Social%' and m.status = 'posted' order by c.key`,
    );
    expect(lines).toEqual([
      { key: "employer_social", amount: 30 },
      { key: "salaries", amount: 20 },
    ]);
    await checkReports(b, "2025-01-01", "2027-01-15");
  });

  it("gives an open debt in foreign money its value at the end of a month", async () => {
    // L$4,041.67 of tax and L$4,000 of social security at 100: 40.42 - 20.21 and 40 - 20.
    await b.rows(
      `insert into {s}.exchange_rates (date, from_currency, to_currency, rate) values ('2026-12-31', 'USD', 'LRD', 100)`,
    );
    await b.rows(
      `select {s}.value_documents('2026-12-01', (select array_agg(id) from {s}.payroll_dues where run_id = $1 and status = 'open'
      and kind = 'rule' and currency = 'LRD'))`,
      [run],
    );
    const off = await b.rows(
      `select (sum(l.base_credit_minor - l.base_debit_minor) / 100.0)::float as amount from {s}.journal_lines l
       join {s}.journal_entries e on e.id = l.entry_id where e.kind = 'revaluation' and l.entry_date = '2026-12-31'
         and l.document_id in (select id from {s}.payroll_dues where run_id = $1)`,
      [run],
    );
    expect(off).toEqual([{ amount: 40.21 }]);
    await checkReports(b, "2025-01-01", "2027-01-15");
  });

  it("goes back to a draft when nothing of it is paid, and leaves the books as before", async () => {
    await alone();
    const who = await employee(1_000);
    const id = await loan(who, 100, 100, { day: "2027-01-04" });
    const jan = await month("2027-01");
    await expect(b.call("owner", "reopen_payroll_run", [jan, " "])).rejects.toThrow(
      "Write down why",
    );
    await expect(
      b.call("accountant", "reopen_payroll_run", [jan, "The salary was wrong"]),
    ).rejects.toThrow();
    await b.call("owner", "reopen_payroll_run", [jan, "The salary was wrong"]);
    expect(await booked(jan)).toEqual({});
    expect([await statusOf(jan), await loanOf(id)]).toEqual(["draft", { status: "open", back: 0 }]);
    await b.rows(`update {s}.employees set base_salary_minor = $2 where id = $1`, [
      who,
      usd(1_100),
    ]);
    await month("2027-01");
    expect(await booked(jan)).toMatchObject({ salaries: 1_100, staff_loans: -100 });
    expect(
      await b.value(
        `select reason from {s}.audit_events where table_name = 'payroll_runs' and reason is not null limit 1`,
      ),
    ).toBe("Next test");
    await active(t, false);
    await active(s, false);
  });

  it("books in the month it is approved in when the month of the salary is closed", async () => {
    await alone();
    await employee(100);
    const feb = await b.value(`select id from {s}.payroll_runs where period_month = '2026-02-01'`);
    expect(await b.value(`select booked_on::text from {s}.payroll_runs where id = $1`, [feb])).toBe(
      "2026-02-28",
    );
    await b.rows(`select {s}.ensure_month('2025-09-01')`);
    await b.rows(`update {s}.months set state = 'closed' where month = '2025-09-01'`);
    const run = await month("2025-09");
    expect(await b.value(`select booked_on::text from {s}.payroll_runs where id = $1`, [run])).toBe(
      "2027-01-15",
    );
  });
});

describe("a payroll that was approved before", () => {
  it("is paid the way it was: the money is the cost", async () => {
    await alone();
    await employee(700);
    const run = await prepare("2025-08");
    await b.sql.begin(async (tx) => {
      await tx.unsafe(`select set_config('corex.payroll_workflow', 'on', true)`);
      await tx.unsafe(`update ${b.s}.payroll_runs set status = 'approved' where id = $1`, [run]);
    });
    await expect(payRun(run)).rejects.toThrow("Choose a cost category");
    await b.call("owner", "pay_payroll_run", [
      run,
      "2027-01-10",
      await b.account("salaries"),
      { USD: bank },
      {},
    ]);
    const [money] = await b.rows<{ id: string }>(
      `select id from {s}.money_entries where payroll_run_id = $1`,
      [run],
    );
    expect(await booked(money?.id ?? "")).toMatchObject({ salaries: 700 });
    expect(await statusOf(run)).toBe("paid");
    await b.call("owner", "cancel_money", [money?.id, "Wrong day"]);
    expect(await statusOf(run)).toBe("approved");
    await b.call("owner", "pay_payroll_run", [
      run,
      "2027-01-11",
      await b.account("salaries"),
      { USD: bank },
      {},
    ]);
    expect(await statusOf(run)).toBe("paid");
  });
});
