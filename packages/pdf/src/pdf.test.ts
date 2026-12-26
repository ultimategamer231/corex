import { describe, expect, it } from "vitest";
import { money } from "@corex/core/money";
import { extractText, getDocumentProxy } from "unpdf";
import {
  renderCertificatePdf,
  renderGradeReportPdf,
  renderAccountStatementPdf,
  renderGuestBillPdf,
  renderGuestReceiptPdf,
  renderInvoicePdf,
  renderPatientCardPdf,
  renderPayslipPdf,
  renderIdCardsPdf,
  renderReceiptPdf,
  renderLabResultPdf,
  renderPrescriptionPdf,
  renderReferralPdf,
  renderReportPdf,
  renderReportCardPdf,
  renderMemberCardsPdf,
  renderStatementsPdf,
  renderTableCodesPdf,
  renderTranscriptPdf,
  renderAgainstAdvicePdf,
  renderStaySummaryPdf,
  renderTreatmentPlanPdf,
} from "./index";

const org = {
  orgName: "Bethel High School",
  address: "Carey & Johnson Street, Monrovia",
  phone: "+231 770 021 026",
  letterheadText: "Excellence in learning",
};
const generatedAt = new Date("2026-10-24T01:30:00Z");

async function text(pdf: Buffer): Promise<string> {
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const { text } = await extractText(doc, { mergePages: true });
  return text;
}

describe("receipt PDF (CORE-10)", () => {
  it("renders with letterhead, number, amount and generation time", async () => {
    const pdf = await renderReceiptPdf({
      org,
      timezone: "Africa/Monrovia",
      number: 42,
      invoiceNumber: 7,
      receivedFrom: "Jartu Kollie",
      amount: { amountMinor: 500000n, currency: "LRD" },
      method: "mobile_money",
      reference: "OM-88231",
      receivedAt: "2026-10-23T14:05:00Z",
      receivedBy: "Bursar",
      balanceAfter: { amountMinor: 1000000n, currency: "LRD" },
      generatedAt,
    });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const content = await text(pdf);
    for (const expected of [
      "Bethel High School",
      "Excellence in learning",
      "RCT-000042",
      "INV-000007",
      "L$5,000.00",
      "L$10,000.00",
      "Mobile money",
      "OM-88231",
      "Generated 24 Oct 2026, 01:30",
    ]) {
      expect(content).toContain(expected);
    }
  });

  it("marks a voided payment's receipt with the reason", async () => {
    const pdf = await renderReceiptPdf({
      org,
      timezone: "Africa/Monrovia",
      number: 43,
      invoiceNumber: 7,
      receivedFrom: "Jartu Kollie",
      amount: { amountMinor: 100n, currency: "USD" },
      method: "cash",
      receivedAt: "2026-10-23T14:05:00Z",
      balanceAfter: { amountMinor: 0n, currency: "USD" },
      voidReason: "Wrong student",
      generatedAt,
    });
    expect(await text(pdf)).toContain("VOID: Wrong student");
  });

  it("prints a receipt for a deposit, before there is a bill", async () => {
    const pdf = await renderReceiptPdf({
      org,
      timezone: "Africa/Monrovia",
      number: 1004,
      invoiceNumber: null,
      purpose: "Stay in a ward",
      receivedFrom: "Jartu Kollie",
      amount: { amountMinor: 5000n, currency: "USD" },
      method: "cash",
      receivedAt: "2026-10-23T14:05:00Z",
      balanceAfter: null,
      generatedAt,
    });
    const content = await text(pdf);
    for (const expected of ["Deposit receipt", "DEP-001004", "US$50.00", "Stay in a ward"])
      expect(content).toContain(expected);
    expect(content).not.toMatch(/invoice|Balance/);
  });

  it("lists each way of paying on one receipt (CLN-33)", async () => {
    const pdf = await renderReceiptPdf({
      org,
      timezone: "Africa/Monrovia",
      number: 44,
      invoiceNumber: 7,
      receivedFrom: "Jartu Kollie",
      amount: { amountMinor: 2500n, currency: "USD" },
      method: "cash",
      parts: [
        { method: "cash", amount: { amountMinor: 1000n, currency: "USD" } },
        {
          method: "mobile_money",
          amount: { amountMinor: 1500n, currency: "USD" },
          reference: "OM-55210",
        },
      ],
      receivedAt: "2026-10-23T14:05:00Z",
      balanceAfter: { amountMinor: 0n, currency: "USD" },
      generatedAt,
    });
    const content = await text(pdf);
    for (const expected of ["US$25.00", "US$10.00", "US$15.00", "Mobile money, OM-55210"])
      expect(content).toContain(expected);
    expect(content).not.toContain("Payment method");
  });
});

