import { type Currency, isCurrency, MoneyError, parseMajor } from "@corex/core/money";
import { z } from "zod";
import { rows, selectAll } from "@corex/product/queries";
import type { FinanceDb } from "./supabase";

export const METHODS = {
  cash: "Cash",
  bank: "Bank transfer",
  mobile_money: "Mobile money",
  other: "Other",
} as const;

export type AccountRow = {
  id: string;
  name: string;
  type: "cash" | "bank" | "mobile_money";
  currency: Currency;
  opening_balance_minor: number;
  opened_on: string;
  active: boolean;
  /** Null when the member cannot see every entry (Staff). */
  balance_minor: number | null;
  /** The same in the main currency, as it is in the books. */
  base_minor: number | null;
};

const numberOrNull = (v: number | null) => (v === null ? null : Number(v));

/** Cash boxes, banks and mobile money with their balances, by name. Not what staff hold. */
export async function loadAccounts(db: FinanceDb): Promise<AccountRow[]> {
  const [accounts, balances] = await Promise.all([
    db
      .from("accounts")
      .select("id, name, type, currency, opening_balance_minor, opened_on, active")
      .neq("type", "staff")
      .order("name")
      .then(rows),
    db.from("account_balances").select("account_id, balance_minor, base_minor").then(rows),
  ]);
  const byId = new Map(
    balances.map((b) => [
      b.account_id,
      { balance: numberOrNull(b.balance_minor), base: numberOrNull(b.base_minor) },
    ]),
  );
  return accounts.map((a) => ({
    ...a,
    type: a.type as AccountRow["type"],
    currency: a.currency as Currency,
    opening_balance_minor: Number(a.opening_balance_minor),
    balance_minor: byId.get(a.id)?.balance ?? null,
    base_minor: byId.get(a.id)?.base ?? null,
  }));
}

/** Money a person holds to buy something, in one currency (FIN-72). */
export type StaffMoneyRow = {
  id: string;
  person: string;
  holder: string | null;
  currency: string;
  balance: number;
  base: number;
};

/** What people hold now, by name. Staff see only their own. */
export async function loadStaffMoney(db: FinanceDb): Promise<StaffMoneyRow[]> {
  return selectAll((from, to) => db.rpc("staff_money").order("person").order("id").range(from, to));
}

export type CategoryRow = {
  id: string;
  name: string;
  type: "income" | "cost";
  /** The accounts the system itself needs, such as "sales" and "salaries". */
  key: string | null;
  /** Offered in the everyday forms. */
  active: boolean;
};

/** The income and cost accounts of the chart: what people call categories. */
export async function loadCategories(db: FinanceDb): Promise<CategoryRow[]> {
  const data = rows(
    await db
      .from("chart_accounts")
      .select("id, name, type, key, everyday, active")
      .in("type", ["income", "cost"])
      .order("name"),
  );
  return data.map(({ everyday, ...c }) => ({
    ...c,
    type: c.type as CategoryRow["type"],
    active: c.active && everyday,
  }));
}

export type CounterpartyRow = {
  id: string;
  name: string;
  type: "customer" | "vendor" | "both";
  phone: string | null;
  email: string | null;
  address: string | null;
  tax_number: string | null;
  note: string | null;
  /** Offered in the forms. */
  active: boolean;
};

export async function loadCounterparties(db: FinanceDb): Promise<CounterpartyRow[]> {
  const data = await selectAll((from, to) =>
    db
      .from("counterparties")
      .select("id, name, type, phone, email, address, tax_number, note, active")
      .order("name")
      .order("id")
      .range(from, to),
  );
  return data.map((c) => ({ ...c, type: c.type as CounterpartyRow["type"] }));
}

/** A money amount typed in major units ("1,250.50") as minor units, for `currency`. */
export function toMinor(input: string, currency: string): number {
  if (!isCurrency(currency)) throw new MoneyError("Unknown currency");
  return Number(parseMajor(input.replace(/,/g, ""), currency).amountMinor);
}

/** Form field: an amount greater than zero, kept as typed for conversion per currency. */
export const amountText = z
  .string({ error: "Enter the amount" })
  .trim()
  .regex(/^\d{1,3}(,?\d{3})*(\.\d{1,2})?$/, "Enter an amount like 1250.50")
  .refine((v) => Number(v.replace(/,/g, "")) > 0, "The amount must be greater than zero");
