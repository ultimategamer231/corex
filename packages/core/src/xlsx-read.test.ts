// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildXlsx, zip } from "./xlsx";
import { excelDate, readXlsx } from "./xlsx-read";

const RELS = `<Relationships><Relationship Id="rId1" Target="worksheets/other.xml"/><Relationship Id="rId7" Target="worksheets/people.xml"/></Relationships>`;
const WORKBOOK = `<workbook><sheets><sheet name="People" sheetId="3" r:id="rId7"/><sheet name="Other" sheetId="1" r:id="rId1"/></sheets></workbook>`;
/** A workbook as Excel itself writes it: texts in a shared list, empty cells left out. */
const excel = (sheet: string, shared = "", workbook = WORKBOOK) =>
  zip([
    ["xl/workbook.xml", workbook],
    ["xl/_rels/workbook.xml.rels", RELS],
    ["xl/sharedStrings.xml", `<sst>${shared}</sst>`],
    ["xl/worksheets/other.xml", `<worksheet><sheetData/></worksheet>`],
    ["xl/worksheets/people.xml", `<worksheet><sheetData>${sheet}</sheetData></worksheet>`],
  ]);

describe("reading Excel files", () => {
  it("reads back what the writer makes", () => {
    const file = buildXlsx({ name: "A", columns: ["Name", "Age"], rows: [["Toe & <Sons>", 41]] });
    expect(readXlsx(file)).toEqual([
      { line: 1, cells: ["Name", "Age"] },
      { line: 2, cells: ["Toe & <Sons>", "41"] },
    ]);
  });

  it("reads the first sheet, shared texts, gaps and big numbers", () => {
    const file = excel(
      `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row><row r="2"/>` +
        `<row r="4"><c r="C4"><v>2.31770001234E11</v></c><c r="D4" t="e"><v>#N/A</v></c><c r="E4" t="str"><f>A1</f><v>0770</v></c></row>`,
      `<si><t>First &amp; last</t></si><si><r><t xml:space="preserve">Pho</t></r><r><t>ne</t></r></si>`,
    );
    expect(readXlsx(file)).toEqual([
      { line: 1, cells: ["First & last", "", "Phone"] },
      { line: 4, cells: ["", "", "231770001234", "", "0770"] },
    ]);
  });

  it("refuses other, damaged and enormous files in plain words", () => {
    expect(() => readXlsx(Buffer.from("Name,Phone\nGrace,0770"))).toThrow(/not an Excel file/);
    expect(() => readXlsx(Buffer.alloc(0))).toThrow(/not an Excel file/);
    const good = excel(`<row r="1"><c r="A1"><v>1</v></c></row>`);
    expect(() => readXlsx(good.subarray(0, good.length - 40))).toThrow(/not an Excel file/);
    const damaged = Buffer.from(good);
    damaged.writeUInt32LE(0xfffffff0, damaged.length - 6);
    expect(() => readXlsx(damaged)).toThrow(/not an Excel file/);
    // A few kilobytes that unpack to 40 MB.
    expect(() => readXlsx(excel(" ".repeat(40_000_000)))).toThrow(/too large/);
    expect(() => readXlsx(excel(`<row><c><v>1</v></c></row>`.repeat(5001)))).toThrow(/5,000 rows/);
    expect(() =>
      readXlsx(excel("", "", WORKBOOK.replace("<sheets>", `<workbookPr date1904="1"/><sheets>`))),
    ).toThrow(/Save this file as .csv/);
  });

  it("turns Excel's days into dates", () => {
    expect(excelDate("45000")).toBe("2023-03-15");
    expect(excelDate("43562.5")).toBe("2019-04-07");
    expect(excelDate("2019")).toBe("1905-07-11");
    expect(excelDate("12")).toBeNull();
    expect(excelDate("770001234")).toBeNull();
    expect(excelDate("April 2019")).toBeNull();
  });
});
