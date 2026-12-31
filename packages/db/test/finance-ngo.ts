// An NGO for tests: a bank account, one donor, and the steps every test of grants needs.
import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { openBusiness, type Person, type Row } from "./finance-helpers.ts";

export const usd = (n: number) => Math.round(n * 100);

/** An NGO with a bank account and one donor, and the steps every test needs. */
export async function openNgo(prefix: string, opening = 0) {
  const b = await openBusiness(prefix, { kind: "ngo", start: "2026-01-01" });
  await b.rows(`select {s}.set_package('ngo')`);
  const account = async (name: string, currency = "USD", minor = 0, rate: number | null = null) => {
    const id = randomUUID();
    await b.call("owner", "add_money_account", [
      id,
      name,
      "bank",
      currency,
      minor,
      "2026-01-01",
      rate,
      false,
    ]);
    return id;
  };
  const bank = await account("Main bank", "USD", usd(opening));
  const contact = async (name: string, type = "customer") => {
    const id = randomUUID();
    await b.rows(`insert into {s}.counterparties (id, name, type) values ($1, $2, $3)`, [
      id,
      name,
      type,
    ]);
    return id;
  };
  const donor = await contact("Nordic Water Fund");
  const supplier = await contact("Tubman Hardware", "vendor");
  const code = (c: string) => b.value(`select id from {s}.chart_accounts where code = $1`, [c]);
  const [grants, donations, supplies, training, rent] = (await Promise.all(
    ["4000", "4010", "5000", "5010", "6100"].map(code),
  )) as [string, string, string, string, string];
  const projectOf = (grant: string) =>
    b.value(`select id from {s}.projects where grant_id = $1`, [grant]);
  /** A grant with its own project; gives back both. */
  const grant = async (name: string, amount: number | null, o: Row = {}) => {
    const id = randomUUID();
    await b.call("accountant", "save_grant", [
      id,
      {
        name,
        contact: donor,
        amount: amount === null ? null : usd(amount),
        kind: amount === null ? "gift" : "grant",
        ...o,
      },
    ]);
    return { id, project: await projectOf(id) };
  };
  type Money = {
    project?: string | null;
    account?: string;
    date?: string;
    category?: string;
    who?: Person;
    rate?: number;
    id?: string;
  };
  const money = async (kind: "in" | "out", amount: number, o: Money = {}) => {
    const id = o.id ?? randomUUID();
    await b.call(o.who ?? "accountant", "record_money", [
      id,
      kind,
      o.date ?? "2027-01-05",
      o.account ?? bank,
      usd(amount),
      [
        {
          account: o.category ?? (kind === "in" ? grants : supplies),
          amount: usd(amount),
          project: o.project ?? null,
        },
      ],
      kind === "in" ? donor : null,
      null,
      null,
      o.rate ?? null,
    ]);
    return id;
  };
  const bill = async (
    lines: { price: number; project?: string | null; account?: string }[],
    date = "2027-01-05",
  ) => {
    const id = randomUUID();
    await b.call("accountant", "save_bill", [
      id,
      {
        contact: supplier,
        currency: "USD",
        date,
        lines: lines.map((l) => ({
          description: "Rent",
          quantity: 1,
          price: usd(l.price),
          account: l.account ?? rent,
          project: l.project ?? null,
        })),
      },
    ]);
    await b.call("accountant", "book_bill", [id, true]);
    return id;
  };
  const payBill = async (
    id: string,
    amount: number,
    date = "2027-01-10",
    who: Person = "accountant",
  ) => {
    const payment = randomUUID();
    await b.call(who, "pay_supplier", [
      payment,
      supplier,
      usd(amount),
      "bank",
      bank,
      date,
      [{ bill: id, amount: usd(amount) }],
    ]);
    return payment;
  };
  const transfer = async (from: string, to: string, amount: number, who: Person = "accountant") => {
    const id = randomUUID();
    await b.call(who, "move_money", [id, "2027-01-08", from, to, usd(amount)]);
    return id;
  };
  /** Income, cost, what waits and what the donor owes, for one grant. */
  const state = async (id: string, basis = "billed") => {
    const [row] = await b.rows<Record<string, number>>(
      `select
         (coalesce(sum(l.base_credit_minor - l.base_debit_minor) filter (where c.type = 'income'), 0) / 100.0)::float as income,
         (coalesce(sum(l.base_debit_minor - l.base_credit_minor) filter (where c.type = 'cost'), 0) / 100.0)::float as cost,
         (coalesce(sum(l.base_credit_minor - l.base_debit_minor) filter (where c.key = 'grants_ahead'), 0) / 100.0)::float as ahead,
         (coalesce(sum(l.base_debit_minor - l.base_credit_minor) filter (where c.key = 'grants_owed'), 0) / 100.0)::float as owed
       from {s}.journal_lines l join {s}.chart_accounts c on c.id = l.account_id
       where l.grant_id = $1 and ($2 = 'billed' or not l.only_billed)`,
      [id, basis],
    );
    return row;
  };
  const here = async (id: string) =>
    Number(await b.value(`select {s}.grant_money($1)`, [id])) / 100;
  /** FIN-64, and what is between the grants and the own money is always nothing. */
  const equal = async () => {
    expect(
      await b.rows(
        `select l.entry_id, l.grant_id from {s}.journal_lines l group by 1, 2
         having sum(l.base_debit_minor) <> sum(l.base_credit_minor)`,
      ),
    ).toEqual([]);
    expect(
      await b.rows(
        `select l.entry_id from {s}.journal_lines l join {s}.chart_accounts c on c.id = l.account_id and c.key = 'grants_between'
         group by 1 having sum(l.base_debit_minor) <> sum(l.base_credit_minor)`,
      ),
    ).toEqual([]);
  };
  const close = async () => {
    await equal();
    await b.close();
  };
  return {
    ...b,
    close,
    bank,
    donor,
    supplier,
    grants,
    donations,
    supplies,
    training,
    rent,
    account2: account,
    grant,
    money,
    bill,
    payBill,
    transfer,
    state,
    here,
    code,
  };
}
export type Ngo = Awaited<ReturnType<typeof openNgo>>;
