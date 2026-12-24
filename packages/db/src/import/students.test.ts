import { describe, expect, it } from "vitest";
import { parseCsv } from "@corex/core/csv";
import { parseDate, readStudents } from "./students.ts";

const read = (csv: string, dates: "day-first" | "month-first" | null = null) =>
  readStudents(csv, { dates, today: "2026-12-23" });

describe("parseCsv", () => {
  it("reads what Excel writes, with the row numbers Excel shows", () => {
    expect(parseCsv('\uFEFFa;b\r\n"x; ""y""\nz"; 2 \r\n;\r\n3;4')).toEqual([
      { line: 1, cells: ["a", "b"] },
      { line: 2, cells: ['x; "y"\nz', "2"] },
      { line: 4, cells: ["3", "4"] },
    ]);
  });
  it("refuses a file that was cut off", () => {
    expect(() => parseCsv('a,b\n"x')).toThrow(/quoted cell/);
  });
});

describe("parseDate", () => {
  it("never guesses which number is the day", () => {
    expect(parseDate("2012-3-4", null)).toBe("2012-03-04");
    expect(parseDate("03/04/2012", null)).toBeNull();
    expect(parseDate("03/04/2012", "day-first")).toBe("2012-04-03");
    expect(parseDate("03/04/2012", "month-first")).toBe("2012-03-04");
    for (const bad of ["31/02/2012", "4 March 2012", "40972", "04/03/12"])
      expect(parseDate(bad, "day-first"), bad).toBeNull();
  });
});

describe("readStudents", () => {
  it("accepts column names as people write them", () => {
    const { rows, problems } = read(
      "First Name,LAST NAME,Class,Sex,Date of birth\n  Kebeh ,Doe,Grade 7 A,Girl,2013-05-01",
    );
    expect(problems).toEqual([]);
    expect(rows[0]).toMatchObject({
      line: 2,
      first_name: "Kebeh",
      last_name: "Doe",
      class: "Grade 7 A",
      sex: "female",
      date_of_birth: "2013-05-01",
      guardian_phone: null,
    });
  });

  it("names the row and column of every problem, never the content", () => {
    const { problems } = read(
      [
        "first_name,last_name,class,sex,date_of_birth,phone,guardian_first_name,guardian_phone",
        "Kebeh,Doe,Grade 7 A,x,01/02/2013,call Ma,Comfort,0770111222",
        ",Doe,Grade 7 A,,2030-01-01,,,",
        "Kebeh,DOE,Grade 7 A,,,,,",
        "kebeh,Doe,Grade 7 A,,,,,",
        "Sando,Doe,Grade 7 A,,,,,,extra",
      ].join("\n"),
    );
    expect(problems.map((p) => [p.line, p.column])).toEqual([
      [2, "sex"],
      [2, "date_of_birth"],
      [2, "phone"],
      [2, "guardian_last_name"],
      [3, "first_name"],
      [3, "date_of_birth"],
      [5, null],
      [6, null],
    ]);
    expect(JSON.stringify(problems)).not.toMatch(/Kebeh|call Ma|0770|extra/);
  });

  it("stops at unknown, missing and doubled columns", () => {
    expect(() => read("first_name,class,balance\na,b,c")).toThrow(
      /Missing columns: last_name\. Unknown columns: balance/,
    );
    expect(() => read("first_name,last_name,class,class\na,b,c,d")).toThrow(/twice: class/);
    expect(() => read("first_name,last_name,class\n")).toThrow(/no students/);
  });
});