describe("invoice PDF", () => {
  it("shows a discount as its own line (CLN-32)", async () => {
    const pdf = await renderInvoicePdf({
      org,
      timezone: "Africa/Monrovia",
      number: 8,
      status: "issued",
      issueDate: "2026-10-01",
      billTo: { name: "Jartu Kollie" },
      lines: [
        {
          description: "X-ray",
          quantity: "1",
          unit: { amountMinor: 1500n, currency: "USD" },
          amount: { amountMinor: 1500n, currency: "USD" },
        },
      ],
      reductions: [
        { description: "Discount: staff family", amount: { amountMinor: 500n, currency: "USD" } },
      ],
      total: { amountMinor: 1000n, currency: "USD" },
      paid: { amountMinor: 0n, currency: "USD" },
      balance: { amountMinor: 1000n, currency: "USD" },
      generatedAt,
    });
    const content = await text(pdf);
    for (const expected of ["Discount: staff family", "-US$5.00", "US$10.00"])
      expect(content).toContain(expected);
  });

  it("renders lines, currency in headers and balance", async () => {
    const pdf = await renderInvoicePdf({
      org,
      timezone: "Africa/Monrovia",
      number: 7,
      status: "partially_paid",
      issueDate: "2026-10-01",
      dueDate: "2026-10-31",
      billTo: { name: "Jartu Kollie", detail: "Grade 10 A" },
      lines: [
        {
          description: "Tuition, Semester 1",
          quantity: "1",
          unit: { amountMinor: 1500000n, currency: "LRD" },
          amount: { amountMinor: 1500000n, currency: "LRD" },
        },
      ],
      total: { amountMinor: 1500000n, currency: "LRD" },
      paid: { amountMinor: 500000n, currency: "LRD" },
      balance: { amountMinor: 1000000n, currency: "LRD" },
      generatedAt,
    });
    const content = await text(pdf);
    for (const expected of [
      "INV-000007",
      "Tuition, Semester 1",
      "Amount (LRD)",
      "Balance due",
      "L$10,000.00",
      "1 Oct 2026",
    ]) {
      expect(content).toContain(expected);
    }
  });
});

const student = { name: "Ama Kpadeh", studentNumber: "TC-2026-0001", program: "BSc Computing" };
const rows = [
  {
    code: "MATH 101",
    title: "College Algebra",
    credits: 3,
    score: "85.00",
    letter: "B",
    gradePoints: "3.00",
  },
  {
    code: "ENG 101",
    title: "English Composition",
    credits: 3,
    score: "92.50",
    letter: "A",
    gradePoints: "4.00",
  },
];

