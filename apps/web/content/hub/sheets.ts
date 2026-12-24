// Sample sheets drawn on the hub's front page. They show the columns and
// tabs of the real files with invented names and amounts. hub.test.ts checks the sums.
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
    alt: "The tuition tracker: fees, payments, what each student still owes and who is late",
    title: "Balances in USD",
    tabs: ["Start Here", "Settings", "Students", "Payments", "Balances", "Arrears", "Statement"],
    tab: "Balances",
    selected: [1, 4],
    formula: "=C3-D3",
    widths: "1.5fr 1fr 0.8fr 0.8fr 1.1fr 1.1fr 1fr",
    align: ["left", "left", "right", "right", "right", "right", "left"],
    rows: [
      ["Student", "Class", "To pay", "Paid", "Still owed", "Late today", "Status"],
      ["Samuel W.", "Grade 7", "180", "100", "80", "26", "Late"],
      ["Grace B.", "Grade 7", "180", "180", "0", "0", "Paid"],
      ["Hawa S.", "Grade 8", "200", "50", "150", "90", "Late"],
      ["Emmanuel P.", "Grade 8", "200", "200", "0", "0", "Paid"],
      ["Blessing T.", "Grade 9", "220", "160", "60", "0", "On time"],
      ["Total", "", "980", "690", "290", "116", ""],
    ],
    total: true,
  },
  susu: {
    file: "Susu contribution tracker.xlsx",
    alt: "The susu tracker: who has paid each week, who is late and who gets each payout",
    title: "Round, LRD 500 a week",
    tabs: ["Start Here", "Settings", "Members", "Payouts", "Contributions", "Round", "Report"],
    tab: "Round",
    selected: [3, 4],
    formula: "Late",
    widths: "1.3fr 1fr 1fr 1fr 1fr 1fr",
    align: ["left", "center", "center", "center", "center", "center"],
    rows: [
      ["Day", "7 Nov", "14 Nov", "21 Nov", "28 Nov", "5 Dec"],
      ["Payout to", "Mary K.", "James T.", "Fatu C.", "Peter W.", "Ruth B."],
      ["Mary K.", "Paid", "Paid", "Paid", "Paid", ""],
      ["James T.", "Paid", "Paid", "Paid", "Late", ""],
      ["Fatu C.", "Paid", "Paid", "Paid", "Paid", "Paid"],
      ["Peter W.", "Paid", "Paid", "Paid", "Paid", ""],
      ["Ruth B.", "Paid", "Paid", "Paid", "Paid", ""],
    ],
    total: false,
  },
  cash: {
    file: "Multi-currency cashbook.xlsx",
    alt: "The cashbook: one day of money in and out, with separate US dollar and Liberian dollar balances",
    title: "One day in the shop",
    tabs: ["Start Here", "Settings", "Cashbook", "Daily count", "Note counter", "Today", "Month"],
    tab: "Cashbook",
    selected: [5, 4],
    formula: "=E6+50",
    widths: "1.9fr 1.3fr 0.9fr 1fr 0.9fr 0.9fr",
    align: ["left", "left", "right", "right", "right", "right"],
    rows: [
      ["What happened", "Place", "Money in", "Money out", "USD left", "LRD left"],
      ["Balance at the start", "", "", "", "320", "14,500"],
      ["Shop sales", "Cash box LRD", "7,600", "", "320", "22,100"],
      ["Shop sales", "Cash box USD", "45", "", "365", "22,100"],
      ["Generator fuel", "Cash box LRD", "", "3,800", "365", "18,300"],
      ["Changed to USD 50", "Cash box LRD", "", "9,500", "415", "8,800"],
    ],
    total: false,
  },
};
