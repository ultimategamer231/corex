import { describe, expect, it } from "vitest";
import { clock, findPeople, hour, minutesNow, serviceNow } from "./door";

const person = (name: string) => ({ id: name, code: "", name, departments: null });

describe("finding somebody by name", () => {
  const people = ["Grace Toe", "Gracious M. Tokpa", "José O'Neil", "Tom Grant"].map(person);
  const names = (text: string) => findPeople(people, text).map((p) => p.name);

  it("needs only the start of each word, in any order", () => {
    expect(names("gr to")).toEqual(["Grace Toe", "Gracious M. Tokpa", "Tom Grant"]);
    expect(names("toe grace")).toEqual(["Grace Toe"]);
    expect(names("jose neil")).toEqual(["José O'Neil"]);
    expect(names("race")).toEqual([]);
    expect(names("  ")).toEqual([]);
  });

  it("stops at a short list", () => {
    expect(
      findPeople(
        Array.from({ length: 50 }, (_, i) => person(`Mary ${i}`)),
        "mary",
      ),
    ).toHaveLength(8);
  });
});

describe("the service people are arriving for", () => {
  const services = [
    { date: "2026-12-20", time: "11:00" },
    { date: "2026-12-20", time: "08:00" },
    { date: "2026-12-21", time: "18:00" },
  ];
  const at = (time: string, date = "2026-12-20") =>
    serviceNow(services, date, Number(time.slice(0, 2)) * 60 + Number(time.slice(3)))?.time;

  it("changes to the next one an hour before it begins", () => {
    expect(at("06:00")).toBe("08:00");
    expect(at("09:59")).toBe("08:00");
    expect(at("10:00")).toBe("11:00");
    expect(at("20:00")).toBe("11:00");
  });

  it("is only one of today", () => {
    expect(at("09:00", "2026-12-21")).toBe("18:00");
    expect(at("09:00", "2026-12-22")).toBeUndefined();
  });
});

it("writes the time as people say it, in the church's own time zone", () => {
  expect(clock("2026-12-20T09:42:00Z", "Africa/Monrovia")).toBe("9:42 am");
  expect(hour("18:00:00")).toBe("6:00 pm");
  expect(minutesNow(new Date("2026-12-20T00:05:00Z"), "Africa/Monrovia")).toBe(5);
});