describe("grade report and transcript PDFs (SCH-08)", () => {
  it("renders the grade report with letterhead, results and GPA", async () => {
    const pdf = await renderGradeReportPdf({
      org,
      timezone: "Africa/Monrovia",
      documentNumber: "GR-TC-2026-0001-S1",
      student,
      term: "2026/2027 Semester 1",
      rows,
      termGpa: "3.50",
      cgpa: "3.50",
      creditsEarned: 6,
      generatedAt,
    });
    const content = await text(pdf);
    for (const expected of [
      "Bethel High School",
      "Excellence in learning",
      "Grade report",
      "GR-TC-2026-0001-S1",
      "Ama Kpadeh",
      "TC-2026-0001",
      "2026/2027 Semester 1",
      "MATH 101",
      "92.50",
      "Term GPA",
      "3.50",
      "Generated 24 Oct 2026, 01:30",
    ]) {
      expect(content).toContain(expected);
    }
  });

  it("renders the transcript with every term, CGPA and credits", async () => {
    const pdf = await renderTranscriptPdf({
      org,
      timezone: "Africa/Monrovia",
      documentNumber: "TR-TC-2026-0001-202610240130",
      student,
      terms: [
        { name: "2025/2026 Semester 1", rows, gpa: "3.50", creditsEarned: 6 },
        {
          name: "2025/2026 Semester 2",
          rows: [
            {
              code: "MATH 201",
              title: "Calculus",
              credits: 3,
              score: "71.00",
              letter: "C",
              gradePoints: "2.00",
              note: "Repeated later",
            },
          ],
          gpa: "2.00",
          creditsEarned: 3,
        },
      ],
      cgpa: "3.00",
      creditsEarned: 9,
      creditsRequired: 120,
      generatedAt,
    });
    const content = await text(pdf);
    for (const expected of [
      "Academic transcript",
      "TR-TC-2026-0001-202610240130",
      "2025/2026 Semester 1",
      "2025/2026 Semester 2",
      "Repeated later",
      "Cumulative GPA",
      "9 of 120",
      "Generated 24 Oct 2026, 01:30",
    ]) {
      expect(content).toContain(expected);
    }
  });
});

describe("student ID cards", () => {
  const card = (n: number) => ({
    name: `Student ${n}`,
    className: "Grade 11 A",
    studentNumber: `BHS-${n}`,
    emergency: n === 1 ? { name: "Comfort Doe, mother", phone: "+231 770 111 222" } : null,
  });

  it("prints five to a page, with the emergency phone on the back", async () => {
    const pdf = await renderIdCardsPdf({
      org,
      validUntil: "July 2027",
      cards: Array.from({ length: 6 }, (_, i) => card(i + 1)),
    });
    expect((await getDocumentProxy(new Uint8Array(pdf))).numPages).toBe(2);
    const content = await text(pdf);
    for (const expected of ["Student 1", "BHS-6", "July 2027", "+231 770 111 222", "Comfort Doe"])
      expect(content).toContain(expected);
    expect(content.match(/In an emergency/g)).toHaveLength(1);
  });
});

describe("report card PDF (SCH-08)", () => {
  it("renders subjects, period scores, averages, attendance and letterhead", async () => {
    const pdf = await renderReportCardPdf({
      org,
      timezone: "Africa/Monrovia",
      documentNumber: "RC-BHS-2026-0007-S1",
      student: {
        name: "Kebeh Doe",
        studentNumber: "BHS-2026-0007",
        gradeSection: "Grade 11 A",
        year: "2026/2027",
      },
      period: "Semester 1",
      columns: ["P1", "P2", "P3", "Exam"],
      rows: [
        {
          subject: "Mathematics",
          scores: ["80.00", "75.00", "90.00", "70.00"],
          average: "78.75",
          passed: true,
        },
        {
          subject: "Chemistry",
          scores: ["60.00", "65.00", null, "62.00"],
          average: "62.33",
          passed: false,
        },
      ],
      overallAverage: "70.54",
      passMark: 70,
      classTeacher: "Musa Kromah",
      result: "Passed 1 of 2 subjects",
      remarks: [
        { title: "Class teacher's remarks", text: "Chemistry needs more attention." },
        { title: "Principal's remarks" },
      ],
      signatures: ["Class teacher", "Principal", "Parent or guardian"],
      rank: "3 of 42",
      attendance: { present: 58, absent: 2, late: 3, excused: 1 },
      generatedAt,
    });
    const content = await text(pdf);
    for (const expected of [
      "Bethel High School",
      "Report card",
      "RC-BHS-2026-0007-S1",
      "Kebeh Doe",
      "Grade 11 A",
      "Mathematics",
      "78.75",
      "62.33 *",
      "70.54",
      "3 of 42",
      "present 58",
      "61 of 64",
      "Musa Kromah",
      "Passed 1 of 2 subjects",
      "Chemistry needs more attention.",
      "Principal's remarks",
      "PARENT OR GUARDIAN",
      "Generated 24 Oct 2026, 01:30",
    ]) {
      expect(content).toContain(expected);
    }
    // Labels print in capitals.
    expect(content).toMatch(/teacher.s remarks/);
  });
});

