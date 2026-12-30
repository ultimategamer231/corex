// @vitest-environment node
// Starting balances (FIN-13) and the files they come from (FIN-29).
import { buildXlsx, zip } from "@corex/core/xlsx";
import { describe, expect, it } from "vitest";
import { words } from "@/words";
import { type Draft, type LineRow, type OpenRow, startingWork } from "./starting";
import { dayOf, FileProblem, readBalances, readOpen } from "./starting-files";

const E = words.starting.errors;
const US = { main: "USD", country: "LR" };
const account = (id: string, code: string, name: string, key: string | null = null) => ({
  id,
  code,
  name,
  key,
  currency: null as string | null,
});
const CHART = [
  account("cash", "1000", "Cash box"),
  account("lrd", "1001", "Mobile money"),
  account("loan", "2300", "Loans"),
  account("own", "3000", "Starting balances", "opening"),
  account("cust", "1100", "Customers", "customers"),
  account("supp", "2000", "Suppliers", "suppliers"),
];
const csv = (text: string) => Buffer.from(text, "utf8");

describe("what would be booked", () => {
  const line = (l: Partial<LineRow>): LineRow => ({
    key: l.key ?? "a",
    account: "cash",
    currency: "USD",
    debit: "",
    credit: "",
    worth: "",
    ...l,
  });
  const bill = (o: Partial<OpenRow>): OpenRow => ({
    key: "o",
    name: "Kollie",
    number: "77",
    date: "2025-12-01",
    due: "",
    currency: "USD",
    amount: "10",
    ...o,
  });
  const c = { ...US, day: "2026-01-01", customers: "cust", suppliers: "supp" };
  const work = (d: Partial<Draft>) =>
    startingWork({ lines: [], open: [], bills: [], worths: {}, ...d }, c);

  it("adds what customers owe from their invoices, in each currency", () => {
    const w = work({
      lines: [
        line({ debit: "1,250.50" }),
        line({ key: "b", account: "lrd", currency: "LRD", debit: "19,000", worth: "100" }),
        line({ key: "c", account: "own", credit: "1,410.50" }),
        line({ key: "empty", account: "" }),
      ],
      open: [bill({}), bill({ key: "p", number: "78", currency: "LRD", amount: "9500" })],
      worths: { LRD: "50" },
    });
    expect(w.problems.size).toBe(0);
    expect([w.debit, w.credit]).toEqual([141_050, 141_050]);
    expect(w.lines).toEqual([
      { account: "cash", currency: "USD", debit: 125_050 },
      { account: "lrd", currency: "LRD", debit: 1_900_000, base: 10_000 },
      { account: "own", currency: "USD", credit: 141_050 },
      { account: "cust", currency: "USD", debit: 1_000 },
      { account: "cust", currency: "LRD", debit: 950_000, base: 5_000 },
    ]);
  });

  it("adds what the business owes from its open bills, on the other side", () => {
    const w = work({
      lines: [line({ debit: "60" })],
      open: [bill({})],
      bills: [bill({ key: "s", name: "Cement House", currency: "LRD", amount: "9500" })],
      worths: { bills_LRD: "70" },
    });
    expect(w.problems.size).toBe(0);
    expect(w.lines.slice(1)).toEqual([
      { account: "cust", currency: "USD", debit: 1_000 },
      { account: "supp", currency: "LRD", credit: 950_000, base: 7_000 },
    ]);
    expect([w.debit, w.credit]).toEqual([7_000, 7_000]);
    expect(w.bills.list).toMatchObject([{ name: "Cement House", amount: 950_000 }]);
    // Its worth is asked for beside that of the customers.
    expect([...work({ bills: [bill({ currency: "LRD" })] }).problems.keys()]).toEqual([
      "worth_bills_LRD",
    ]);
    expect([...work({ bills: [bill({ name: "" })] }).problems.values()]).toEqual([E.supplier]);
  });

  it("says for every row what is missing, and books nothing of it", () => {
    const why = (d: Partial<Draft>) => [...work(d).problems.values()][0];
    expect(why({ lines: [line({ account: "", debit: "5" })] })).toBe(E.account);
    expect(why({ lines: [line({ debit: "5", credit: "5" })] })).toBe(E.oneSide);
    expect(why({ lines: [line({})] })).toBe(E.oneSide);
    expect(why({ lines: [line({ debit: "5.001" })] })).toBe(E.amount);
    expect(why({ lines: [line({ debit: "-5" })] })).toBe(E.amount);
    expect(why({ lines: [line({ currency: "LRD", debit: "5" })] })).toBe(E.worth);
    expect(why({ lines: [line({ currency: "XXX", debit: "5" })] })).toBe(E.currency);
    expect(why({ open: [bill({ name: " " })] })).toBe(E.name);
    expect(why({ open: [bill({ number: "" })] })).toBe(E.number);
    expect(why({ open: [bill({ date: "2026-01-02" })] })).toBe(E.date);
    expect(why({ open: [bill({ due: "2025-11-30" })] })).toBe(E.due);
    expect(why({ open: [bill({ currency: "LRD" })] })).toBe(E.worth);
    expect(work({ open: [bill({ currency: "LRD" })] }).lines).toEqual([]);
  });
});

