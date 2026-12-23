import { describe, expect, it } from "vitest";
import {
  ageOn,
  applyStep,
  type Draft,
  draftName,
  firstUnfinished,
  readDraft,
  sexAndAge,
  stepErrors,
} from "./admission";

const today = "2026-12-23";
const parent = "7d1ac4a2-6d0f-4a77-8d3e-1f0d3a5f6b01";
const section = "7d1ac4a2-6d0f-4a77-8d3e-1f0d3a5f6b02";
const empty: Draft = { student: {}, guardians: [], papers: [] };

describe("admission steps", () => {
  it("walks from an empty draft to one that can be admitted", () => {
    expect(firstUnfinished(empty, today)).toBe("student");
    let draft = applyStep(empty, "student", {
      first_name: " Patience ",
      last_name: "Gbarnga",
      sex: "female",
      date_of_birth: "2017-03-14",
      role: "super_admin",
    });
    expect(draft.student).toEqual({
      first_name: "Patience",
      last_name: "Gbarnga",
      sex: "female",
      date_of_birth: "2017-03-14",
    });
    expect(firstUnfinished(draft, today)).toBe("guardians");
    draft = applyStep(draft, "guardians", {
      g0_first_name: "Hawa",
      g0_last_name: "Gbarnga",
      g0_phone: "0777 304 118",
      g3_id: parent,
      g3_first_name: "Peter",
      g4_id: parent,
      emergency_name: "Ruth Tokpa",
      emergency_phone: "0555 218 447",
    });
    // Empty rows close up, and the same parent is kept once.
    expect(draft.guardians).toHaveLength(2);
    expect(draft.guardians[1]).toEqual({ id: parent, first_name: "Peter" });
    expect(draft.student.first_name).toBe("Patience");
    expect(firstUnfinished(draft, today)).toBe("class");
    draft = applyStep(draft, "class", { section_id: section });
    draft = applyStep(draft, "papers", { papers: ["photos", "passport"] });
    expect(draft.papers).toEqual(["photos"]);
    expect(firstUnfinished(draft, today)).toBeNull();
    // Going back to the first step keeps the emergency contact.
    draft = applyStep(draft, "student", { first_name: "Patience" });
    expect(draft.student).toEqual({
      first_name: "Patience",
      emergency_name: "Ruth Tokpa",
      emergency_phone: "0555 218 447",
    });
  });

  it("names the box that needs attention", () => {
    const student = (values: Draft["student"]) =>
      Object.keys(stepErrors({ ...empty, student: values }, "student", today));
    expect(student({})).toEqual(["first_name", "last_name", "sex", "date_of_birth"]);
    const ok = { first_name: "A", last_name: "B", sex: "male" };
    expect(student({ ...ok, date_of_birth: "2027-01-01" })).toEqual(["date_of_birth"]);
    expect(student({ ...ok, date_of_birth: "2017-02-30" })).toEqual(["date_of_birth"]);
    expect(student({ ...ok, date_of_birth: "2017-02-28", phone: "home" })).toEqual(["phone"]);
    const guardians = stepErrors(
      { ...empty, guardians: [{ id: parent }, { first_name: "Peter", email: "x" }] },
      "guardians",
      today,
    );
    expect(Object.keys(guardians)).toEqual(["g1_last_name", "g1_email"]);
  });

  it("reads a damaged draft without failing", () => {
    expect(readDraft(null)).toEqual(empty);
    expect(readDraft([1])).toEqual(empty);
    expect(
      readDraft({
        student: { first_name: "Mary", is_admin: "yes" },
        guardians: [{ id: "1 or 1=1", first_name: "Joe" }],
        section_id: "no",
        papers: ["photos"],
      }),
    ).toEqual({
      student: { first_name: "Mary" },
      guardians: [{ first_name: "Joe" }],
      papers: ["photos"],
    });
    expect(draftName(empty)).toBe("No name yet");
  });

  it("tells the age on the day", () => {
    expect(ageOn("2017-12-23", today)).toBe(9);
    expect(ageOn("2017-12-24", today)).toBe(8);
    expect(sexAndAge("female", "2017-03-14", today)).toBe("Girl, 9 years");
    expect(sexAndAge("male", "2000-03-14", today)).toBe("Male, 26 years");
    expect(sexAndAge(null, null, today)).toBeNull();
  });
});
