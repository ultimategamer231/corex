// @vitest-environment node
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { hubAddress, HUB_XLSX, MAX_HUB_BYTES } from "./hub";
import { checkHubFile, checkHubPicture } from "./hub-file";
import { buildXlsx, zip } from "./xlsx";

const MAIN = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
const sheet = (formula: string) =>
  `<worksheet><sheetData><row r="1"><c r="A1"><f>${formula}</f><v>1</v></c></row></sheetData></worksheet>`;
/** A small workbook; `more` adds or replaces parts. */
const book = (more: Record<string, string> = {}) =>
  zip(
    Object.entries({
      "[Content_Types].xml": `<Types><Override PartName="/xl/workbook.xml" ContentType="${MAIN}"/></Types>`,
      "xl/workbook.xml": `<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>`,
      "xl/worksheets/sheet1.xml": sheet("SUM(A2:A9)"),
      ...more,
    }),
  );
const check = (file: Buffer) => checkHubFile(file, HUB_XLSX);
const rels = (link: string) => ({
  "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships><Relationship Id="rId1" ${link}/></Relationships>`,
});

describe("a workbook for the Business Hub", () => {
  it("accepts a plain one, also with table columns, web links and names of sheets", () => {
    expect(check(buildXlsx({ name: "A", columns: ["Name"], rows: [["Toe"]] }))).toEqual({
      names: [],
    });
    for (const formula of [
      "SUM(Payments[Amount])*Settings!B2",
      "Payments[[#This Row],[Amount]]-Settings!B2",
      "'My sheet'!A1&amp;&quot; | [1]x!&quot;",
      "HYPERLINK(&quot;https://corexlr.com/hub&quot;,&quot;Help&quot;)",
    ])
      expect(check(book({ "xl/worksheets/sheet1.xml": sheet(formula) })), formula).toEqual({
        names: [],
      });
    const link = `Type="http://x/relationships/hyperlink" Target="https://corexlr.com/hub" TargetMode="External"`;
    expect(check(book(rels(link)))).toEqual({ names: [] });
  });

  it("refuses macros, whatever the file is called", () => {
    const macro = MAIN.replace("openxmlformats-officedocument", "ms-excel").replace(
      "sheet.main",
      "sheet.macroEnabled.main",
    );
    expect(() =>
      check(book({ "[Content_Types].xml": `<Types><Override ContentType="${macro}"/></Types>` })),
    ).toThrow(/macros/);
    expect(() => check(book({ "xl/vbaProject.bin": "x" }))).toThrow(/macros/);
    expect(() => check(book({ "xl\\VBAPROJECT.BIN": "x" }))).toThrow(/macros/);
    expect(() => check(book({ "xl/macrosheets/sheet1.xml": "<x/>" }))).toThrow(/macros/);
  });

  it("refuses links to other files and anything that uses the internet", () => {
    expect(() => check(book({ "xl/externalLinks/externalLink1.xml": "<x/>" }))).toThrow(
      /links to other files/,
    );
    for (const formula of ["[1]Sheet1!A1", "'[Old book.xlsx]My sheet'!A1", "[1]!Rate"])
      expect(() => check(book({ "xl/worksheets/sheet1.xml": sheet(formula) })), formula).toThrow(
        /links to other files/,
      );
    for (const formula of [
      "_xlfn.WEBSERVICE(&quot;https://x.test&quot;)",
      "_xlfn.IMAGE(A1)",
      "_xlfn.&#73;MAGE(A1)",
    ])
      expect(() => check(book({ "xl/worksheets/sheet1.xml": sheet(formula) })), formula).toThrow(
        /uses the internet/,
      );
    expect(() => check(book({ "xl/worksheets/sheet1.xml": sheet("cmd|'/c calc'!A0") }))).toThrow(
      /starts another program/,
    );
    expect(() => check(book({ "xl/connections.xml": "<x/>" }))).toThrow(/data connection/);
    expect(() => check(book({ "xl/embeddings/oleObject1.bin": "x" }))).toThrow(/embedded/);
    for (const link of [
      `Type="http://x/relationships/image" Target="https://x.test/a.png" TargetMode="External"`,
      `Type='http://x/relationships/hyperlink' Target='file:///C:/a.xlsx' TargetMode='External'`,
      `Type="http://x/relationships/hyperlink" Target="Other.xlsx" TargetMode="&#69;xternal"`,
    ])
      expect(() => check(book(rels(link))), link).toThrow(/links to other files/);
  });

  it("refuses other files under a good name, old ones, damaged and too large ones", () => {
    for (const data of [
      Buffer.from("<html><script>alert(1)</script></html>"),
      Buffer.from("%PDF-1.7\n%%EOF"),
      zip([["readme.txt", "hello"]]),
      zip([["[Content_Types].xml", `<Types ContentType="wordprocessingml.document.main+xml"/>`]]),
      book({ "xl/workbook.xml": "\ufeffw\0o\0r\0k\0" }),
      book().subarray(0, 200),
    ])
      expect(() => check(data)).toThrow(/not an Excel workbook/);
    expect(() => check(Buffer.from("d0cf11e0a1b11ae10000", "hex"))).toThrow(/password/);
    expect(() => check(Buffer.alloc(0))).toThrow(/empty/);
    expect(() => check(Buffer.alloc(MAX_HUB_BYTES + 1))).toThrow(/at most 20 MB/);
  });

  // Packing 81 MB takes seconds on a busy machine, so this has more time than the others.
  it("refuses one that unpacks to more than a workbook needs", { timeout: 30_000 }, () => {
    const enormous = book({ "xl/worksheets/sheet1.xml": " ".repeat(81_000_000) });
    expect(enormous.length).toBeLessThan(1_000_000);
    expect(() => check(enormous)).toThrow(/not an Excel workbook/);
  });

  it("refuses ways of writing that hide words from the checks", () => {
    const hidden = [
      sheet(`<![CDATA[_xlfn.WEBSERVICE("https://x.test")]]>`),
      sheet(`_xlfn.WEB<!-- -->SERVICE("https://x.test")`),
      `<!DOCTYPE x [<!ENTITY w "WEBSERVICE">]>${sheet("&w;(A1)")}`,
    ];
    for (const xml of hidden)
      expect(() => check(book({ "xl/worksheets/sheet1.xml": xml })), xml).toThrow(
        /not an Excel workbook/,
      );
    const twice = zip([
      ["[Content_Types].xml", `<Types><Override ContentType="${MAIN}"/></Types>`],
      ["xl/workbook.xml", "<workbook/>"],
      ["xl/worksheets/sheet1.xml", sheet("WEBSERVICE(A1)")],
      ["xl/worksheets/Sheet1.xml", sheet("SUM(A2:A9)")],
    ]);
    expect(() => check(twice)).toThrow(/not an Excel workbook/);
  });

  it("names the people in the file's properties, but not Corex", () => {
    expect(
      check(
        book({
          "docProps/core.xml": `<x><dc:creator>Corex Digital Solutions</dc:creator><cp:lastModifiedBy>Musu &amp; Co</cp:lastModifiedBy></x>`,
          "xl/comments1.xml": `<comments><authors><author>James Toe</author></authors></comments>`,
        }),
      ),
    ).toEqual({ names: ["James Toe", "Musu & Co"] });
  });
});