describe("finance PDFs", () => {
  it("renders a payslip from its saved lines (FIN-06)", async () => {
    const usd = (minor: bigint) => ({ amountMinor: minor, currency: "USD" as const });
    const out = await text(
      await renderPayslipPdf({
        org,
        timezone: "Africa/Monrovia",
        period: "October 2026",
        employee: {
          name: "Korpo Wleh",
          number: "EMP-001",
          position: "Sales",
          paymentMethod: "mobile money",
        },
        lines: [
          { name: "Base salary", kind: "base", amount: usd(45000n) },
          { name: "Transport allowance", kind: "allowance", amount: usd(5000n) },
          { name: "Pension", kind: "deduction", amount: usd(1350n) },
        ],
        gross: usd(50000n),
        deductions: usd(1350n),
        net: usd(48650n),
        status: "approved",
        generatedAt,
      }),
    );
    expect(out).toContain("Payslip");
    expect(out).toContain("Korpo Wleh");
    expect(out).toContain("Transport allowance");
    expect(out).toContain("$486.50");
  });

  it("renders a report table with its total", async () => {
    const out = await text(
      await renderReportPdf({
        org,
        timezone: "Africa/Monrovia",
        title: "Income and expense summary (cash basis)",
        subtitle: "2026-10-01 to 2026-10-31, in USD",
        columns: [{ label: "Month" }, { label: "Income", numeric: true }],
        rows: [["2026-10", "$1,200.00"]],
        totals: [["Total", "$1,200.00"]],
        generatedAt,
      }),
    );
    expect(out).toContain("cash basis");
    expect(out).toContain("$1,200.00");
  });
});

