// Starting prices in US dollars (SPEC.md 6.1: from a config file). Values from the
// website mockup until BUSINESS.md confirms them (PROGRESS.md open question).

export type PriceRow = {
  id:
    "finance" | "school-highschool" | "clinic" | "school-college" | "loyalty" | "church" | "hotel";
  name: string;
  /** Short label on a product page's price table. */
  productLabel: string;
  managedFirstYear: number;
  managedRenewal: number;
  handover: number;
  /** Managed, paid by the month: the price a month, and the setup once. */
  monthly?: { price: number; setup: number };
  /** Corex looks after the system after a Handover, if the client wants it. */
  maintenance?: { year: number; month: number };
  /** Other ways to pay and extras, shown under the price table. */
  more?: { title: string; items: { name: string; price: string }[] };
};

export function formatUsd(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

const loyaltyMonthly = { price: 45, setup: 150 };
const loyaltyMaintenance = { year: 300, month: 30 };
const churchMonthly = { price: 70, setup: 200 };
const churchMaintenance = { year: 400, month: 40 };
const hotelMonthly = { price: 75, setup: 150 };
const hotelMaintenance = { year: 400, month: 40 };

/** The lines about paying by the month and maintenance, made from the numbers above. */
function monthlyLines(
  monthly: NonNullable<PriceRow["monthly"]>,
  maintenance: NonNullable<PriceRow["maintenance"]>,
) {
  return [
    {
      name: "Managed, paid by the month",
      price: `${formatUsd(monthly.price)} a month, plus ${formatUsd(monthly.setup)} setup`,
    },
    {
      name: "Maintenance after a Handover, if you want it",
      price: `${formatUsd(maintenance.year)} a year or ${formatUsd(maintenance.month)} a month`,
    },
  ];
}

export const prices: PriceRow[] = [
  {
    id: "finance",
    name: "Financial Management (SME)",
    productLabel: "Financial Management (SME)",
    managedFirstYear: 1200,
    managedRenewal: 300,
    handover: 1800,
  },
  {
    id: "school-highschool",
    name: "School Management: High School",
    productLabel: "High School",
    managedFirstYear: 1800,
    managedRenewal: 450,
    handover: 2500,
  },
  {
    id: "clinic",
    name: "Hospital & Clinic Management",
    productLabel: "Hospital & Clinic Management",
    managedFirstYear: 2500,
    managedRenewal: 600,
    handover: 3500,
    // The price above is for what is always included; the owner has not set the features' prices.
    more: {
      title: "Hospital & Clinic Management: features you choose",
      items: [
        {
          name: "Lab, wards, pharmacy, online booking and the other features you want",
          price: "In your quote",
        },
      ],
    },
  },
  {
    id: "school-college",
    name: "School Management: College / University",
    productLabel: "College / University",
    managedFirstYear: 3000,
    managedRenewal: 750,
    handover: 4000,
  },
  // Approved by the owner on 2026-12-23 (docs/loyalty.md).
  {
    id: "loyalty",
    name: "Customer Loyalty",
    productLabel: "Customer Loyalty",
    managedFirstYear: 600,
    managedRenewal: 450,
    handover: 1500,
    monthly: loyaltyMonthly,
    maintenance: loyaltyMaintenance,
    more: {
      title: "Customer Loyalty: pay by the month, and extras",
      items: [
        ...monthlyLines(loyaltyMonthly, loyaltyMaintenance),
        { name: "Each extra branch", price: "$20 a month" },
        { name: "Connecting your SMS provider", price: "$100 once" },
      ],
    },
  },
  // Approved by the owner on 2026-12-23 (docs/church.md).
  {
    id: "church",
    name: "Church Management",
    productLabel: "Church Management",
    managedFirstYear: 950,
    managedRenewal: 450,
    handover: 2200,
    monthly: churchMonthly,
    maintenance: churchMaintenance,
    more: {
      title: "Church Management: pay by the month, and extras",
      items: [
        ...monthlyLines(churchMonthly, churchMaintenance),
        { name: "Each extra branch", price: "$200 a year or $20 a month" },
        { name: "Connecting your SMS provider", price: "$100 once" },
      ],
    },
  },
  // Approved by the owner on 2026-12-25 (docs/decisions.md, HOTEL-87).
  {
    id: "hotel",
    name: "Hotel & Guesthouse Management",
    productLabel: "Hotel & Guesthouse Management",
    managedFirstYear: 1100,
    managedRenewal: 350,
    handover: 2500,
    monthly: hotelMonthly,
    maintenance: hotelMaintenance,
    // As with the hospital: the prices are for what is always included.
    more: {
      title: "Hotel & Guesthouse Management: pay by the month, and features you choose",
      items: [
        ...monthlyLines(hotelMonthly, hotelMaintenance),
        {
          name: "Restaurant, halls, booking page, messages and the other features you want",
          price: "In your quote",
        },
      ],
    },
  },
];

export const plans = {
  managed: {
    key: "managed",
    label: "Plan A",
    tag: "We host it",
    name: "Managed",
    homeSummary:
      "We build, host and look after it. You pay a first-year fee, then a yearly renewal.",
    homePoints: [
      "Hosting, database and daily backups included",
      "Updates, security patches and support",
      "Your data can be exported any time",
    ],
    bestFor: "Best if you have no IT staff and want someone responsible for keeping it running.",
    youPay:
      "A first-year fee that covers building, setup, hosting and training, then a yearly renewal.",
    points: [
      "Hosting and your own database",
      "Daily backups kept for 30 days",
      "Updates and security patches",
      "Support while your plan is active",
      "Export your data whenever you want",
    ],
  },
  handover: {
    key: "handover",
    label: "Plan B",
    tag: "You host it",
    name: "Handover",
    homeSummary: "We build it and hand it over. You pay once and run it on your own server.",
    homePoints: [
      "One-time fee, no yearly renewal",
      "Source code under a license for your organization",
      "60-day bug-fix warranty, then paid support",
    ],
    bestFor: "Best if you have your own IT team and server, and want to run it yourselves.",
    youPay: "A one-time fee. No yearly renewal.",
    points: [
      "Source code under a license for your organization",
      "Setup guide and handover documents",
      "60-day bug-fix warranty",
      "Paid support and updates after the warranty",
      "Full control of your server and data",
    ],
  },
} as const;

export const comparison: { feature: string; managed: string; handover: string }[] = [
  { feature: "Who hosts it", managed: "Corex", handover: "You" },
  {
    feature: "How you pay",
    managed: "First-year fee, then yearly renewal",
    handover: "One-time fee",
  },
  { feature: "Backups", managed: "Daily, kept 30 days", handover: "Your responsibility" },
  {
    feature: "Updates and new features",
    managed: "Included in renewal",
    handover: "Paid per request",
  },
  { feature: "Support", managed: "Included while active", handover: "60-day warranty, then paid" },
  {
    feature: "Source code",
    managed: "Stays with Corex",
    handover: "Licensed to your organization",
  },
  {
    feature: "Your data",
    managed: "Yours, exportable any time",
    handover: "Yours, on your server",
  },
];

export const addOns: { name: string; price: string }[] = [
  { name: "Data migration from Excel or an old system", price: "$200 to $500" },
  { name: "On-site training in Monrovia", price: "$100 per day" },
  { name: "Custom work outside the agreed scope", price: "$25 to $40 per hour" },
  { name: "Extra branches or many more users", price: "Quoted" },
];

/** How clients pay (owner, 2026-11-14 and 2026-12-23): the pricing page and the Terms both use this. */
export const paymentSchedule = [
  { percent: 70, when: "when you approve the mock-up and design, before we build the system" },
  { percent: 30, when: "when we deliver the finished system and you approve it" },
] as const;

/** How clients pay. Pricing, the Terms and the Business Hub all read this list. */
export const waysToPay = {
  liberia: ["Orange Money", "MTN Mobile Money", "USD bank transfer", "cash"],
  abroad: ["bank wire", "USDT"],
} as const;

/** "Orange Money, MTN Mobile Money or cash" */
export function orList(items: readonly string[]): string {
  return items.length < 2
    ? items.join("")
    : `${items.slice(0, -1).join(", ")} or ${items.at(-1) ?? ""}`;
}

export const paymentMethods = [
  `In Liberia: ${orList(waysToPay.liberia)}`,
  `From abroad: ${orList(waysToPay.abroad)}`,
  "Every payment gets an invoice and a receipt",
];

/** Links to the Business Hub's calculator, under the starting prices. */
export const compareCost = {
  title: "Not sure which plan costs less?",
  text: "Add your own hosting and support costs and compare both plans over several years.",
  button: "Compare the plans",
  href: "/hub/plan-cost",
} as const;

export const pricingFaqs = [
  {
    q: "What happens if we do not renew the managed plan?",
    a: "We send the invoice 30 days before the end and remind you 7 days and 1 day before. If it is not paid by the last day, you can still open, print and export your records for 30 days, but nothing new can be added. After that the system is closed until payment. Nothing is deleted without warning.",
  },
  {
    q: "Can we switch from Managed to Handover later?",
    a: "Yes. We quote the difference and hand over the code and your data.",
  },
  {
    q: "Can we resell the software after a Handover?",
    a: "No. The license covers use and changes within your own organization only.",
  },
];
