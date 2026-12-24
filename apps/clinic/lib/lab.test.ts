import { LAB_TEMPLATES } from "@corex/core/lab-tests";
import { describe, expect, it } from "vitest";
import {
  draftOf,
  type FieldRow,
  flagOf,
  labState,
  normalRange,
  parseFields,
  rangeText,
  resultWord,
} from "./lab";

const field = (f: Partial<FieldRow>): FieldRow => ({
  id: "f",
  name: "Hemoglobin",
  unit: "g/dL",
  kind: "number",
  low: 13,
  high: 17,
  female_low: 12,
  female_high: 15.5,
  child_low: 11,
  child_high: null,
  choices: null,
  normal_choice: null,
  ...f,
});
const asked = "2026-12-24T10:00:00+00:00";

describe("normal values", () => {
  it("uses the values of a man, a woman or a child", () => {
    const of = (sex: string | null, born: string | null) =>
      rangeText(normalRange(field({}), { sex, date_of_birth: born }, asked));
    expect(of("male", "1990-01-01")).toBe("Normal 13 to 17");
    expect(of("female", null)).toBe("Normal 12 to 15.5");
    expect(of("female", "2013-12-25")).toBe("Normal from 11");
    // The thirteenth birthday.
    expect(of("female", "2013-12-24")).toBe("Normal 12 to 15.5");
    expect(of(null, "1990-01-01")).toBeNull();
  });

  it("says low and high only for a number, and never without normal values", () => {
    const range = { low: 4, high: 11 };
    expect(flagOf(field({}), "3.9", range)).toBe("low");
    expect(flagOf(field({}), "11", range)).toBe("normal");
    expect(flagOf(field({}), "11.1", range)).toBe("high");
    expect(flagOf(field({}), "11,1", range)).toBeNull();
    expect(flagOf(field({}), "5", { low: null, high: null })).toBeNull();
    const choice = field({ kind: "choice", choices: ["Negative", "Positive"] });
    expect(flagOf(choice, "Positive", range)).toBeNull();
    expect(flagOf({ ...choice, normal_choice: "Negative" }, "Positive", range)).toBe("abnormal");
  });
});

describe("words", () => {
  it("shows one answer as it is and sums up many", () => {
    const f = (value: string, flag: "low" | "normal" | null) => ({ name: "x", value, flag });
    expect(resultWord({ findings: [f("Positive", null)], abnormal: true })).toBe("Positive");
    expect(resultWord({ findings: [f("1", "low"), f("2", "normal")], abnormal: true })).toBe(
      "Not normal",
    );
    expect(resultWord({ findings: [f("1", "normal"), f("2", null)], abnormal: false })).toBe(
      "Normal",
    );
    expect(resultWord({ findings: [f("a", null), f("b", null)], abnormal: false })).toBe("Ready");
  });

  it("never sends an urgent patient to the cashier first", () => {
    const t = { state: "waiting", abnormal: null, paid: false } as never;
    expect(labState({ ...(t as object), urgent: true } as never).label).toBe("Urgent");
    expect(labState({ ...(t as object), urgent: false } as never).label).toBe("Pay first");
  });
});

describe("the rows of a test", () => {
  it("accepts every ready-made test", () => {
    for (const { label, fields } of Object.values(LAB_TEMPLATES))
      expect(parseFields(JSON.stringify(fields.map(draftOf))), label).toHaveProperty(
        "fields.length",
        fields.length,
      );
  });

  it("names the row with a problem", () => {
    const rows = (...f: Parameters<typeof draftOf>[0][]) =>
      parseFields(JSON.stringify(f.map(draftOf)));
    expect(rows({ name: "A", kind: "text" }, { name: "", kind: "text" })).toEqual({
      error: "Row 2: Enter what is measured.",
    });
    expect(rows({ name: "A", kind: "number", low: 5, high: 2 })).toEqual({
      error: "Row 1: The first normal value is above the second.",
    });
    expect(rows({ name: "A", kind: "choice", choices: ["Only"] })).toEqual({
      error: "Row 1: Write 2 to 12 answers, one on each line.",
    });
    expect(parseFields("{")).toHaveProperty("error");
  });
});