describe("Corex invoice, receipt and quote (SPEC-ADMIN.md 9.4)", () => {
  const base = {
    company: { name: "Corex Digital Solutions", lines: ["Monrovia, Liberia", "TIN 123456"] },
    billTo: { name: "Hope Medical Center", lines: ["Esther Dolo", "Ganta, Liberia"] },
    lines: [
      {
        title: "Milestone 2 of 3 (30%)",
        details: "Clinic Management, contract CT-26-09-001",
        quantity: "1",
        unit: "US$750.00",
        amount: "US$750.00",
      },
    ],
    totals: [
      { label: "Subtotal", value: "US$750.00" },
      { label: "Discount (10%)", value: "-US$75.00" },
    ],
    note: "Thank you for paying early.",
    questions: ["billing@corex.example"],
    paymentInfo: "Orange Money: +231 [number]",
    terms: "Payment is due within 7 days.",
    generatedAt: "31 Oct 2026, 20:30",
    status: null,
    facts: [],
    highlight: null,
    payments: [],
  };

  it("renders the invoice layout with number, totals, footer and generation time", async () => {
    const { renderBillingPdf } = await import("./index");
    const pdf = await renderBillingPdf({
      ...base,
      kind: "invoice",
      number: "CX-26-10-003",
      watermark: null,
      meta: [
        { label: "Date", value: "31 Oct 2026" },
        { label: "Due", value: "7 Nov 2026" },
      ],
      status: { label: "PART PAID", tone: "part" },
      payments: [{ label: "4 Nov 2026 · Cash · RC-26-11-001", amount: "US$300.00" }],
      grand: { label: "BALANCE DUE", value: "US$375.00", tone: "primary" },
    });
    const content = await text(pdf);
    for (const expected of [
      "INVOICE",
      "CX-26-10-003",
      "Hope Medical Center",
      "Milestone 2 of 3 (30%)",
      "-US$75.00",
      "PART PAID",
      "PAYMENTS RECEIVED",
      "4 Nov 2026 · Cash · RC-26-11-001",
      "BALANCE DUE",
      "US$375.00",
      "PAYMENT METHODS",
      "Orange Money: +231 [number]",
      "Generated 31 Oct 2026, 20:30",
      "Page 1 of 1",
    ]) {
      expect(content).toContain(expected);
    }
  });

  it("marks drafts and titles receipts and quotes", async () => {
    const { renderBillingPdf } = await import("./index");
    const draft = await text(
      await renderBillingPdf({
        ...base,
        kind: "invoice",
        number: null,
        watermark: "DRAFT",
        meta: [],
        grand: { label: "TOTAL DUE", value: "US$675.00", tone: "primary" },
      }),
    );
    expect(draft).toContain("DRAFT");
    expect(draft).toContain("Number assigned on sending");
    const receipt = await text(
      await renderBillingPdf({
        ...base,
        kind: "receipt",
        number: "RC-26-10-002",
        watermark: null,
        meta: [{ label: "Issued", value: "18 Nov 2026" }],
        status: { label: "PAID IN FULL", tone: "paid" },
        facts: [{ label: "Received on", value: "4 Nov 2026" }],
        highlight: { value: "US$300.00", note: "Balance cleared" },
        grand: { label: "OUTSTANDING BALANCE", value: "US$0.00", tone: "paid" },
      }),
    );
    for (const expected of [
      "PAYMENT RECEIPT",
      "AMOUNT RECEIVED",
      "PAID IN FULL",
      "Received on",
      "4 Nov 2026",
      "OUTSTANDING BALANCE",
    ]) {
      expect(receipt).toContain(expected);
    }
    const quote = await text(
      await renderBillingPdf({
        ...base,
        kind: "quote",
        number: "Quote for St. Peter's College",
        watermark: null,
        meta: [],
        grand: { label: "TOTAL", value: "US$4,000.00", tone: "primary" },
      }),
    );
    expect(quote).toContain("QUOTE");
  });
});

describe("QR code stands", () => {
  it("puts four on a page, each with its table", async () => {
    const pdf = await renderTableCodesPdf({
      orgName: "Corex Restaurant and Bar",
      headline: "Eat with us, and the 5th visit is half price.",
      codes: Array.from({ length: 5 }, (_, i) => ({
        label: `Table ${i + 1}`,
        qr: { size: 2, path: "M0 0h1v1h-1z" },
      })),
    });
    expect((await getDocumentProxy(new Uint8Array(pdf))).numPages).toBe(2);
    const content = await text(pdf);
    expect(content).toContain("Table 5");
    expect(content.replace(/\s+/g, " ")).toContain("the 5th visit is half price");
  });
});

describe("member cards", () => {
  it("puts ten on a page, each with its name and number", async () => {
    const pdf = await renderMemberCardsPdf({
      org: { orgName: "Corex Community Church", phone: "+231 77 000 0500" },
      cards: Array.from({ length: 11 }, (_, i) => ({
        name: `Grace Toe ${i + 1}`,
        number: `CCC-${String(i + 1).padStart(4, "0")}`,
        qr: { size: 2, path: "M0 0h1v1h-1z" },
      })),
    });
    expect((await getDocumentProxy(new Uint8Array(pdf))).numPages).toBe(2);
    const content = await text(pdf);
    expect(content).toContain("Grace Toe 11");
    expect(content).toContain("CCC-0010");
  });
});

