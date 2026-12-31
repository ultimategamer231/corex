import { words } from "@/words";
// @vitest-environment node
// Screen, PDF and Excel show the same figures (FIN-08), and nothing somebody typed runs as a
// formula in the file.
import { inflateRawSync } from "node:zlib";
import { renderBusinessPaper } from "@corex/pdf/business-paper";
import { renderBusinessReport } from "@corex/pdf/business-report";
import { describe, expect, it } from "vitest";
import { PAPER_FONTS } from "../paper-fonts";
import { slipPaper } from "../payroll";
import { showFor } from "../show";
import { reportExcel } from "./excel";
import { reportPaper } from "./paper";
import type { Sheet } from "./sheet";
import { written } from "./write";

/** The parts of a zip file by name. */
function unzip(file: Buffer): Record<string, string> {
  const parts: Record<string, string> = {};
  let at = file.indexOf("PK\u0001\u0002", 0, "latin1");
  while (at !== -1 && file.readUInt32LE(at) === 0x02014b50) {
    const [method, size, name, extra, comment, start] = [
      file.readUInt16LE(at + 10),
      file.readUInt32LE(at + 20),
      file.readUInt16LE(at + 28),
      file.readUInt16LE(at + 30),
      file.readUInt16LE(at + 32),
      file.readUInt32LE(at + 42),
    ];
    const body = start + 30 + file.readUInt16LE(start + 26) + file.readUInt16LE(start + 28);
    const data = file.subarray(body, body + size);
    parts[file.toString("utf8", at + 46, at + 46 + name)] = (
      method === 8 ? inflateRawSync(data) : data
    ).toString("utf8");
    at += 46 + name + extra + comment;
  }
  return parts;
}

const sheet: Sheet = {
  slug: "ledger",
  title: "Ledger & more",
  when: "In December 2026",
  how: "in USD",
  currency: "USD",
  columns: [
    { label: "Name", kind: "text" },
    { label: "Day", kind: "day" },
    { label: "Amount", kind: "money" },
    { label: "Share", kind: "share" },
    { label: "Pieces", kind: "count" },
  ],
  rows: [
    {
      look: "line",
      cells: [
        '=HYPERLINK("http://x","y")',
        { day: "2026-12-31" },
        { minor: -125_050 },
        { percent: 12.34 },
        { count: 2.5 },
      ],
    },
    {
      look: "line",
      cells: ["<b>&\u0001", null, { minor: 1_500, currency: "XOF" }, null, { count: 3 }],
    },
    { look: "result", cells: ["Total", null, { minor: 9_007_199_254_740_991 }, null, null] },
  ],
  foot: [],
  list: true,
};
const show = showFor("US");

describe("the files of a report", () => {
  it("hold real numbers and days in Excel, exact to the cent", () => {
    const parts = unzip(reportExcel(sheet, "A & B"));
    const page = parts["xl/worksheets/sheet1.xml"] ?? "";
    expect(page).toContain("<v>-1250.50</v>");
    expect(page).toContain("<v>90071992547409.91</v>");
    expect(page).toContain("<v>1500</v>");
    expect(page).toContain("<v>46387</v>"); // 31 December 2026
    expect(page).toContain("<v>0.123</v>");
    expect(page).toContain("<v>2.5</v>");
    expect(parts["xl/styles.xml"]).toContain("&quot;XOF &quot;#,##0");
  });

  it("write what somebody typed as text, never as a formula", () => {
    const page = unzip(reportExcel(sheet, "A & B"))["xl/worksheets/sheet1.xml"] ?? "";
    expect(page).not.toContain("<f>");
    expect(page).toContain("=HYPERLINK(&quot;http://x&quot;,&quot;y&quot;)</t>");
    expect(page).toContain("&lt;b&gt;&amp;</t>");
  });

  it("show on paper what the screen shows", async () => {
    const seller = {
      name: "Red Kedjenou",
      lines: ["Randall Street"],
      logo: null,
      color: "#2c2f8f",
    };
    const paper = reportPaper(sheet, seller, show, "30 Dec 2026");
    expect(paper.rows.map((r) => r.cells)).toEqual(
      sheet.rows.map((r) => r.cells.map((value) => written(value, sheet, show))),
    );
    expect(paper.rows[0]?.cells.slice(2)).toEqual(["-1,250.50", "12.3%", "2.5"]);
    expect(paper.rows[1]?.cells[2]).toContain("1,500");
    const pdf = await renderBusinessReport(paper, PAPER_FONTS);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");

    // A long list is laid out in parts, so its time grows with its lines: five times the lines took
    // twenty-five times as long before, and a year of a busy account never came.
    const time = async (times: number) => {
      const rows = Array.from({ length: times }, () => paper.rows).flat();
      const from = performance.now();
      const pages = await renderBusinessReport({ ...paper, rows }, PAPER_FONTS);
      return [performance.now() - from, pages.length] as const;
    };
    const [short, few] = await time(150);
    const [long, many] = await time(750);
    expect(many).toBeGreaterThan(few * 2);
    expect(long / short).toBeLessThan(12);
  }, 120_000);
});

describe("a payslip on paper", () => {
  const look = { layout: "classic", color: "#2c2f8f" } as Parameters<typeof slipPaper>[1]["look"];
  const seller = { name: "Red Kedjenou", lines: [], logo: null, look };

  it("adds up what was earned and what was taken off", async () => {
    const paper = slipPaper(
      {
        currency: "USD",
        net: 47_650,
        month: "2026-12-01",
        paid: true,
        employee: {
          name: "Korpo Wleh",
          number: "E-1",
          taxNumber: "500123456",
          socialNumber: null,
          position: "Cashier",
          method: "bank",
          reference: "0021",
        },
        lines: [
          { name: "Base salary", kind: "base", amount: 50_000 },
          { name: "Transport", kind: "allowance", amount: 2_500 },
          { name: "Income tax", kind: "tax", amount: 3_850, note: "Tax table: 96,000 LRD" },
          { name: "Loan", kind: "loan", amount: 1_000 },
          { name: "Social security", kind: "employer", amount: 3_150 },
        ],
        worked: null,
        rates: ["1 USD = 190 LRD, 20 Dec 2026"],
        year: ["Income tax of this year: pay 1, tax 1, kept back 1."],
      },
      seller,
      show,
    );
    expect(paper.number).toBe("December 2026");
    expect(paper.tables.map((t) => t.foot)).toEqual([
      ["Total earnings", "525.00"],
      ["Total deductions", "48.50"],
      ["Total on top", "31.50"],
    ]);
    expect(paper.box?.value).toContain("476.50");
    expect(paper.tables[1]?.rows.map((r) => r.cells[0])).toEqual([
      "Income tax",
      words.payroll.paper.loanBack,
    ]);
    expect(paper.words).toEqual([
      "Exchange rate: 1 USD = 190 LRD, 20 Dec 2026",
      "Income tax of this year: pay 1, tax 1, kept back 1.",
    ]);
    const pdf = await renderBusinessPaper(paper, PAPER_FONTS);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
