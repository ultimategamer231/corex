// What Corex found out about the taxes of a country (FIN-25, FIN-92). This is the only place in
// the code where a tax rate may stand, always with its source and the day it was looked up.
// Nothing here counts by itself: the business looks at it, changes it and says yes.

export type Source = { name: string; url: string };
export type StartRate = {
  /** What the tax is called from this day on. */
  name: string;
  percent: string;
  from: string;
  sources: Source[];
};
/** A tax on salaries, or a part paid by employee and employer. Amounts in the smallest unit. */
export type StartPay = {
  name: string;
  authority: string;
  kind: "steps" | "share";
  owed: "staff_tax_due" | "social_security_due";
  currency: string;
  steps: { from: number; percent: number }[] | null;
  employee: number;
  employer: number;
  /** Day of the next month by which it is paid, when it is known. */
  due_day: number | null;
  sources: Source[];
};
/** A tax to keep back when a supplier is paid (FIN-99). */
export type StartKept = { name: string; percent: number; authority: string; source: Source };
export type CountryStart = {
  /** The day everything here was looked up. */
  checked: string;
  tax: StartRate[];
  pay: StartPay[];
  /** What else somebody has to know before they pay salaries with it. */
  payWatch: string[];
  kept: StartKept[];
  keptWatch: string[];
  /** FIN-92: a country is only here when each question has an answer, and where we looked. */
  answers: Record<"offline" | "number" | "software", { answer: string; source: Source }>;
  /** What else somebody has to know before they rely on it. */
  watch: string[];
};

const LRA_DEVICES: Source = {
  name: "Liberia Revenue Authority, December 2024",
  url: "https://www.lra.gov.lr/lra-cg-jallah-outlines-liberias-path-to-automated-tax-system/",
};
const NEWSPAPER: Source = {
  name: "allAfrica, 24 December 2026",
  url: "https://allafrica.com/stories/202612240412.html",
};

const LRA = "Liberia Revenue Authority";
const KEPT_LR: Source = {
  name: "PwC Worldwide Tax Summaries, reviewed 24 September 2026",
  url: "https://taxsummaries.pwc.com/republic-of-liberia/corporate/withholding-taxes",
};
/** From a business in the country, and from one abroad. */
const KEPT_LR_RATES: [name: string, percent: number][] = [
  ["Services", 10],
  ["Management and consulting", 10],
  ["Rent of homes", 10],
  ["Interest", 15],
  ["Royalties", 15],
  ["Services from abroad", 20],
  ["Rent to somebody abroad", 15],
];

export const COUNTRY_STARTS: Partial<Record<string, CountryStart>> = {
  LR: {
    checked: "2026-12-30",
    tax: [
      {
        name: "GST",
        percent: "13",
        from: "2026-05-01",
        sources: [
          {
            name: "Ministry of Finance, draft revenue forecast 2027",
            url: "https://mfdp.gov.lr/uploads/documents/2026/11/draft-revenue-forecast-fy2027.pdf",
          },
          NEWSPAPER,
        ],
      },
      {
        name: "VAT",
        percent: "15",
        from: "2027-01-01",
        sources: [
          {
            name: "Act of December 2024",
            url: "https://www.lra.gov.lr/wp-content/uploads/2025/02/ANACTT1.pdf",
          },
          {
            name: "Liberia Revenue Authority, on the first day",
            url: "https://www.lra.gov.lr/lra-commits-to-deepening-partnership-with-civil-society-on-revenue-mobilization/",
          },
        ],
      },
    ],
    pay: [
      {
        name: "Income tax",
        authority: "Liberia Revenue Authority",
        kind: "steps",
        owed: "staff_tax_due",
        currency: "LRD",
        steps: [
          { from: 0, percent: 0 },
          { from: 7_000_000, percent: 5 },
          { from: 20_000_000, percent: 15 },
          { from: 80_000_000, percent: 25 },
        ],
        employee: 0,
        employer: 0,
        due_day: 10,
        sources: [
          {
            name: "PwC Worldwide Tax Summaries, steps",
            url: "https://taxsummaries.pwc.com/republic-of-liberia/individual/taxes-on-personal-income",
          },
          {
            name: "PwC Worldwide Tax Summaries, day of payment",
            url: "https://taxsummaries.pwc.com/republic-of-liberia/individual/tax-administration",
          },
        ],
      },
      {
        name: "Social security",
        authority: "NASSCORP",
        kind: "share",
        owed: "social_security_due",
        currency: "LRD",
        steps: null,
        employee: 4,
        employer: 6,
        due_day: null,
        sources: [
          {
            name: "PwC Worldwide Tax Summaries, social security",
            url: "https://taxsummaries.pwc.com/republic-of-liberia/individual/other-taxes",
          },
        ],
      },
    ],
    payWatch: [
      "The tax of a month is one twelfth of the tax of a year. Ask how to count somebody who starts in the middle of a year.",
      "Social security is paid at the end of every month. We found no exact last day, so ask NASSCORP.",
      "We found no highest pay for social security. Ask whether all of it counts.",
    ],
    kept: KEPT_LR_RATES.map(([name, percent]) => ({
      name,
      percent,
      authority: LRA,
      source: KEPT_LR,
    })),
    keptWatch: [
      "We found no exact day by which this tax is handed over. Ask the tax office and enter the day.",
      "We did not find whether it is counted with or without sales tax. It starts without it.",
      "We found no smallest amount and no exceptions for small suppliers. Ask the tax office.",
    ],
    answers: {
      offline: {
        answer:
          "We found no rule against it. A business that got a device for its invoices from the tax office has to use that device.",
        source: LRA_DEVICES,
      },
      number: {
        answer: "We found no such rule. The business gives its invoices their numbers.",
        source: LRA_DEVICES,
      },
      software: {
        answer: "We found no such rule. The business hands its return in itself.",
        source: NEWSPAPER,
      },
    },
    watch: [
      "The tax office gives out devices for invoices. If your business has to use one, use it: Corex is not connected to it.",
      "VAT is said to begin on 1 January 2027. One newer source names 1 July 2027. Ask the tax office before you save it.",
      "VAT is said to be only for businesses that sell for 20,000 US dollars a year or more. Ask the tax office about yours.",
    ],
  },
};
