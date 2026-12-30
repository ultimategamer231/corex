// @vitest-environment node
import { describe, expect, it } from "vitest";
import { words } from "@/words";
import { buildXlsx } from "@corex/core/xlsx";
import { readStatement, type ReadContext } from "./read";

const usd: ReadContext = { currency: "USD", country: "LR" };
const file = (
  text: string,
  name = "statement.csv",
  c = usd,
  chosen?: Parameters<typeof readStatement>[3],
) => readStatement(name, Buffer.from(text), c, chosen);
/** An Excel file with these cells. */
const sheet = ([heads = [], ...rows]: (string | number)[][]) =>
  buildXlsx({ name: "Statement", columns: heads.map(String), rows });
const short = (r: ReturnType<typeof readStatement>) =>
  r.statement.lines.map((l) => `${l.day} ${l.amount} ${l.text}`);

describe("lists of a bank", () => {
  it("finds the columns under the name of the bank, with money in and money out apart", () => {
    const r = file(`SAMPLE BANK LIBERIA
Account,00-000-000300
Date,Value Date,Narration,Debit,Credit,Balance
01/12/2026,01/12/2026,Opening balance,,,"10,000.00"
02/12/2026,03/12/2026,"CHQ 0044, RENT","1,250.50",,"8,749.50"
14/12/2026,14/12/2026,DEPOSIT,,500.00,"9,249.50"
Total,,,"1,250.50",500.00,`);
    expect(r.problem).toBeNull();
    expect(short(r)).toEqual(["2026-12-02 -125050 CHQ 0044, RENT", "2026-12-14 50000 DEPOSIT"]);
    expect(r.statement).toMatchObject({ opening: 1_000_000, closing: 924_950, leftOut: [] });
    expect(r.table?.columns).toEqual({
      roles: ["day", "none", "text", "out", "in", "balance"],
      order: "dmy",
    });
  });

  it("reads one amount with a sign, DR and CR, brackets, and a column that says credit or debit", () => {
    const ways = [
      "Date,Details,Amount\n2026-12-02,A,-5.00\n2026-12-03,B,7.25",
      "Date;Details;Amount\n2026-12-02;A;5,00 DR\n2026-12-03;B;7,25 CR",
      'Date,Details,Amount\n2-Dec-26,A,(5.00)\n"Dec 3, 2026",B,US$ 7.25',
      "Date,Type,Details,Amount\n02 Dec 2026,Debit,A,5.00\n03 Dec 2026,Credit,B,7.25",
      "Date\tDetails\tAmount\n20261202\tA\t-5.00\n20261203\tB\t7.25",
    ];
    for (const text of ways)
      expect(short(file(text)), text).toEqual(["2026-12-02 -500 A", "2026-12-03 725 B"]);
  });

  it("knows from the days whether the month comes first", () => {
    expect(short(file("Date,Details,Amount\n12/02/2026,A,1.00\n12/25/2026,B,1.00"))[0]).toBe(
      "2026-12-02 100 A",
    );
    expect(short(file("Date,Details,Amount\n12/02/2026,A,1.00\n25/02/2026,B,1.00"))[0]).toBe(
      "2026-02-12 100 A",
    );
  });

  it("mobile money: no sign, the newest first, a fee, and a payment that failed", () => {
    const r = file(`Id,Date,Status,To name,Amount,Fee,Balance
904,2026-12-05 18:02:11,Successful,Kollie,30.00,0.50,64.50
903,2026-12-04 09:00:00,Failed,Kollie,30.00,0.50,95.00
902,2026-12-03 12:00:00,Successful,Market,45.00,0,95.00
901,2026-12-01 08:00:00,Successful,Opening sale,50.00,0,50.00`);
    expect(r.problem).toBeNull();
    expect(short(r)).toEqual([
      "2026-12-01 5000 Opening sale",
      "2026-12-03 4500 Market",
      "2026-12-05 -3000 Kollie",
      "2026-12-05 -50 Fee: Kollie",
    ]);
    expect(r.statement).toMatchObject({ opening: 0, closing: 6450 });
    expect(r.statement.lines.map((l) => l.ref)).toEqual(["901", "902", "904", "904 fee"]);
    expect(r.statement.leftOut).toEqual([{ line: 3, why: "the bank did not carry it out" }]);
  });

  it("asks when a file does not say what came in, and reads it again with the columns somebody chose", () => {
    const text =
      "When,What happened,Money,Way\n2026-12-01,A,5.00,sent\n2026-12-02,B,6.00,received\n2026-12-03,C,6.00,received";
    const first = file(text);
    expect(first.problem).toContain("Choose which column is the date");
    const columns = { roles: ["day", "text", "amount", "side"], order: "dmy" } as const;
    const chosen = {
      header: first.table?.header ?? "",
      columns: { ...columns, roles: [...columns.roles] },
    };
    expect(short(file(text, "a.csv", usd, chosen))).toEqual([
      "2026-12-01 -500 A",
      "2026-12-02 600 B",
      "2026-12-03 600 C",
    ]);
    // Nothing says it: every line came in, and the person is told.
    const plus = file("Date,Details,Amount\n2026-12-01,A,5.00");
    expect(plus).toMatchObject({ problem: null, notice: words.bank.allIn });
    // For a file with other headings the choice does not count.
    expect(file(text.replace("Way", "Path"), "a.csv", usd, chosen).problem).not.toBeNull();
    expect(
      file(
        "Date,Details,Amount,Balance\n2026-12-01,A,5.00,9\n2026-12-02,B,6.00,77\n2026-12-03,B,6.00,99",
      ).problem,
    ).toContain("does not say what came in");
  });

  it("another choice of the text columns counts as another kind of file", () => {
    const text = "Date,Details,Note,Amount\n2026-12-01,A,x,5.00";
    const one = file(text);
    const again = file(text, "a.csv", usd, {
      header: one.table?.header ?? "",
      columns: { roles: ["day", "text", "text", "amount"], order: "dmy" },
    });
    expect(one.statement.source).toMatch(/^file:list:[0-9a-f]{16}$/);
    expect(again.statement.source).not.toBe(one.statement.source);
  });

  it("reads Excel, with its days and its long fractions", () => {
    const data = sheet([
      ["Transaction Date", "Particulars", "Amount"],
      [46357, "=1+1", 0.30000000000000004],
      [46358, "Rent", -1250.5],
    ]);
    expect(short(readStatement("s.xlsx", data, usd))).toEqual([
      "2026-12-01 30 =1+1",
      "2026-12-02 -125050 Rent",
    ]);
  });

  it("says which rows it cannot read, and a currency without cents", () => {
    const r = file("Date,Details,Amount\nyesterday,A,5.00\n2026-12-02,B,a lot\n2026-12-03,C,1.00");
    expect(r.statement.leftOut).toEqual([
      { line: 2, why: "the date cannot be read" },
      { line: 3, why: "the amount cannot be read" },
    ]);
    expect(
      short(
        file("Date,Details,Amount\n2026-12-01,A,-15 000", "a.csv", {
          currency: "XOF",
          country: "CI",
        }),
      ),
    ).toEqual(["2026-12-01 -15000 A"]);
  });
});

