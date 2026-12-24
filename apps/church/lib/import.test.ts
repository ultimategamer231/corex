// @vitest-environment node
import { buildXlsx } from "@corex/core/xlsx";
import { describe, expect, it } from "vitest";
import { dateOrder, guessColumns, parseDate, readPeople, readSheet } from "./import";

const TODAY = "2026-12-23";

describe("bringing members in from a list", () => {
  it("finds the column names under a title and guesses what they are", () => {
    const file = buildXlsx({
      name: "Members",
      heading: ["Membership list 2026"],
      columns: ["No.", "Surname", "First Name", "Contact #", "Sex", "D.O.B", "Ministry"],
      rows: [[1, "TOE", "GRACE", 770002214, "F", 32642, "Choir, Women's Fellowship"]],
    });
    const sheet = readSheet("Members.xlsx", file);
    const columns = guessColumns(sheet.header);
    expect(columns).toEqual([
      null,
      "last_name",
      "first_name",
      "phone",
      "gender",
      "birth_date",
      "departments",
    ]);
    expect(readPeople(sheet, columns, "day", TODAY)).toEqual({
      notes: [],
      people: [
        {
          line: 4,
          first_name: "Grace",
          last_name: "Toe",
          phone: "+231770002214",
          gender: "female",
          birth_date: "1989-05-14",
          joined_on: null,
          address: null,
          departments: ["Choir", "Women's Fellowship"],
        },
      ],
    });
  });

  it("keeps the person when a detail cannot be read, and says so", () => {
    const csv = [
      "Name;Phone;Birthday;Member since",
      "Pewee, James;0880 001 031 / 0770 111 222;31/12/1980;2011-01-09",
      "Fatu Kamara;ask her;32/01/1999;04/05/2030",
      "Madonna;;;",
      ";0770000000;;",
      "JAMES PEWEE;0880001031;;",
    ].join("\n");
    const sheet = readSheet("list.CSV", Buffer.from(csv));
    const { people, notes } = readPeople(sheet, guessColumns(sheet.header), "day", TODAY);
    expect(
      people.map((p) => [p.first_name, p.last_name, p.phone, p.birth_date, p.joined_on]),
    ).toEqual([
      ["James", "Pewee", "+231880001031", "1980-12-31", "2011-01-09"],
      ["Fatu", "Kamara", null, null, null],
    ]);
    expect(notes).toEqual([
      { line: 3, message: "the phone number could not be read and stays empty.", left_out: false },
      { line: 3, message: "the birthday could not be read and stays empty.", left_out: false },
      {
        line: 3,
        message: "the member since date cannot be right and stays empty.",
        left_out: false,
      },
      { line: 4, message: "the first or the last name is missing.", left_out: true },
      { line: 5, message: "there is no name.", left_out: true },
      { line: 6, message: "is the same person as row 2.", left_out: true },
    ]);
  });

  it("asks for the order of day and month only when the file does not show it", () => {
    expect(dateOrder(["03/04/2019", "25/12/2001"])).toBe("day");
    expect(dateOrder(["03/04/2019", "12/25/2001"])).toBe("month");
    expect(dateOrder(["03/04/2019"])).toBe("ask");
    expect(dateOrder(["25/12/2001", "12/25/2001"])).toBe("ask");
    expect(dateOrder(["2019-04-03", "43562", ""])).toBeNull();
  });

  it("reads dates as people write them", () => {
    const read = (value: string, order: "day" | "month" = "day") => parseDate(value, order, TODAY);
    expect(read("03/04/2019")).toBe("2019-04-03");
    expect(read("03/04/2019", "month")).toBe("2019-03-04");
    expect(read("3-4-85")).toBe("1985-04-03");
    expect(read("3.4.19")).toBe("2019-04-03");
    expect(read("14 May 1989")).toBe("1989-05-14");
    expect(read("May 14th, 1989")).toBe("1989-05-14");
    expect(read("43562")).toBe("2019-04-07");
    expect(read("2019")).toBeNull();
    expect(read("31/02/2019")).toBeNull();
    expect(read("last year")).toBeNull();
  });

  it("reads the letters of an older Excel", () => {
    const file = Buffer.from("Name,Address\nZo\u00e9 Toe,Rehab\n", "latin1");
    expect(readSheet("a.csv", file).rows[0]?.cells[0]).toBe("Zo\u00e9 Toe");
  });

  it("explains an empty or wrong file", () => {
    expect(() => readSheet("a.csv", Buffer.from("Name,Phone\n"))).toThrow(/nobody in it/);
    expect(() => readSheet("a.csv", Buffer.from("\n"))).toThrow(/No list/);
    expect(() => readSheet("a.pdf", Buffer.from("%PDF-1.7 and so on and so on"))).toThrow(
      /not an Excel file/,
    );
  });
});
