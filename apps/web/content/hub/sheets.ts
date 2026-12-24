// Sample sheets drawn on the hub's front page. Invented names and amounts, and the
// totals are checked in sheets.test.ts.
export type SheetKind = "fees" | "susu" | "cash";

export type SampleSheet = {
  file: string;
  alt: string;
  title: string;
  tabs: string[];
  /** The open tab. */
  tab: string;
  /** The selected cell: row (0 is the heading) and column. */
  selected: [number, number];
  formula: string;
  /** Widths as CSS grid fractions. */
  widths: string;
  align: ("left" | "right" | "center")[];
  rows: string[][];
  /** The last row is a total. */
  total: boolean;
};

export const sampleNote = "Sample data";

export const sheets: Record<SheetKind, SampleSheet> = {
  fees: {
    file: "Tuition and arrears tracker.xlsx",
    alt: "The tuition tracker: fees, payments and what each student still owes",
    title: "Balances, first semester (USD)",
    tabs: ["Start Here", "Settings", "Students", "Payments", "Balances", "Report"],
    tab: "Balances",
    selected: [1, 4],
    formula: "=C3-D3",
    widths: "1.5fr 1fr 0.8fr 0.8fr 1.1fr 1.2fr",
    align: ["left", "left", "right", "right", "right", "left"],
    rows: [
      ["Student", "Class", "Fees", "Paid", "Still owed", "Paid so far"],
      ["Samuel W.", "Grade 7", "180", "100", "80", "56%"],
      ["Grace B.", "Grade 7", "180", "180", "0", "100%"],
      ["Hawa S.", "Grade 8", "200", "50", "150", "25%"],
      ["Emmanuel P.", "Grade 8", "200", "200", "0", "100%"],
      ["Blessing T.", "Grade 9", "220", "120", "100", "55%"],
      ["Total", "", "980", "650", "330", "66%"],
    ],
    total: true,
  },
  susu: {
    file: "Susu contribution tracker.xlsx",
    alt: "The susu tracker: weekly contributions, late payments and payout order",
    title: "Round 1, LRD 500 a week",
    tabs: ["Start Here", "Settings", "Members", "Payments", "Round", "Report"],
    tab: "Round",
    selected: [2, 3],
    formula: "Late",
    widths: "1.5fr 0.9fr 0.9fr 0.9fr 0.9fr 1fr 1fr",
    align: ["left", "right", "right", "right", "right", "right", "center"],
    rows: [
      ["Member", "Week 1", "Week 2", "Week 3", "Week 4", "Paid in", "Payout"],
      ["Mary K.", "500", "500", "500", "500", "2,000", "Week 1"],
      ["James T.", "500", "500", "Late", "500", "1,500", "Week 2"],
      ["Patience D.", "500", "500", "500", "500", "2,000", "Week 3"],
      ["Joseph M.", "500", "500", "500", "500", "2,000", "Week 4"],
      ["Comfort S.", "500", "500", "500", "500", "2,000", "Week 5"],
      ["Collected", "2,500", "2,500", "2,000", "2,500", "9,500", ""],
    ],
    total: true,
  },
  cash: {
    file: "Multi-currency cashbook.xlsx",
    alt: "The cashbook: one day of money in and out, with separate US dollar and Liberian dollar balances",
    title: "One day in the shop",
    tabs: ["Start Here", "Settings", "Cashbook", "Daily count", "Report"],
    tab: "Cashbook",
    selected: [5, 3],
    formula: "=D6+B7",
    widths: "2fr 0.8fr 1fr 1fr 1fr",
    align: ["left", "right", "right", "right", "right"],
    rows: [
      ["Description", "USD", "LRD", "USD left", "LRD left"],
      ["Opening balance", "", "", "320", "14,500"],
      ["Shop sales", "", "7,600", "320", "22,100"],
      ["Shop sales", "45", "", "365", "22,100"],
      ["Generator fuel", "", "-3,800", "365", "18,300"],
      ["Changed LRD 9,500 at 190", "50", "-9,500", "415", "8,800"],
    ],
    total: false,
  },
};
