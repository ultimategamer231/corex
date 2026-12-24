import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { FEATURE_IDS, type FeatureRow, featureStates } from "./features";
import { rolesFor } from "./roles";

const row = (id: string, change: Partial<FeatureRow> = {}): FeatureRow => ({
  id,
  bought: true,
  enabled: true,
  needs: null,
  ...change,
});

describe("features (CLN-09)", () => {
  it("has words for exactly the features in the database", () => {
    const sql = readFileSync(
      resolve("../../packages/db/clinic/migrations/0003_features.sql"),
      "utf8",
    );
    const list = sql.slice(sql.indexOf("values"), sql.indexOf("$$;"));
    const ids = [...list.matchAll(/\('([a-z_]+)',/g)].map((m) => m[1]);
    expect([...FEATURE_IDS].sort()).toEqual(ids.sort());
  });

  it("is on only when bought, switched on, and so is what it needs", () => {
    const deposit = row("booking_deposit", { needs: "online_booking" });
    expect(featureStates([]).wards).toBe("ask");
    expect(featureStates([row("wards")]).wards).toBe("on");
    expect(featureStates([row("wards", { enabled: false })]).wards).toBe("off");
    expect(featureStates([row("wards", { bought: false })]).wards).toBe("ask");
    expect(featureStates([deposit, row("online_booking")]).booking_deposit).toBe("on");
    expect(
      featureStates([deposit, row("online_booking", { enabled: false })]).booking_deposit,
    ).toBe("blocked");
    expect(featureStates([deposit]).booking_deposit).toBe("blocked");
  });
});

it("offers the Lab and Pharmacist roles only with their feature", () => {
  expect(rolesFor(new Set())).toEqual(["admin", "clinician", "nurse", "receptionist", "cashier"]);
  expect(rolesFor(new Set(["lab_tests"]))).toContain("lab");
  expect(rolesFor(new Set(["lab_tests"]))).not.toContain("pharmacist");
  expect(rolesFor(new Set(["pharmacy"]))).toContain("pharmacist");
});
