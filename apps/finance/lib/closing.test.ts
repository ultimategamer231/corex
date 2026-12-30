import { describe, expect, it, vi } from "vitest";

vi.mock("./session", () => ({}));
vi.mock("./org", () => ({}));

const { isClosed, monthsOf } = await import("./closing");
const { keptRows } = await import("./closing-report");
type Kept = import("./closing").Kept;
type Account = import("./closing").KeptAccount;

describe("the months of a year", () => {
  const now = new Date();
  const past = new Date(now.getTime() - 1000).toISOString();
  const soon = new Date(now.getTime() + 86_400_000).toISOString();
  const month = (m: string, state: string, open_until: string | null = null) =>
    ({ month: m, state, open_until }) as Parameters<typeof monthsOf>[1][number];

  it("names each month for what it is, also in a year that starts in July", () => {
    const list = monthsOf(
      { starts_on: "2026-07-01" },
      [
        month("2026-09-01", "closed"),
        month("2026-10-01", "open", soon),
        month("2026-11-01", "open"),
      ],
      { booksStart: "2026-08-15", today: "2027-01-31", next: "2026-11-01" },
    );
    expect(list.map((m) => `${m.month.slice(0, 7)} ${m.state}`)).toEqual([
      "2026-07 before",
      // The books begin in the middle of it.
      "2026-08 open",
      "2026-09 closed",
      "2026-10 opened",
      "2026-11 ready",
      "2026-12 open",
      "2027-01 running",
      "2027-02 later",
      "2027-03 later",
      "2027-04 later",
      "2027-05 later",
      "2027-06 later",
    ]);
  });

  it("is closed again once the three days are over, before anything touches it (FIN-34)", () => {
    expect(isClosed(month("2026-10-01", "open", past))).toBe(true);
    expect(isClosed(month("2026-10-01", "open", soon))).toBe(false);
    expect(isClosed(undefined)).toBe(false);
  });
});

describe("the figures that were kept", () => {
  const account = (code: string, name: string, type: Account["type"], moved: number, balance = 0) =>
    ({ id: code, code, name, type, section: "", moved, balance }) as Account;
  const kept = (...accounts: Account[]) => ({ accounts }) as unknown as Kept;
  const at = { month: "October 2026", day: "31 Oct 2026" };
  const first = kept(
    account("1000", "Bank", "asset", 7_000, 107_000),
    account("3000", "Starting balances", "equity", 0, -100_000),
    account("4000", "Sales", "income", -10_000, -10_000),
    account("6100", "Rent", "cost", 3_000, 3_000),
  );

  it("agree on both sides", () => {
    const rows = keptRows(first, null, at);
    const amount = (label: string) =>
      JSON.stringify(rows.find((r) => r.cells[0] === label)?.cells[1]);
    expect(amount("Profit")).toContain("7000");
    expect(amount("Everything it has")).toBe(amount("What it owes and the owner together"));
  });

  it("stand beside the version before, also an account only one of them has (FIN-35)", () => {
    const second = kept(
      ...first.accounts,
      account("2150", "Costs without a bill yet", "liability", -500, -500),
      account("6110", "Electricity", "cost", 500, 500),
    );
    const rows = keptRows(second, first, at);
    expect(rows.every((r) => r.look === "head" || r.cells.length === 4)).toBe(true);
    const power = JSON.stringify(rows.find((r) => r.cells[0] === "Electricity")?.cells);
    expect(power).toContain("500");
    const taken = keptRows(first, second, at).find((r) => r.cells[0] === "Electricity");
    expect(JSON.stringify(taken?.cells)).toContain("-500");
  });
});