describe("files banks make for computers", () => {
  it("OFX, old and new", () => {
    const old = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>USD
<BANKTRANLIST><DTSTART>20261201<DTEND>20261231
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261202120000[-5:EST]<TRNAMT>-45.10<FITID>A1<NAME>SHOP &amp; CO<MEMO>CARD
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261203<TRNAMT>100<FITID>A2<CHECKNUM>77<NAME>KOLLIE
</BANKTRANLIST><LEDGERBAL><BALAMT>554.90<DTASOF>20261231</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
    const r = file(old, "x.ofx");
    expect(r.statement).toMatchObject({
      source: "file:ofx",
      from: "2026-12-01",
      opening: 50_000,
      closing: 55_490,
    });
    expect(r.statement.lines).toEqual([
      { day: "2026-12-02", amount: -4510, text: "SHOP & CO CARD", reference: null, ref: "A1" },
      { day: "2026-12-03", amount: 10_000, text: "KOLLIE", reference: "77", ref: "A2" },
    ]);
    const fresh = old
      .replace(/<(\w+)>([^<\n]+)/g, "<$1>$2</$1>")
      .replaceAll("\n<STMTTRN>", "</STMTTRN><STMTTRN>");
    expect(file(fresh, "x.qfx").statement.lines).toEqual(r.statement.lines);
    expect(() => file(old, "x.ofx", { currency: "LRD", country: "LR" })).toThrow(
      "in USD, and the account in LRD",
    );
  });

  const camt = (entries: string, head = "") => `<?xml version="1.0"?>${head}
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><Stmt><Acct><Id><IBAN>X1</IBAN></Id></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="USD">10.00</Amt><CdtDbtInd>DBIT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="USD">50.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
${entries}</Stmt></BkToCstmrStmt></Document>`;
  const entry = (
    amount: string,
    side: string,
    state = "BOOK",
  ) => `<Ntry><Amt Ccy="USD">${amount}</Amt><CdtDbtInd>${side}</CdtDbtInd><Sts>${state}</Sts>
<BookgDt><Dt>2026-12-04</Dt></BookgDt><AcctSvcrRef>R${amount}</AcctSvcrRef><NtryDtls><TxDtls><Amt Ccy="EUR">1.00</Amt><Refs><EndToEndId>INV-7</EndToEndId></Refs>
<RltdPties><Dbtr><Nm>Kollie</Nm></Dbtr><Cdtr><Nm>Our shop</Nm></Cdtr></RltdPties><RmtInf><Ustrd>Rice &amp; oil</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>`;

  it("CAMT.053, without what is only announced, and with any prefix", () => {
    const text = camt(
      entry("65.50", "CRDT") + entry("5.50", "DBIT") + entry("9.00", "DBIT", "PDNG"),
    );
    const r = file(text, "x.xml");
    expect(r.statement).toMatchObject({ source: "file:camt053", opening: -1000, closing: 5000 });
    expect(r.statement.lines[0]).toEqual({
      day: "2026-12-04",
      amount: 6550,
      text: "Kollie Rice & oil",
      reference: "INV-7",
      ref: "R65.50",
    });
    expect(r.statement.lines[1]?.amount).toBe(-550);
    expect(r.statement.lines).toHaveLength(2);
    const prefixed = text.replace(/<(\/?)([A-Z]\w*)/g, "<$1ns2:$2");
    expect(file(prefixed, "x.xml").statement.lines).toEqual(r.statement.lines);
    expect(() =>
      file(camt("", '<!DOCTYPE a [<!ENTITY x SYSTEM "file:///etc/passwd">]>'), "x.xml"),
    ).toThrow("damaged");
  });

  it("MT940, over the end of a year, with a payment that was taken back", () => {
    const r = file(
      `{1:F01}{4:
:20:START
:25:0000300
:60F:C261230USD1000,00
:61:2612311231D250,5NTRFNONREF//B1
RENT
:86:?00TRANSFER?20JANUARY?21RENT
:61:2701010102RC100,NTRFK-44//B2
:61:2612311231C1,00NMSCNONREF
:62F:C270102USD650,50
-}`,
      "x.sta",
    );
    expect(r.statement).toMatchObject({ source: "file:mt940", opening: 100_000, closing: 65_050 });
    expect(r.statement.lines).toEqual([
      {
        day: "2026-12-31",
        amount: -25_050,
        text: "RENT TRANSFER JANUARY RENT",
        reference: null,
        ref: "B1",
      },
      { day: "2027-01-02", amount: -10_000, text: "", reference: "K-44", ref: "B2" },
      { day: "2026-12-31", amount: 100, text: "", reference: null, ref: null },
    ]);
  });

  it("says what to do with a PDF, a picture and an old Excel file", () => {
    expect(() => file("%PDF-1.4", "s.pdf")).toThrow("PDF");
    expect(() => file("\u0000\u0001", "s.csv")).toThrow("not a statement");
    expect(() => file("<html></html>", "s.csv")).toThrow("not a statement");
    expect(() => file("x", "s.xls")).toThrow("old Excel");
    expect(() => file("", "s.csv")).toThrow("no payment");
  });
});
