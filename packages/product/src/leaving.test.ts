import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";
import { isLeaving } from "./leaving";

describe("isLeaving", () => {
  it("knows the answer that opens another page, as this version of Next.js sends it", () => {
    let answer: unknown;
    try {
      redirect("/");
    } catch (error) {
      answer = error;
    }
    expect(isLeaving(answer)).toBe(true);
  });

  it("leaves real faults alone", () => {
    expect(isLeaving(new TypeError("Failed to fetch"))).toBe(false);
    expect(isLeaving(Object.assign(new Error("x"), { digest: "123" }))).toBe(false);
    expect(isLeaving(undefined)).toBe(false);
  });
});
