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
export type CountryStart = {
  /** The day everything here was looked up. */
  checked: string;
  tax: StartRate[];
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
