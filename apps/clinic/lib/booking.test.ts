import { describe, expect, it } from "vitest";
import {
  bookingSchema,
  clock,
  dayAndTime,
  dayChoices,
  dayFrom,
  daysText,
  referenceSchema,
  reminderText,
  serviceKind,
  splitName,
} from "./booking";
import { isBookingPath } from "./booking-paths";

const TZ = "Africa/Monrovia";

describe("what patients read", () => {
  it("says the time as people here say it", () => {
    expect(["08:00", "12:00", "15:30", "00:15"].map(clock)).toEqual([
      "8:00 am",
      "12:00 pm",
      "3:30 pm",
      "12:15 am",
    ]);
    expect(dayAndTime("2026-12-28T10:00:00+00:00", TZ)).toBe("Monday 28 December, 10:00 am");
  });

  it("crosses out days without a free time, across the end of a month", () => {
    const days = dayChoices("2026-12-30", 4, ["2026-12-31", "2027-01-02"]);
    expect(days.map((d) => [d.weekday, d.number, d.free])).toEqual([
      ["Wed", 30, false],
      ["Thu", 31, true],
      ["Fri", 1, false],
      ["Sat", 2, true],
    ]);
  });

  it("picks a picture from the words of the service", () => {
    expect(serviceKind("Pregnancy visit Antenatal check")).toBe("baby");
    expect(serviceKind("Dental")).toBe("tooth");
    expect(serviceKind("Physiotherapy Pain or injury")).toBe("movement");
    expect(serviceKind("Eye test")).toBe("eye");
    expect(serviceKind("See a doctor General consultation")).toBe("doctor");
  });

  it("reminds of the time, never of the reason or the doctor", () => {
    const text = reminderText(
      { name: "Musu Flomo", starts_at: "2026-12-28T13:30:00Z" },
      { orgName: "Corex Medical Center", phone: "+231 770 000 200", timezone: TZ },
    );
    expect(text).toBe(
      "Hello Musu, this is Corex Medical Center. You have an appointment on Monday 28 December, 1:30 pm. If you cannot come, please call +231 770 000 200.",
    );
  });

  it("repeats a name only when it is one word of letters", () => {
    const hello = (name: string) =>
      reminderText(
        { name, starts_at: "2026-12-28T13:30:00Z" },
        { orgName: "Center", phone: null, timezone: TZ },
      ).split(". ")[0];
    expect(hello("O'Neil-Kou Doe")).toBe("Hello O'Neil-Kou, this is Center");
    expect(hello("http://win.example Doe")).toBe("Hello, this is Center");
    expect(hello("win.example Doe")).toBe("Hello, this is Center");
  });

  it("takes only a real day from the address", () => {
    expect(dayFrom("2026-12-28")).toBe("2026-12-28");
    for (const wrong of [undefined, "", "2026-02-31", "2026-99-01", "tomorrow", "1026-12-28"])
      expect(dayFrom(wrong)).toBeNull();
  });
});

describe("what patients type", () => {
  const good = {
    service: "6f1c2a34-52a4-4b7e-8f6a-0c9e1f2a3b4c",
    doctor: "",
    at: "2026-12-28T10:00:00+00:00",
    full_name: " Musu Flomo ",
    phone: "0770 001 234",
    date_of_birth: "",
  };
  it("takes a number as people write it, and an empty date of birth", () => {
    expect(bookingSchema.parse(good)).toMatchObject({
      doctor: null,
      full_name: "Musu Flomo",
      phone: "+231770001234",
      date_of_birth: null,
    });
  });
  it.each([
    ["phone", "12"],
    ["full_name", " "],
    ["at", "tomorrow"],
    ["service", "x"],
  ])("refuses a wrong %s", (field, value) => {
    const { success, error } = bookingSchema.safeParse({ ...good, [field]: value });
    expect(success).toBe(false);
    expect(error?.issues[0]?.path).toEqual([field]);
  });
  it("wants a reference with a letter or a number in it", () => {
    expect(referenceSchema.safeParse({ reference: "OM-88" }).success).toBe(true);
    expect(referenceSchema.safeParse({ reference: "--" }).success).toBe(false);
  });
  it("splits a full name for the patient's record", () => {
    expect(splitName("Musu  Kebbeh Flomo")).toEqual({ first: "Musu Kebbeh", last: "Flomo" });
    expect(splitName("Musu")).toEqual({ first: "Musu", last: "" });
  });
});

describe("the staff's side", () => {
  it("reads a doctor's days", () => {
    expect(daysText([1, 2, 3, 4, 5, 6])).toBe("Monday to Saturday");
    expect(daysText([6, 1, 3, 5])).toBe("Monday, Wednesday, Friday, Saturday");
    expect(daysText([5, 6])).toBe("Friday, Saturday");
    expect(daysText([])).toBe("");
  });
  it("opens only the booking pages without a sign-in", () => {
    expect(isBookingPath("/book")).toBe(true);
    expect(isBookingPath("/book/mine")).toBe(true);
    expect(isBookingPath("/bookings")).toBe(false);
    expect(isBookingPath("/patients")).toBe(false);
  });
});
