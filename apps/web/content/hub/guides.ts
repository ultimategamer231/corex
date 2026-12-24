// What surrounds the text of each guide. The text itself is in content/hub/guides/*.mdx.
import type { SheetKind } from "./sheets";

/** Who wrote and checked a guide. The owner gives the names before the release. */
const author = "[AUTHOR NAME]";
const reviewer = "[REVIEWER NAME]";

export type GuideCopy = {
  /** The line under the title. */
  lead: string;
  /** For search engines, up to 160 characters. */
  description: string;
  author: string;
  reviewer: string;
  /** Two amounts beside the title, taken from the guide's own example. */
  figures: { label: string; first: Figure; second: Figure };
  /** The matching file, shown once it is published in Corex Admin. */
  file: { slug: string; sheet: SheetKind; title: string; text: string; button: string };
  /** One line about the matching system. */
  software: { text: string } & ({ demo: string; label: string } | { href: string; label: string });
  next: readonly string[];
};

type Figure = { name: string; amount: string };

export const guideCopy = {
  contents: "In this guide",
  byline: (guide: Pick<GuideCopy, "author" | "reviewer">, date: string) =>
    `By ${guide.author}, checked by ${guide.reviewer}. Updated ${date}.`,
  next: "Read next",
} as const;

export const guides: Record<string, GuideCopy> = {
  "usd-and-lrd-cashbook": {
    lead: "Two currencies, two balances, one habit: count both every day.",
    description:
      "How to keep a cashbook in USD and LRD: columns for each currency, exchanges, a daily count and the month's report. With worked examples.",
    author,
    reviewer,
    figures: {
      label: "Two drawers at closing time: 415 US dollars and 8,800 Liberian dollars",
      first: { name: "US dollar drawer", amount: "$415" },
      second: { name: "Liberian dollar drawer", amount: "L$8,800" },
    },
    file: {
      slug: "multi-currency-cashbook",
      sheet: "cash",
      title: "This cashbook, ready in Excel",
      text: "It works out both balances for you, and has a daily count sheet and a monthly report.",
      button: "See the cashbook",
    },
    software: {
      text: "Several people recording at once? Corex Financial Management keeps both currencies apart for the whole team.",
      demo: "demo-finance",
      label: "Try the Finance demo",
    },
    next: ["start-a-susu-business", "tuition-collection", "loan-calculator"],
  },
  "start-a-susu-business": {
    lead: "Agree on the rules, write down every payment, and let the group see the count.",
    description:
      "How to start and manage a susu in Liberia: rules, turns, records, late payments, the organizer's fee and the daily count. With worked examples.",
    author,
    reviewer,
    figures: {
      label: "One week: 5,000 Liberian dollars collected, 4,900 paid to the member",
      first: { name: "Collected this week", amount: "L$5,000" },
      second: { name: "Paid to the member", amount: "L$4,900" },
    },
    file: {
      slug: "susu-tracker",
      sheet: "susu",
      title: "Let Excel keep the round",
      text: "The susu contribution tracker shows who has paid, who is late, whose turn is next and what must be in the box.",
      button: "Get the susu tracker",
    },
    software: {
      text: "Too many members for a workbook? Corex builds loan and microfinance systems on request.",
      href: "/software/on-request",
      label: "See systems on request",
    },
    next: ["loan-calculator", "usd-and-lrd-cashbook", "tuition-collection"],
  },
  "tuition-collection": {
    lead: "One list, one receipt for each payment, and one fixed day a week for follow-up.",
    description:
      "How a school can collect tuition on time: payment dates, receipts, a daily check, and a polite message to parents. With worked examples in USD.",
    author,
    reviewer,
    figures: {
      label: "Samuel still owes 80 US dollars this year, and 26 of them are late today",
      first: { name: "Still owed this year", amount: "$80" },
      second: { name: "Late today", amount: "$26" },
    },
    file: {
      slug: "tuition-tracker",
      sheet: "fees",
      title: "Every balance, worked out for you",
      text: "The tuition and arrears tracker shows what each student owes, who is late, and prints a statement for a parent.",
      button: "Get the tuition tracker",
    },
    software: {
      text: "Do your registrar and Finance Admin need the same records at once? Corex School Management keeps fees, receipts and grades in one place.",
      demo: "demo-school",
      label: "Try the High School demo",
    },
    next: ["usd-and-lrd-cashbook", "plan-cost", "start-a-susu-business"],
  },
};
