import { expect, it } from "vitest";
import { sumDays, whoCame } from "./attendance";

it("adds the services of one day together and keeps the last days in order", () => {
  const service = (service_date: string, members: number, guests = 0) => ({
    service_date,
    members,
    guests,
  });
  expect(
    sumDays(
      [
        service("2026-12-20", 200, 9),
        service("2026-12-20", 112, 2),
        service("2026-12-13", 300),
        service("2026-12-06", 1),
      ],
      2,
    ),
  ).toEqual([
    { date: "2026-12-13", members: 300, guests: 0 },
    { date: "2026-12-20", members: 312, guests: 11 },
  ]);
  expect(whoCame({ members: 1, guests: 0 })).toBe("1 member and 0 guests");
});
