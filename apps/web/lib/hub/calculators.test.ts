import { describe, expect, it } from "vitest";
import { productOptions } from "@/content/contact";
import { formatUsd, prices } from "@/content/pricing";
import { type InterestKind, loanPlan, readNumber } from "./loan";
import { completeLoan, loanHref, readLoan } from "./loan-input";
import { formatCents, formatShort } from "./money";
import { planCost } from "./plan-cost";

const example = { amountCents: 500_00, monthlyRate: 3, months: 6 };

describe("loan repayments", () => {
  it("works out interest on the reducing balance", () => {
    const plan = loanPlan({ ...example, kind: "reducing" });
    expect(plan.schedule.map((r) => r.payment)).toEqual([9230, 9230, 9230, 9230, 9230, 9229]);
    expect(plan.interest).toBe(5379);
    expect(plan.total).toBe(55379);
    expect(plan.schedule[0]).toEqual({
      month: 1,
      payment: 9230,
      interest: 1500,
      principal: 7730,
      balance: 42270,
    });
  });

  it("works out flat interest on the full loan", () => {
    const plan = loanPlan({ ...example, kind: "flat" });
    expect(plan.schedule.map((r) => r.payment)).toEqual([9833, 9833, 9833, 9833, 9833, 9835]);
    expect(plan.interest).toBe(9000);
    expect(plan.schedule.every((r) => r.interest === 1500)).toBe(true);
  });

  it("always adds up to the cent, whatever the loan", () => {
    const kinds: InterestKind[] = ["reducing", "flat"];
    for (const kind of kinds)
      for (const amountCents of [100, 999, 500_00, 1_234_567, 100_000_000_00])
        for (const monthlyRate of [0, 0.5, 3, 7.25, 100])
          for (const months of [1, 2, 7, 60]) {
            const { schedule, interest, total } = loanPlan({
              amountCents,
              monthlyRate,
              months,
              kind,
            });
            const sum = (key: "payment" | "interest" | "principal") =>
              schedule.reduce((all, row) => all + row[key], 0);
            const name = `${kind} ${amountCents} ${monthlyRate} ${months}`;
            expect(schedule, name).toHaveLength(months);
            expect(sum("principal"), name).toBe(amountCents);
            expect(sum("interest"), name).toBe(interest);
            expect(sum("payment"), name).toBe(total);
            expect(schedule.at(-1)?.balance, name).toBe(0);
            for (const row of schedule) {
              expect(Number.isSafeInteger(row.payment), name).toBe(true);
              expect(
                Math.min(row.payment, row.interest, row.principal, row.balance),
              ).toBeGreaterThanOrEqual(0);
            }
          }
  });

  it("without interest only splits the loan", () => {
    const plan = loanPlan({ amountCents: 100_00, monthlyRate: 0, months: 3, kind: "reducing" });
    expect(plan.schedule.map((r) => r.payment)).toEqual([3333, 3333, 3334]);
    expect(plan.interest).toBe(0);
  });

  it("reads numbers the way people type them, and refuses the rest", () => {
    expect(readNumber(" 1,500.50 ", 1, 10_000)).toBe(1500.5);
    expect(readNumber(".5", 0, 100)).toBe(0.5);
    for (const wrong of ["", "abc", "-5", "1e5", "5%", "1.2.3", "Infinity", "10001"])
      expect(readNumber(wrong, 0, 10_000), wrong).toBeNull();
  });

  it("takes whole months from 1 to 60 only", () => {
    const months = (text: string) => readLoan({ amount: "500", rate: "3", months: text }).months;
    expect([months("1"), months("60")]).toEqual([1, 60]);
    expect([months("0"), months("61"), months("2.5"), months("")]).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(completeLoan(readLoan({ amount: "", rate: "3", months: "6" }))).toBeNull();
    expect(loanHref({ amount: "1,000", rate: "2", months: "4" })).toBe(
      "/hub/loan-calculator?amount=1%2C000&rate=2&months=4",
    );
  });
});

describe("money", () => {
  it("shows cents where they matter", () => {
    expect(formatCents(88_888_500_00, "LRD")).toBe("L$88,888,500.00");
    expect(formatCents(5)).toBe("$0.05");
    expect(formatShort(1200_00)).toBe("$1,200");
    expect(formatShort(1200_50)).toBe("$1,200.50");
  });
});

describe("Managed or Handover", () => {
  const costs = { hostingCents: 240_00, supportCents: 300_00 };
  const price = (id: string) => {
    const row = prices.find((p) => p.id === id);
    if (!row) throw new Error(id);
    return row;
  };

  it("adds renewals to Managed and own costs to Handover", () => {
    expect(planCost(price("finance"), costs, 3)).toEqual([
      { year: 1, managed: 1200_00, handover: 2340_00, difference: 1140_00 },
      { year: 2, managed: 1500_00, handover: 2880_00, difference: 1380_00 },
      { year: 3, managed: 1800_00, handover: 3420_00, difference: 1620_00 },
    ]);
  });

  it("shows when Handover is cheaper", () => {
    const years = planCost(price("school-college"), { hostingCents: 0, supportCents: 0 }, 7);
    expect(years.find((y) => y.difference < 0)?.year).toBe(3);
  });

  it("counts the setup once when Managed is paid by the month", () => {
    expect(planCost(price("church"), costs, 2, "month").map((y) => y.managed)).toEqual([
      (200 + 70 * 12) * 100,
      (200 + 70 * 24) * 100,
    ]);
    // A system without a monthly price stays on the yearly one.
    expect(planCost(price("finance"), costs, 1, "month")[0]?.managed).toBe(1200_00);
  });

  it("covers every system with a price, and each one can be asked about", () => {
    for (const row of prices) {
      expect(planCost(row, costs, 7), row.id).toHaveLength(7);
      expect(productOptions.map((o) => o.value)).toContain(row.id);
    }
  });

  it("leaves the Pricing page as the owner approved it", () => {
    const table = prices.map((p) =>
      [p.managedFirstYear, p.managedRenewal, p.handover].map(formatUsd),
    );
    expect(table).toEqual([
      ["$1,200", "$300", "$1,800"],
      ["$1,800", "$450", "$2,500"],
      ["$2,500", "$600", "$3,500"],
      ["$3,000", "$750", "$4,000"],
      ["$600", "$450", "$1,500"],
      ["$950", "$450", "$2,200"],
      ["$1,100", "$350", "$2,500"],
    ]);
    expect(price("loyalty").more?.items).toEqual([
      { name: "Managed, paid by the month", price: "$45 a month, plus $150 setup" },
      { name: "Maintenance after a Handover, if you want it", price: "$300 a year or $30 a month" },
      { name: "Each extra branch", price: "$20 a month" },
      { name: "Connecting your SMS provider", price: "$100 once" },
    ]);
    expect(price("church").more?.items).toEqual([
      { name: "Managed, paid by the month", price: "$70 a month, plus $200 setup" },
      { name: "Maintenance after a Handover, if you want it", price: "$400 a year or $40 a month" },
      { name: "Each extra branch", price: "$200 a year or $20 a month" },
      { name: "Connecting your SMS provider", price: "$100 once" },
    ]);
    expect(price("hotel").more?.items.slice(0, 2)).toEqual([
      { name: "Managed, paid by the month", price: "$75 a month, plus $150 setup" },
      { name: "Maintenance after a Handover, if you want it", price: "$400 a year or $40 a month" },
    ]);
  });
});
