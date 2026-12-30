// The part of the Finance demo about salaries: income tax with steps and social security the way Liberia has
// them, a loan and an advance, a bonus, and a year of payrolls. The tax office and social security are paid the
// month after; the pension of the last months still waits.
import { randomUUID } from "node:crypto";
import { addDays, asUser, day, type SeedContext } from "./seed.ts";

/** What Liberia asks for, as in apps/finance/content/countries.ts: an accountant has to confirm it. */
const RULES = [
  {
    name: "Income tax",
    authority: "Liberia Revenue Authority",
    kind: "steps",
    owed: "staff_tax_due",
    steps: [
      { from: 0, percent: 0 },
      { from: 7_000_000, percent: 5 },
      { from: 20_000_000, percent: 15 },
      { from: 80_000_000, percent: 25 },
    ],
    due_day: 10,
    paidOn: 8,
    source: "PwC Worldwide Tax Summaries, Liberia",
  },
  {
    name: "Social security",
    authority: "NASSCORP",
    kind: "share",
    owed: "social_security_due",
    employee: 4,
    employer: 6,
    due_day: null,
    paidOn: 5,
    source: "PwC Worldwide Tax Summaries, Liberia",
  },
] as const;

export async function seedPayroll(
  ctx: SeedContext,
  use: {
    owner: string;
    employees: { id: string; currency: string }[];
    /** Where salaries and taxes are paid from, by currency. */
    accounts: Record<string, string>;
    /** The first and the last day of each month, the oldest first. */
    months: { from: string; to: string }[];
  },
): Promise<void> {
  const { tx, schema: s } = ctx;
  const { employees, months, accounts } = use;
  const today = day();
  const call = async (fn: string, args: unknown[]) => {
    const isJson = (a: unknown) => typeof a === "object" && a !== null;
    const places = args.map((a, i) => `$${i + 1}${isJson(a) ? "::text::jsonb" : ""}`);
    const [row] = await tx.unsafe<{ v: string }[]>(
      `select ${s}.${fn}(${places.join(", ")}) as v`,
      args.map((a) => (isJson(a) ? JSON.stringify(a) : a)) as never[],
    );
    return row?.v ?? "";
  };
  const loan = (at: number, back: number, o: Record<string, unknown>) => {
    const who = employees[at];
    const month = months.at(-back);
    if (!who || !month) throw new Error("The demo has too few employees or months.");
    return call("give_staff_loan", [
      randomUUID(),
      {
        employee: who.id,
        account: accounts[who.currency],
        day: addDays(month.from, 4),
        first_month: month.from,
        ...o,
      },
    ]);
  };

  await asUser(ctx, use.owner, async () => {
    for (const { paidOn: _paidOn, ...rule } of RULES)
      await call("save_pay_rule", [
        randomUUID(),
        { ...rule, from: months[0]?.from, currency: "LRD" },
      ]);
    await loan(9, 5, { kind: "loan", amount: 3_000_000, monthly: 500_000, note: "School fees" });
    await loan(3, 2, { kind: "advance", amount: 15_000, monthly: 5_000 });
    for (const who of employees.slice(0, 2))
      await call("save_pay_change", [
        randomUUID(),
        {
          employee: who.id,
          month: months.at(-1)?.from,
          kind: "bonus",
          name: "Sales bonus",
          amount: 5_000,
        },
      ]);

    for (const [i, month] of months.entries()) {
      const run = await call("prepare_payroll_run", [month.from]);
      await call("approve_payroll_run", [run]);
      await call("pay_payroll_run", [run, month.to, null, accounts]);
      const next = addDays(month.to, 1);
      const dues = await tx.unsafe<
        { id: string; name: string; currency: string; amount: number }[]
      >(
        `select id, name, currency, amount_minor::float8 as amount from ${s}.payroll_dues
         where run_id = $1 and kind <> 'net' order by name, currency`,
        [run],
      );
      for (const due of dues) {
        const rule = RULES.find((r) => r.name === due.name);
        const on = addDays(next, (rule?.paidOn ?? 20) - 1);
        // The pension has no last day; the last two months of it wait.
        if (on > today || (!rule && i >= months.length - 2)) continue;
        await call("pay_payroll_dues", [
          randomUUID(),
          [{ due: due.id, amount: due.amount }],
          accounts[due.currency],
          due.amount,
          on,
          null,
        ]);
      }
    }
  });
}