describe("hospital papers", () => {
  it("prints a patient card with nothing about their health", async () => {
    const pdf = await renderPatientCardPdf({
      org: { orgName: "Corex Medical Center", address: "Mechlin Street, Monrovia", phone: "0770" },
      name: "Kebeh Kamara",
      number: "PT-2026-00318",
      dateOfBirth: "1992-06-11",
      qr: { size: 2, path: "M0 0h1v1h-1z" },
    });
    expect((await getDocumentProxy(new Uint8Array(pdf))).numPages).toBe(1);
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of ["Kebeh Kamara", "PT-2026-00318", "please return it to", "Mechlin Street"])
      expect(content).toContain(part);
  });

  it("prints a referral letter with the allergies", async () => {
    const pdf = await renderReferralPdf({
      org,
      timezone: "Africa/Monrovia",
      writtenAt: "2026-12-24T10:00:00Z",
      to: "County hospital, surgery",
      patient: { name: "Kebeh Kamara", detail: "PT-2026-00318, female", allergies: "Penicillin" },
      letter: "Please look at the hernia.",
      doctor: "Dr. Martha Tamba",
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of ["County hospital", "Allergies: Penicillin", "hernia", "Dr. Martha Tamba"])
      expect(content).toContain(part);
  });
});

describe("lab result PDF (CLN-17)", () => {
  it("prints what was found next to the normal values, and says that it is a correction", async () => {
    const pdf = await renderLabResultPdf({
      org,
      timezone: "Africa/Monrovia",
      test: "Full blood count",
      patient: { name: "Kebeh Kamara", detail: "PT-2026-00318, female, 34 years" },
      doctor: "Dr. Martha Tamba",
      askedAt: "2026-12-24T10:00:00Z",
      sampleAt: "2026-12-24T10:10:00Z",
      sentAt: "2026-12-24T11:00:00Z",
      sentBy: "Samuel Kerkula",
      rows: [
        { name: "Hemoglobin", value: "10.8 g/dL", normal: "12 to 15.5", flag: "Low" },
        { name: "White cells", value: "7.2 x10⁹/L", normal: "4 to 11", flag: null },
      ],
      note: "Repeat in a week.",
      correction: { version: 2, reason: "Wrong tube" },
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of [
      "10.8 g/dL",
      "12 to 15.5",
      "Low",
      "x10^9/L",
      "version 2",
      "Wrong tube",
      "Samuel Kerkula",
      "Repeat in a week",
    ])
      expect(content).toContain(part);
  });
});

describe("church papers", () => {
  const qr = { size: 2, path: "M0 0h1v1h-1z" };
  const certificate = {
    church: "Corex Community Church",
    title: "Certificate of Marriage",
    name: "Moses Dennis and Comfort Johnson",
    sentence: "were joined together in holy matrimony on 6 December 2026, by Pastor Emmanuel Sumo.",
    number: "MAR-2026-0004",
    qr,
    signatures: [
      { name: "Emmanuel Sumo", detail: "Pastor" },
      { name: "Comfort Johnson", detail: "Church office" },
    ],
  };

  it("puts a certificate on one page, also with the longest names", async () => {
    const content = await text(await renderCertificatePdf(certificate));
    for (const part of ["Certificate of Marriage", "MAR-2026-0004", "Church office"])
      expect(content).toContain(part);
    const long = await renderCertificatePdf({
      ...certificate,
      name: `${"Emmanuel Nyenswah-Kollie Garmondeh ".repeat(3)} and ${"Princess Kebbeh Sirleaf Doe ".repeat(4)}`,
      sentence: `child of ${"Nyenswah Garmondeh ".repeat(8)}, was dedicated to the Lord on 6 December 2026 at ${"Paynesville Town Hall ".repeat(5)}, by ${"Pastor Emmanuel Sumo ".repeat(5)}`,
      signatures: certificate.signatures.slice(0, 1),
    });
    expect((await getDocumentProxy(new Uint8Array(long))).numPages).toBe(1);
  });

  it("gives every member a statement of their own", async () => {
    const member = (n: number) => ({
      name: `Grace Toe ${n}`,
      number: `CCC-${n}`,
      rows: [{ type: "Tithes", amounts: ["none", "US$240.00"] }],
      total: ["none", "US$240.00"],
      notes: ["Payments still being checked are not included."],
    });
    const pdf = await renderStatementsPdf({
      org,
      timezone: "Africa/Monrovia",
      period: "1 January to 23 December 2026",
      columns: ["Liberian dollars", "US dollars"],
      members: [member(1), member(2), member(3)],
      signer: { name: "Moses Dennis", detail: "Treasurer" },
      generatedAt,
    });
    expect((await getDocumentProxy(new Uint8Array(pdf))).numPages).toBe(3);
    const content = await text(pdf);
    for (const part of ["Giving statement", "Grace Toe 3", "Total given", "Moses Dennis"])
      expect(content).toContain(part);
  });
});

describe("prescription and treatment plan PDFs", () => {
  it("prints every medicine with its use, and the allergies (CLN-28)", async () => {
    const pdf = await renderPrescriptionPdf({
      org,
      timezone: "Africa/Monrovia",
      writtenAt: "2026-12-24T10:00:00Z",
      patient: { name: "Kebeh Kamara", detail: "PT-2026-00318, female", allergies: "Penicillin" },
      medicines: [
        { name: "Paracetamol 500 mg", use: "2 tablets, three times a day, 3 days" },
        { name: "Zinc 20 mg", use: "1 tablet, once a day, 10 days", note: "With food" },
      ],
      doctor: "Dr. Martha Tamba",
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of [
      "Allergies: Penicillin",
      "Paracetamol 500 mg",
      "2 tablets, three times a day, 3 days",
      "With food",
      "Dr. Martha Tamba",
    ])
      expect(content).toContain(part);
  });

  it("prints the offer with its total and what the patient signs (CLN-19)", async () => {
    const pdf = await renderTreatmentPlanPdf({
      org,
      timezone: "Africa/Monrovia",
      offeredAt: "2026-12-24T10:00:00Z",
      patient: { name: "Boima Flomo", detail: "PT-2026-00301" },
      doctor: "Dr. Martha Tamba",
      rows: [
        {
          name: "Physiotherapy session",
          note: "Lower back",
          quantity: 6,
          unit: "$20",
          total: "$120",
        },
        { name: "Belt", quantity: 1, unit: "$12", total: "$12" },
      ],
      total: "$132",
      payments: [{ when: "Payment 1, 24 December 2026", amount: "$40" }],
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of [
      "Lower back",
      "$132",
      "Payment 1",
      "Nothing is billed before the patient says yes",
      "Patient or family",
    ])
      expect(content).toContain(part);
  });
});

describe("papers of a stay in a ward", () => {
  const patient = { name: "Garmai Sackie", detail: "PT-2026-00274", allergies: "Groundnuts" };

  it("prints the summary with the medicines, the day to come back and the correction", async () => {
    const pdf = await renderStaySummaryPdf({
      org,
      timezone: "Africa/Monrovia",
      patient,
      ward: "Women's ward",
      cameAt: "2026-12-22T10:00:00Z",
      leftAt: null,
      whatItWas: "Severe malaria",
      whatWasDone: "Medicine by drip for two days",
      atHome: "Rest and drink a lot",
      medicines: [{ name: "Coartem 20/120", use: "4 tablets, morning and evening, 3 days" }],
      comeBack: "2 January 2027, Dr. Martha Tamba",
      doctor: "Dr. Martha Tamba",
      signedAt: "2026-12-24T10:00:00Z",
      correction: "The wrong medicine",
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of [
      "Allergies: Groundnuts",
      "Women's ward, from",
      "Severe malaria",
      "Coartem 20/120",
      "Rest and drink a lot",
      "2 January 2027",
      "replaces an earlier one: The wrong medicine",
    ])
      expect(content).toContain(part);
  });

  it("prints a form to sign for leaving against advice, without the reason of the stay", async () => {
    const pdf = await renderAgainstAdvicePdf({
      org,
      timezone: "Africa/Monrovia",
      patient,
      ward: "Women's ward",
      doctor: "Dr. Martha Tamba",
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of ["Garmai Sackie", "advises me to stay", "Witness"])
      expect(content).toContain(part);
    expect(content).not.toContain("Groundnuts");
  });
});

describe("papers of a hotel guest", () => {
  const usd = (n: number) => money(n, "USD");

  it("prints the invoice of a company with the guest of every line", async () => {
    const pdf = await renderGuestBillPdf({
      org,
      timezone: "Africa/Monrovia",
      title: "Invoice",
      whose: "Company",
      notes: ["Tubman Boulevard, Sinkor", "Please pay until Mon 1 Mar"],
      number: "C-1003",
      guest: "Rivercess Water Project",
      stay: "January 2027",
      lines: [{ day: "12 Jan", what: "Night in room 204", who: "Naomi Reeves", amount: usd(6000) }],
      discount: null,
      total: usd(6000),
      tax: null,
      payments: [],
      paid: usd(0),
      balance: usd(6000),
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of ["Invoice", "COMPANY", "Naomi Reeves", "Please pay until", "C-1003"])
      expect(content).toContain(part);
    expect(content).not.toContain("Bill");
  });

  it("prints the statement of a company with the balance after every line", async () => {
    const pdf = await renderAccountStatementPdf({
      org,
      timezone: "Africa/Monrovia",
      company: "Rivercess Water Project",
      notes: ["Ruth Kollie"],
      period: "1 January to 5 March 2027",
      before: usd(10000),
      rows: [
        {
          day: "1 Feb",
          what: "Invoice C-1003",
          charged: usd(6000),
          paid: null,
          balance: usd(16000),
        },
        {
          day: "9 Feb",
          what: "Bank, receipt R-1010",
          charged: null,
          paid: usd(16000),
          balance: usd(0),
        },
      ],
      charged: usd(6000),
      paid: usd(16000),
      balance: usd(0),
      coming: "US$45.00 is not on a sent invoice yet.",
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of ["Statement", "US$100.00", "US$160.00", "R-1010", "US$45.00"])
      expect(content).toContain(part);
  });

  it("prints a bill with the discount, the tax in it and both currencies", async () => {
    const pdf = await renderGuestBillPdf({
      org,
      timezone: "Africa/Monrovia",
      number: "SG-1002",
      guest: "Daniel Weah",
      stay: "Room 104, 12 to 15 January",
      lines: [{ day: "12 Jan", what: "Night in room 104", amount: usd(4500) }],
      discount: usd(-500),
      total: usd(4000),
      tax: { name: "GST", amount: usd(364) },
      payments: [
        {
          day: "12 Jan",
          how: "Cash",
          receipt: "R-1001",
          amount: money(380000, "LRD"),
          counts: usd(2000),
        },
      ],
      paid: usd(2000),
      balance: usd(2000),
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of [
      "SG-1002",
      "Night in room 104",
      "GST in it",
      "R-1001",
      "counts as US$20.00",
      "Left to pay",
    ])
      expect(content).toContain(part);
  });

  it("prints a receipt with the rate, and says when it was taken back", async () => {
    const pdf = await renderGuestReceiptPdf({
      org,
      timezone: "Africa/Monrovia",
      number: "R-1001",
      refund: false,
      guest: "Daniel Weah",
      bill: "SG-1002",
      amount: money(380000, "LRD"),
      how: "Mobile money",
      reference: "MP7712",
      rate: "L$190 for US$1",
      countsFor: usd(2000),
      at: "2027-01-12T15:40:00Z",
      by: "Lela Johnson",
      toCheck: false,
      takenBack: "Wrong guest",
      balance: usd(2500),
      generatedAt,
    });
    const content = (await text(pdf)).replace(/\s+/g, " ");
    for (const part of [
      "R-1001",
      "MP7712",
      "L$190 for US$1",
      "TAKEN BACK: Wrong guest",
      "US$25.00",
    ])
      expect(content).toContain(part);
  });
});
