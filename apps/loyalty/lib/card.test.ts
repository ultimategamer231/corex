import { describe, expect, it } from "vitest";
import { BUSINESS } from "./business";
import {
  cardSummary,
  discountOn,
  type Gift,
  giftName,
  headline,
  ordinal,
  type Reward,
  type Snapshot,
  type Step,
  validity,
} from "./card";

const words = BUSINESS.restaurant;
const gift = (over: Partial<Gift>): Gift => ({
  kind: "percent",
  percent: null,
  amount_minor: null,
  item: null,
  max_minor: null,
  ...over,
});
const steps: Step[] = [
  { ...gift({ percent: 50, max_minor: 1500 }), visit_no: 5 },
  { ...gift({ percent: 90, max_minor: 2500 }), visit_no: 10 },
];
const reward: Reward = {
  ...gift({ percent: 50, max_minor: 1500 }),
  id: "r1",
  source: "card",
  visit_no: 5,
  code: "MK-5H8P",
  valid_from: "2026-12-20",
  valid_until: "2027-01-19",
};
const guest = (over: Partial<Snapshot>): Snapshot => ({
  id: "g1",
  name: "Mary Kollie",
  code: "MK-7K24",
  invite_code: "a1b2c3d4e5f6",
  birthday_month: null,
  consent: true,
  today: "2026-12-23",
  stamps: 0,
  card_size: 10,
  min_bill_minor: 500,
  referral_item: null,
  steps,
  rewards: [],
  last_visit: null,
  visits: 0,
  can_stamp_today: true,
  rated_today: false,
  ...over,
});

describe("the guest's headline", () => {
  const line = (over: Partial<Snapshot>) => headline(guest(over), "USD", words);

  it("says what matters now", () => {
    expect(line({})).toBe("Welcome, Mary");
    expect(line({ stamps: 2 })).toBe("Hi Mary, 2 more until your reward");
    expect(line({ stamps: 3 })).toBe("Hi Mary, one more and then a reward");
    expect(line({ stamps: 4, rewards: [reward] })).toBe("Today is half price, Mary");
    expect(line({ stamps: 4, rewards: [reward], can_stamp_today: false })).toBe(
      "Mary, your next visit is half price",
    );
    // The reward ran out; the card goes on.
    expect(line({ stamps: 5 })).toBe("Hi Mary, 4 more until your reward");
  });

  it("uses the words of other businesses, and items", () => {
    const item: Step = { ...gift({ kind: "item", item: "Free coffee" }), visit_no: 3 };
    expect(headline(guest({ stamps: 2, steps: [item] }), "USD", BUSINESS.shop)).toBe(
      "Hi Mary, your next purchase comes with free coffee",
    );
  });
});

describe("the card", () => {
  it("names the next reward and how far it is", () => {
    const at = (stamps: number) => cardSummary({ steps, stamps, card_size: 10 }, "USD", words);
    expect(at(4)).toEqual({ title: "Next visit: 50% off", detail: "Up to US$15.00 off your bill" });
    expect(at(3)).toEqual({ title: "50% off on visit 5", detail: "1 more stamp to unlock it" });
    expect(at(5)).toEqual({ title: "90% off on visit 10", detail: "4 more stamps to unlock it" });
    expect(cardSummary({ steps: [], stamps: 9, card_size: 10 }, "USD", words).detail).toBe(
      "1 more visit, then a new card",
    );
  });

  it("writes gifts and numbers", () => {
    expect(giftName(gift({ kind: "amount", amount_minor: 500 }), "LRD")).toBe("L$5.00 off");
    expect([1, 2, 3, 4, 10, 11, 12, 13, 20, 21].map(ordinal).join(" ")).toBe(
      "1st 2nd 3rd 4th 10th 11th 12th 13th 20th 21st",
    );
  });

  it("says how long a reward lasts", () => {
    expect(validity(reward, "2026-12-23")).toBe("27 days left");
    expect(validity(reward, "2027-01-18")).toBe("1 day left");
    expect(validity(reward, "2027-01-19")).toBe("Last day today");
    expect(validity(reward, "2026-12-19")).toBe("Starts tomorrow");
  });
});

describe("the discount shown before saving", () => {
  it("matches the database: rounds half up, stops at the limit and at the bill", () => {
    expect(discountOn(gift({ percent: 50, max_minor: 1500 }), 2400n)).toBe(1200n);
    expect(discountOn(gift({ percent: 50, max_minor: 1500 }), 10_000n)).toBe(1500n);
    expect(discountOn(gift({ percent: 50 }), 1001n)).toBe(501n);
    expect(discountOn(gift({ percent: 33 }), 100n)).toBe(33n);
    expect(discountOn(gift({ kind: "amount", amount_minor: 500 }), 300n)).toBe(300n);
    expect(discountOn(gift({ kind: "item", item: "Free drink" }), 300n)).toBe(0n);
  });
});
