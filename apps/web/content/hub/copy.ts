// Text of the Business Hub's front page, menu and homepage band.
import type { HubJob, HubType } from "@/lib/hub/types";
import type { SheetKind } from "./sheets";

export const hub = {
  name: "Business Hub",
  path: "/hub",
  meta: {
    title: "Business Hub: guides, Excel templates and calculators for Liberia",
    description:
      "Practical guides, Excel templates and calculators for susu groups, shops and schools in Liberia. Keep USD and LRD apart. No account needed.",
  },
  hero: {
    title: "Know where the money went.",
    /** What the hub holds today decides the words, so the page never promises a missing file. */
    lead: {
      withTemplates:
        "Guides, Excel templates and calculators for susu groups, shops and schools in Liberia.",
      withoutTemplates: "Guides and calculators for susu groups, shops and schools in Liberia.",
      allFree: "All are free, and none needs an account.",
      mostFree: "Most are free, and none needs an account.",
    },
    browse: "Browse the tools",
    loan: "Work out a loan",
    drawers: {
      label: "Two drawers at closing time: 415 US dollars and 8,800 Liberian dollars",
      usd: { name: "US dollar drawer", amount: "$415" },
      lrd: { name: "Liberian dollar drawer", amount: "L$8,800" },
    },
  },
  jobsTitle: "What do you need to keep track of?",
  jobsLabel: "Choose a job",
  tools: {
    title: "All the tools",
    lead: "Use them online, or keep the file.",
    searchLabel: "Search",
    searchPlaceholder: "Try loan, school fees or susu",
    jumpLabel: "Jump to",
    none: "Nothing matches that. Try another word, or show everything again.",
    reset: "Show everything",
    found: (count: number) => (count === 1 ? "1 tool found" : `${count} tools found`),
  },
  software: {
    title: "When a spreadsheet is no longer enough",
    text: "A workbook suits one person on one computer. Corex Financial Management lets your whole team record at once, and keeps USD, LRD and mobile money apart.",
    image: {
      src: "/screens/finance-overview.webp",
      alt: "Corex Financial Management: bank, cash and mobile money balances with a chart of income and expenses",
    },
  },
  footerLead: "The Business Hub is made by Corex, a software company in Monrovia.",
  menu: {
    search: "Search",
    searchLong: "Search the tools",
    website: "Corex website",
    demo: "Try a demo",
    whatsapp: "WhatsApp us",
  },
  /** The database did not answer; ready-made pages stay as they were. */
  error: {
    title: "This page did not load",
    text: "Something went wrong on our side. Please try again in a few minutes. A download link stays good, and nothing was used up.",
    button: "Try again",
  },
  notFound: {
    title: "We could not find that tool",
    text: "The address may be old or mistyped. Everything in the Business Hub is on one page.",
    button: "See all the tools",
  },
} as const;

/** The menu and the groups on the front page, in this order. */
export const hubGroups: { type: HubType; id: string; title: string; text: string }[] = [
  { type: "template", id: "templates", title: "Templates", text: "Excel files, ready to fill in." },
  { type: "guide", id: "guides", title: "Guides", text: "How to do it, step by step." },
  {
    type: "calculator",
    id: "calculators",
    title: "Calculators",
    text: "Type a number, get an answer.",
  },
  { type: "handbook", id: "handbooks", title: "Handbooks", text: "The full method, to keep." },
];

/** The word for one tool in lists of links. */
export const typeNames: Record<HubType, string> = {
  template: "Template",
  guide: "Guide",
  calculator: "Calculator",
  handbook: "Handbook",
};

export type JobPanel = {
  id: HubJob;
  name: string;
  text: string;
  /** The sheet shown beside it, once its template is published. */
  sheet: SheetKind;
  template: { slug: string; button: string };
  /** The button while the template is not published. */
  guide: { slug: string; button: string };
  /** A demo to try, by subdomain (content/products.ts). */
  demo?: { subdomain: string; label: string };
};

export const jobPanels: JobPanel[] = [
  {
    id: "susu",
    name: "Susu money",
    text: "See who has paid, who is late and whose turn comes next. Then nobody argues at the end of the round.",
    sheet: "susu",
    template: { slug: "susu-tracker", button: "Get the susu tracker" },
    guide: { slug: "start-a-susu-business", button: "Read the guide" },
  },
  {
    id: "currencies",
    name: "US and Liberian dollars",
    text: "Two currencies in one drawer hide mistakes. Give each its own balance and count both every day.",
    sheet: "cash",
    template: { slug: "multi-currency-cashbook", button: "See the cashbook" },
    guide: { slug: "usd-and-lrd-cashbook", button: "Read the guide" },
    demo: { subdomain: "demo-finance", label: "Financial Management demo" },
  },
  {
    id: "fees",
    name: "School fees",
    text: "See what every family still owes, and match each payment to a receipt before the semester ends.",
    sheet: "fees",
    template: { slug: "tuition-tracker", button: "Get the tuition tracker" },
    guide: { slug: "tuition-collection", button: "Read the guide" },
    demo: { subdomain: "demo-school", label: "High School demo" },
  },
];

/** The band on the homepage. Shows the first three of these that are published. */
export const hubBand = {
  title: "Not ready for software? Start here.",
  withTemplates:
    "The Business Hub has guides, Excel templates and calculators for susu groups, shops and schools.",
  withoutTemplates:
    "The Business Hub has guides and calculators for susu groups, shops and schools.",
  button: "Open the Business Hub",
  slugs: ["loan-calculator", "tuition-tracker", "usd-and-lrd-cashbook", "tuition-collection"],
};
