import { describe, expect, it } from "vitest";
import {
  greeting,
  type MyGift,
  ownStatement,
  phoneLabel,
  spokenCode,
  yearsToShow,
} from "./my-page";

const gift = (more: Partial<MyGift>): MyGift => ({
  id: crypto.randomUUID(),
  given_on: "2026-12-20",
  type: "Tithes",
  place: 1,
  currency: "USD",
  amount_minor: 2_000,
  method: "cash",
  reference: null,
  status: "confirmed",
  counts: true,
  reason: null,
  ...more,
});
const me = { id: "a", first_name: "Grace", last_name: "Toe", number: "CCC-0214" };

describe("the member's own statement (CHU-11)", () => {
  it("adds what counts and nothing else, each currency apart", () => {
    const s = ownStatement(me, [
      gift({}),
      gift({ amount_minor: 500 }),
      gift({ type: "Offering", place: 2, currency: "LRD", amount_minor: 40_000 }),
      gift({ amount_minor: 9_900, status: "waiting", counts: false }),
      gift({ amount_minor: 7_700, status: "rejected", counts: false }),
    ]);
    expect(s.total).toEqual({ LRD: 40_000, USD: 2_500 });
    expect(s.rows).toEqual([
      { type: "Tithes", sums: { LRD: 0, USD: 2_500 } },
      { type: "Offering", sums: { LRD: 40_000, USD: 0 } },
    ]);
  });

  it("is a page of its own when nothing was given, or all of it was taken back", () => {
    for (const gifts of [[], [gift({ amount_minor: 0 })]])
      expect(ownStatement(me, gifts)).toMatchObject({
        name: "Grace Toe",
        rows: [],
        total: { LRD: 0, USD: 0 },
      });
  });
});

describe("the words on the phone", () => {
  it("greets by the church's clock", () => {
    const at = (time: string) => greeting(new Date(`2026-12-23T${time}:00Z`), "Africa/Monrovia");
    expect([at("08:00"), at("12:00"), at("17:00"), at("23:59")]).toEqual([
      "Good morning",
      "Good afternoon",
      "Good evening",
      "Good evening",
    ]);
  });

  it("names a phone, splits the numbers to read out, and shows two years", () => {
    expect(phoneLabel("Mozilla/5.0 (Linux; Android 14; SM-A145F) Chrome/126 Mobile Safari")).toBe(
      "Android phone",
    );
    expect(phoneLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)")).toBe("iPhone");
    expect(phoneLabel("")).toBe("Computer");
    expect(spokenCode("482913")).toBe("482 913");
    expect(yearsToShow("2026-12-23")).toEqual(["2026", "2025"]);
  });
});
