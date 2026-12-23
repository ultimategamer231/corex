import { describe, expect, it } from "vitest";
import { cardCost } from "./cost";
import { bestDay, greeting } from "./dashboard";
import { cleanSearch } from "@corex/product/search";
import { nextReward } from "./guests";
import { newLabels } from "./places";
import { programSchema, type RewardDraft } from "./program-form";
import { readReportRequest, sumBy } from "./reports";
import type { Step } from "./card";
import { BUSINESS } from "./business";

const step = (visit_no: number, percent: number, max_minor: number | null): Step => ({
  visit_no,
  kind: "percent",
  percent,
  max_minor,
  amount_minor: null,
  item: null,
});

describe("what a card costs", () => {
  it("adds up the discounts, with the owner's limits", () => {
    const cost = cardCost(1400n, 10, [step(5, 50, 1500), step(10, 90, 2500)]);
    expect(cost).toMatchObject({ full: 14_000n, received: 12_040n, percent: 14 });
    expect(cost.off.map((o) => o.minor)).toEqual([700n, 1260n]);
    // Limits hold on big bills; an empty bill is no fault.
    expect(cardCost(10_000n, 10, [step(5, 50, 1500)]).received).toBe(98_500n);
    expect(cardCost(0n, 10, [step(5, 50, null)]).percent).toBe(0);
  });
});

describe("the stamp card form", () => {
  const draft = (over: Partial<RewardDraft>): RewardDraft => ({
    visit: "5",
    kind: "percent",
    percent: "50",
    amount: "",
    item: "",
    max: "15.00",
    ...over,
  });
  const read = (rewards: RewardDraft[], card_size = "10") =>
    programSchema.safeParse({
      card_size,
      min_bill: "",
      stamps_per_day: "1",
      reward_days: "30",
      birthday_item: "",
      referral_item: "Free drink",
      rewards: JSON.stringify(rewards),
    });

  it("turns typed rewards into steps in visit order", () => {
    const result = read([
      draft({ visit: "10", kind: "item", item: "Free pizza" }),
      draft({ max: "" }),
    ]);
    expect(result.data).toMatchObject({ min_bill: 0, card_size: 10 });
    expect(result.data?.steps).toEqual([
      step(5, 50, null),
      { ...step(10, 1, null), kind: "item", percent: null, item: "Free pizza" },
    ]);
  });

  it("refuses rewards that cannot work", () => {
    const message = (rewards: RewardDraft[], size?: string) =>
      read(rewards, size).error?.issues[0]?.message;
    expect(message([])).toBe("Add at least one reward");
    expect(message([draft({}), draft({})])).toBe("Give each reward its own visit");
    expect(message([draft({ visit: "12" })])).toBe("Choose a visit from 2 to 10");
    expect(message([draft({ visit: "1" })])).toBe("Choose a visit from 2 to 10");
    expect(message([draft({ percent: "101" })])).toBe("Enter 1 to 100");
    expect(message([draft({ max: "much" })])).toBe("Enter an amount, or leave it empty");
    expect(message([draft({ kind: "amount", amount: "0" })])).toContain("Enter an amount");
    expect(message([draft({ kind: "item", item: " " })])).toBe("Write what the guest gets");
  });
});

describe("QR code names", () => {
  it("continues the numbers and refuses a name twice", () => {
    expect(newLabels("Table", 2, ["Table 1", "table 9", "Table top", "Bar"])).toEqual([
      "Table 10",
      "Table 11",
    ]);
    expect(newLabels("Bar", 1, ["bar"])).toBeNull();
    expect(newLabels("Bar", 1, [])).toEqual(["Bar"]);
  });
});

describe("the guest list", () => {
  const next = { next_kind: "percent", next_percent: 50, next_amount_minor: null, next_item: null };

  it("says how far the reward is", () => {
    const say = (next_in: number | null) =>
      nextReward({ ...next, next_in }, "USD", BUSINESS.restaurant);
    expect([say(1), say(3), say(null)]).toEqual([
      "50% off next visit",
      "2 more to 50% off",
      "Full card soon",
    ]);
  });

  it("drops characters that mean something in a filter", () => {
    expect(cleanSearch("Mary),id.eq.(1")).toBe("Mary  id eq  1");
    expect(cleanSearch("%_*")).toBe("");
  });
});

describe("reports and dashboard", () => {
  it("counts cancelled stamps but leaves out their money", () => {
    const visit = { date: "2026-12-01", staff_id: "a", bill_minor: 1000, discount_minor: 500 };
    const sums = sumBy(
      [
        { ...visit, status: "posted" },
        { ...visit, status: "void" },
      ],
      (v) => v.date,
    );
    expect(sums.get("2026-12-01")).toEqual({
      stamps: 1,
      cancelled: 1,
      bills: 1000,
      discounts: 500,
    });
  });

  it("falls back to this month and a known report", () => {
    expect(readReportRequest({ report: "secrets", from: "x" }, "2026-12-23")).toEqual({
      kind: "rewards",
      period: { from: "2026-12-01", to: "2026-12-23" },
    });
  });

  it("greets by the clock of the business", () => {
    const at = (time: string) => greeting("Africa/Monrovia", new Date(`2026-12-23T${time}Z`));
    expect([at("08:00"), at("13:00"), at("19:00"), at("00:10")]).toEqual([
      "Good morning",
      "Good afternoon",
      "Good evening",
      "Good morning",
    ]);
    const days = [
      { date: "2026-12-19", stamps: 9 },
      { date: "2026-12-20", stamps: 4 },
    ];
    expect(bestDay(days)).toBe("Saturday was the best day");
    expect(bestDay([])).toBeNull();
  });
});
