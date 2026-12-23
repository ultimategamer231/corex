import { describe, expect, it } from "vitest";
import {
  childrenOf,
  mainGuardian,
  owesText,
  searchWords,
  studentFilters,
  teachingText,
} from "./people";

const section = "7d1ac4a2-6d0f-4a77-8d3e-1f0d3a5f6b02";

describe("people lists", () => {
  it("splits a search into plain words", () => {
    expect(searchWords("  Kebeh   DOE ")).toEqual(["kebeh", "doe"]);
    expect(searchWords("100%_a,b(c)")).toEqual(["100", "a", "b", "c"]);
    expect(searchWords(undefined)).toEqual([]);
    expect(searchWords("0770 111 222")).toEqual(["770", "111", "222"]);
    expect(searchWords("+231770111222 0")).toEqual(["231770111222", "0"]);
  });

  it("takes only known filters, and money filters only for those who see fees", () => {
    const params = { q: "doe", class: section, sex: "female", balance: "owes", sort: "class" };
    expect(studentFilters(params, true)).toEqual({
      words: ["doe"],
      section,
      sex: "female",
      balance: "owes",
      status: "active",
      sort: "class",
    });
    expect(studentFilters(params, false)).not.toHaveProperty("balance");
    expect(studentFilters({ class: "x", sex: "y", status: "any", sort: "z" }, true)).toEqual({
      words: [],
      sort: "name",
    });
  });

  it("reads the packed columns", () => {
    expect(mainGuardian({ name: "Comfort Doe", relationship: null, phone: "1" })).toEqual({
      name: "Comfort Doe",
      relationship: null,
      phone: "1",
    });
    expect(mainGuardian(null)).toBeNull();
    expect(childrenOf([{ id: "1", name: "Kebeh Doe", class: "Grade 11 A" }, 3])).toEqual([
      { id: "1", name: "Kebeh Doe", class: "Grade 11 A", status: "active" },
    ]);
    expect(owesText({ LRD: 150000, USD: 7500 })).toBe("US$75.00 and L$1,500.00");
    expect(owesText(null)).toBeNull();
  });

  it("says what a teacher teaches", () => {
    const l = (subject: string, name: string, order: number, all: number) => ({
      subject,
      class: name,
      order,
      all,
    });
    expect(
      teachingText([
        l("Mathematics", "Grade 10 B", 2, 9),
        l("Mathematics", "Grade 10 A", 1, 9),
        l("Physics", "Grade 10 A", 1, 9),
      ]),
    ).toBe("Mathematics: Grade 10 A, Grade 10 B. Physics: Grade 10 A");
    expect(teachingText([l("English", "ABC A", 0, 2), l("Counting", "ABC A", 0, 2)])).toBe(
      "All subjects: ABC A",
    );
    expect(teachingText([])).toBe("");
  });
});