describe("a handbook for the Business Hub", () => {
  const pdf = (body: string | Buffer) =>
    Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.from(body), Buffer.from("\n%%EOF\n")]);
  const checkPdf = (file: Buffer) => checkHubFile(file, "application/pdf");

  it("accepts a plain PDF and ignores chance words in its pictures", () => {
    expect(checkPdf(pdf("1 0 obj <</Type /Catalog>> endobj"))).toEqual({ names: [] });
    expect(checkPdf(pdf("<<>>\nstream\nabc /JS def\nendstream"))).toEqual({ names: [] });
    expect(checkPdf(pdf("<</Author (Musu Kollie)>>"))).toEqual({ names: ["Musu Kollie"] });
  });

  it("refuses scripts, programs, files inside and passwords, also when hidden", () => {
    for (const word of ["/JavaScript", "/JS (x)", "/J#61vaScript", "/Launch", "/EmbeddedFiles"])
      expect(() => checkPdf(pdf(`<<${word}>>`)), word).toThrow(/script/);
    const packed = Buffer.concat([
      Buffer.from("<</Type /ObjStm /Filter /FlateDecode>>\nstream\n"),
      deflateSync("<</S /JavaScript>>"),
      Buffer.from("\nendstream"),
    ]);
    expect(() => checkPdf(pdf(packed))).toThrow(/script/);
    for (const type of ["/Obj#53tm", `/ObjStm${" ".repeat(2000)}`])
      expect(() =>
        checkPdf(pdf(Buffer.from(packed.toString("latin1").replace("/ObjStm", type), "latin1"))),
      ).toThrow(/script/);
    expect(() => checkPdf(pdf("<</Encrypt 5 0 R>>"))).toThrow(/password/);
    expect(() => checkPdf(book())).toThrow(/not a complete PDF/);
    expect(() => checkPdf(Buffer.from("%PDF-1.7 cut off"))).toThrow(/not a complete PDF/);
  });
});

describe("a picture for the Business Hub", () => {
  const png = (width: number, height: number) => {
    const data = Buffer.alloc(40);
    data.write("\x89PNG\r\n\x1a\n", 0, "latin1");
    data.write("IHDR", 12, "latin1");
    data.writeUInt32BE(width, 16);
    data.writeUInt32BE(height, 20);
    return data;
  };
  const jpg = Buffer.from(
    "ffd8ffe000104a46494600010100000100010000ffc0001108032004b003012200021101031101",
    "hex",
  );

  it("reads the size of a PNG and a JPG", () => {
    expect(checkHubPicture(png(1200, 800), "image/png")).toEqual({ width: 1200, height: 800 });
    expect(checkHubPicture(jpg, "image/jpeg")).toEqual({ width: 1200, height: 800 });
  });

  it("refuses another kind of file and sizes that do not fit the page", () => {
    expect(() => checkHubPicture(jpg, "image/png")).toThrow(/not a PNG or JPG/);
    expect(() => checkHubPicture(Buffer.from("<svg onload=x>"), "image/png")).toThrow(/not a PNG/);
    expect(() => checkHubPicture(png(90, 90), "image/png")).toThrow(/too small/);
    expect(() => checkHubPicture(png(9000, 90000), "image/png")).toThrow(/too large/);
  });
});

it("makes an address from a title", () => {
  expect(hubAddress("Multi-currency cashbook")).toBe("multi-currency-cashbook");
  expect(hubAddress("  Façade & Co: 50% off! ")).toBe("facade-and-co-50-off");
});
