import { describe, expect, it } from "vitest";
import { cardLink, codeFrom } from "./cards";
import { age, daysBefore, familyWord, memberState } from "./members";
import { tidyName } from "./names";

describe("the word beside a member's name", () => {
  const today = "2026-12-23";
  const member = { status: "active", joined_on: "2019-04-01", excuse: null, away: false };

  it("says what the office should know first", () => {
    expect(memberState(member, today).label).toBe("Active");
    expect(memberState({ ...member, joined_on: "2026-11-25" }, today).label).toBe("New");
    expect(memberState({ ...member, joined_on: "2026-11-24" }, today).label).toBe("Active");
    expect(memberState({ ...member, joined_on: null }, today).label).toBe("Active");
    expect(memberState({ ...member, joined_on: today, excuse: "school" }, today).label).toBe(
      "Excused: at school",
    );
    expect(memberState({ ...member, away: true }, today).label).toBe("Six weeks away");
    expect(memberState({ ...member, status: "left", excuse: "sick" }, today).label).toBe(
      "Left the church",
    );
  });

  it("counts full years and days across a year", () => {
    expect(age("2024-12-24", today)).toBe(1);
    expect(age("2024-12-23", today)).toBe(2);
    expect(daysBefore("2027-01-01", 1)).toBe("2026-12-31");
  });

  it("names a child by who they are", () => {
    expect(familyWord("child", "female")).toBe("Daughter");
    expect(familyWord("child", null)).toBe("Child");
    expect(familyWord("wife", "female")).toBe("Wife");
  });
});

describe("the code on a card", () => {
  it("is read from the link, or typed by hand", () => {
    const code = "ABCD2345EFGH";
    expect(codeFrom(cardLink("https://church.example", code))).toBe(code);
    expect(codeFrom(` ${code.toLowerCase()} `)).toBe(code);
  });

  it("leaves other codes alone", () => {
    for (const text of ["", "https://example.com/", "CCC-0001", "ABCD2345EFG", "ABCD2345EFG1"])
      expect(codeFrom(text)).toBeNull();
  });
});

it("tidies names without spoiling the ones that are right", () => {
  expect(tidyName("  GRACE   o'neil-toe ")).toBe("GRACE o'neil-toe");
  expect(tidyName("O'NEIL-TOE")).toBe("O'Neil-Toe");
  expect(tidyName("varney")).toBe("Varney");
  expect(tidyName("McGill")).toBe("McGill");
});