describe("a file of balances", () => {
  it("finds the columns under a heading and the accounts by code, name or both", () => {
    const { rows, leftOut } = readBalances(
      "trial.csv",
      csv(
        'Example Traders\nTrial balance,31/12/2025\n\nAccount code,Account name,Debit,Credit\n1000,Petty cash,"1,250.50",0.00\n,Loans,,500\n,2300 - Loans,,"1.00"\n,Old van,"3,000",\n1100,Trade debtors,700,\n2000,,,50\n,Cash box,abc1,\n,TOTAL,"4,950.50",551\n',
      ),
      CHART,
      US,
    );
    expect(rows).toMatchObject([
      { account: "cash", debit: "1250.50", credit: "", currency: "USD" },
      { account: "loan", debit: "", credit: "500.00" },
      { account: "loan", credit: "1.00" },
      { account: "", unknown: "Old van", debit: "3000.00" },
    ]);
    expect(leftOut).toEqual([
      { line: 9, why: E.customers },
      { line: 10, why: E.suppliers },
      { line: 11, why: E.readAmount },
    ]);
  });

  it("reads the empty file of this app after it was filled in with Excel", () => {
    const file = buildXlsx({
      name: "Balances",
      columns: ["Code", "Account", "Currency", "Debit", "Credit", "Worth (USD)"],
      rows: [
        ["1000", "Cash box", "USD", 0.1 + 0.2, "", ""],
        ["1001", "Mobile money", "LRD", 19000.5, "", 100],
        ["2300", "Loans", "USD", "", 100.3, ""],
      ],
    });
    expect(readBalances("a.xlsx", file, CHART, US).rows).toMatchObject([
      { account: "cash", debit: "0.30" },
      { account: "lrd", currency: "LRD", debit: "19000.50", worth: "100.00" },
      { account: "loan", credit: "100.30" },
    ]);
  });

  it("reads amounts the way the country writes them", () => {
    const read = (country: string, amount: string) =>
      readBalances("a.csv", csv(`Account;Debit;Credit\nCash box;${amount};\n`), CHART, {
        main: "EUR",
        country,
      });
    expect(read("DE", "1.250,50").rows[0]?.debit).toBe("1250,50");
    expect(read("DE", "1250.50").leftOut).toHaveLength(1);
    expect(read("LR", "1250.50").rows[0]?.debit).toBe("1250.50");
  });

  it("does no harm with a harmful file: nothing runs, and it is refused in plain words", () => {
    const refused = (name: string, data: Buffer) => () => readBalances(name, data, CHART, US);
    expect(refused("a.csv", csv("just,words\n1,2\n"))).toThrow(FileProblem);
    expect(refused("a.exe", csv("Account,Debit,Credit\nCash box,1,\n"))).toThrow(E.file);
    expect(refused("a.csv", Buffer.from([0x4d, 0x5a, 0, 0, 1, 2]))).toThrow(E.file);
    expect(refused("a.csv", csv('Account,Debit,Credit\n"open'))).toThrow(E.unreadable);
    expect(refused("a.xlsx", zip([["evil.txt", "x"]]))).toThrow(/not an Excel file/);
    expect(refused("a.csv", csv(`Account,Debit,Credit\n${"Cash box,1,\n".repeat(2001)}`))).toThrow(
      E.rows,
    );
    // A small file that unpacks to 40 MB.
    const bomb = zip([
      ["xl/workbook.xml", "<workbook/>"],
      ["xl/worksheets/sheet1.xml", " ".repeat(40_000_000)],
    ]);
    expect(refused("a.xlsx", bomb)).toThrow(/too large/);
    // A formula is a text like any other, and only what it had worked out is read.
    const formula = csv('Account,Debit,Credit\n"=HYPERLINK(""http://x"")",5,\nCash box,=1+1,\n');
    const { rows, leftOut } = readBalances("a.csv", formula, CHART, US);
    expect(rows).toMatchObject([{ account: "", unknown: '=HYPERLINK("http://x")', debit: "5.00" }]);
    expect(leftOut).toEqual([{ line: 3, why: E.readAmount }]);
  });
});

describe("a file of unpaid invoices", () => {
  it("reads customers, days and amounts", () => {
    const { rows, leftOut } = readOpen(
      "open",
      "open.csv",
      csv(
        "Customer name,Invoice number,Invoice date,Due date,Currency,Balance due\nKollie,77,01/12/2025,31/12/2025,,120\nToe,A-1,2025-11-05,,LRD,5000\nToe,A-2,31/02/2025,,,1\nTotal,,,,,121\n",
      ),
      US,
    );
    expect(rows).toMatchObject([
      { name: "Kollie", number: "77", date: "2025-12-01", due: "2025-12-31", currency: "USD" },
      { name: "Toe", number: "A-1", date: "2025-11-05", due: "", currency: "LRD" },
    ]);
    expect(leftOut).toEqual([{ line: 4, why: E.readDate }]);
  });

  it("reads the bills of suppliers", () => {
    const { rows } = readOpen(
      "bills",
      "bills.csv",
      csv("Supplier,Bill no,Bill date,Pay by,Open amount\nCement House,C-9,20/12/2025,,75.5\n"),
      US,
    );
    expect(rows).toMatchObject([{ name: "Cement House", number: "C-9", amount: "75.50" }]);
    expect(() => readOpen("bills", "a.csv", csv("a,b\n1,2\n"), US)).toThrow(E.columnsBills);
  });

  it("reads days as the country and Excel write them", () => {
    expect(dayOf("03/04/2026", "LR", false)).toBe("2026-04-03");
    expect(dayOf("03/04/2026", "US", false)).toBe("2026-03-04");
    expect(dayOf("3.4.26", "DE", false)).toBe("2026-04-03");
    expect(dayOf("31 Mar 2026", "LR", false)).toBe("2026-03-31");
    expect(dayOf("46000", "LR", true)).toBe("2025-12-09");
    expect(dayOf("30/02/2026", "LR", false)).toBeNull();
    expect(dayOf("soon", "LR", false)).toBeNull();
  });
});
