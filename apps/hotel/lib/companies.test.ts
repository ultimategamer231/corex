import { describe, expect, it } from "vitest";
import { type Invoice, invoiceLooks, monthEnd, paysWords, statement } from "./companies";

const invoice = (id: string, month: string, more: Partial<Invoice> = {}): Invoice => ({
  id,
  month,
  sent_at: null,
  due: null,
  balance_minor: 10_000,
  open_minor: 10_000,
  ...more,
});
const sent = (due: string) => ({ sent_at: "2027-01-02T09:00:00Z", due });

describe("company accounts", () => {
  it("knows the end of a month", () => {
    expect(["2027-01-01", "2027-02-01", "2028-02-01", "2027-12-01"].map(monthEnd)).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2028-02-29",
      "2027-12-31",
    ]);
  });

  it("says what each invoice waits for", () => {
    const looks = invoiceLooks(
      [
        invoice("now", "2027-03-01"),
        invoice("over", "2027-02-01"),
        invoice("due", "2027-01-01", sent("2027-03-20")),
        invoice("late", "2026-12-01", sent("2027-02-01")),
        invoice("paid", "2026-11-01", { ...sent("2027-01-01"), balance_minor: 0, open_minor: 0 }),
        invoice("look", "2026-10-01", { ...sent("2027-01-01"), open_minor: 0 }),
      ],
      "2027-03-05",
    );
    expect(Object.fromEntries([...looks].map(([id, l]) => [id, l.label]))).toEqual({
      now: "Still counting",
      over: "Ready to send",
      due: "Due Sat 20 Mar",
      late: "Late since Mon 1 Feb",
      paid: "Paid",
      look: "Money to check",
    });
  });

  it("uses what was paid ahead for the oldest invoice", () => {
    const looks = invoiceLooks(
      [
        invoice("a", "2026-11-01", {
          ...sent("2027-01-01"),
          balance_minor: -12_000,
          open_minor: -12_000,
        }),
        invoice("b", "2026-12-01", sent("2027-01-20")),
        invoice("c", "2027-01-01", sent("2027-03-20")),
      ],
      "2027-02-05",
    );
    expect(looks.get("b")?.label).toBe("Paid ahead");
    expect(looks.get("c")?.label).toBe("Due Sat 20 Mar");
  });

  it("says in words what the company pays", () => {
    const extras = [
      { id: "1", name: "Laundry" },
      { id: "2", name: "Airport taxi" },
    ];
    const none = { pays_room: false, pays_food: false, food_a_day_minor: null, pays_extras: [] };
    expect(paysWords(none, extras, "USD")).toBe("");
    expect(paysWords({ ...none, pays_room: true }, extras, "USD")).toBe("the room");
    expect(
      paysWords(
        { pays_room: true, pays_food: true, food_a_day_minor: 2000, pays_extras: ["1"] },
        extras,
        "USD",
      ),
    ).toBe("the room, meals up to US$20.00 a day and laundry");
  });

  it("carries the balance from the year before", () => {
    const s = statement(
      [
        { number: "C-1001", month: "2026-11-01", sent: "2026-12-01", total: 50_000 },
        { number: "C-1002", month: "2026-12-01", sent: "2027-01-01", total: 80_000 },
        { number: "C-1003", month: "2027-01-01", sent: null, total: 9000 },
      ],
      [
        { day: "2026-12-20", what: "Bank", counts: 20_000 },
        { day: "2027-01-01", what: "Bank", counts: 30_000 },
        { day: "2027-02-01", what: "Bank", counts: 80_000 },
      ],
      2027,
    );
    expect(s.before).toBe(30_000);
    expect(s.rows.map((r) => r.balance)).toEqual([110_000, 80_000, 0]);
    expect([s.charged, s.paid, s.balance]).toEqual([80_000, 110_000, 0]);
  });
});
