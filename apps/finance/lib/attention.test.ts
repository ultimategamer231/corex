import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixFor, readPayload } from "./attention";

const rules = ["0007_buying.sql", "0017_offline.sql"]
  .map((f) => readFileSync(join(__dirname, "../../../packages/db/finance/migrations", f), "utf8"))
  .join("\n");

describe("work that could not be booked", () => {
  it("offers the right answer to each reason of the database", () => {
    const said = {
      "The number of this invoice is not one of this device.": "renumber",
      "This device does not hold the invoice numbers any more.": "renumber",
      "Another invoice has this number already.": "renumber",
      "The total on the device was another one. A tax changed in the meantime.": "total",
      "There is another bill of this supplier with the same amount and nearly the same day.":
        "sure",
    };
    for (const [problem, fix] of Object.entries(said)) {
      // The words are still those of the database.
      expect(rules).toContain(`'${problem}'`);
      expect(fixFor(problem)).toBe(fix);
    }
    expect(fixFor("December 2026 is closed.")).toBeNull();
  });

  it("shows what it can read of anything a device sent", () => {
    expect(readPayload({ date: "yesterday", amount: 500, uses: "x", more: 1 })).toMatchObject({
      date: null,
      amount: 500,
      uses: null,
    });
    expect(readPayload(null).date).toBeUndefined();
  });
});
