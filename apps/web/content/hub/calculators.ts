// Text of the hub's two calculators.

export const loanCopy = {
  heading: "Know what a loan costs before you sign",
  description:
    "See every payment of a loan in USD or LRD, with flat interest and interest on the reducing balance side by side. Free, no account needed.",
  currency: "Currency",
  amount: "Loan amount",
  rate: "Interest a month (%)",
  months: "Months",
  kind: "How interest is charged",
  kinds: {
    reducing: {
      name: "Reducing balance",
      text: "You pay interest only on what you still owe.",
    },
    flat: {
      name: "Flat",
      text: "You pay interest on the full loan every month, even after you have paid part of it back.",
    },
  },
  payLabel: "You pay each month",
  interest: "interest",
  total: "to repay in total",
  lastPayment: (amount: string) => `The last payment is ${amount}, because of rounding.`,
  chartLabel: "Each monthly payment, split into loan and interest",
  keyLoan: "Paid off the loan",
  keyInterest: "Interest",
  month: (month: number, loan: string, interest: string) =>
    `Month ${month}: ${loan} off the loan, ${interest} interest`,
  same: "Both ways cost the same for this loan.",
  flatCosts: (amount: string) => `Flat interest at the same rate costs ${amount} more.`,
  reducingSaves: (amount: string) => `Reducing balance at the same rate costs ${amount} less.`,
  errors: {
    amount: "Type an amount from 1 to 100,000,000.",
    rate: "Type a percentage from 0 to 100.",
    months: "Type a whole number from 1 to 60.",
  },
  waiting: "Fill in the three numbers to see your payments.",
  tableTitle: "Every payment",
  print: "Print this plan",
  columns: ["Month", "Payment", "Interest", "Off the loan", "Still owed"],
  note: "This is an estimate. It leaves out fees, late charges and insurance. Check the figures in the loan agreement. Corex does not lend money.",
  lender: {
    text: "Do you want to lend money to others? Ask the Central Bank of Liberia first whether its rules for lenders apply to you.",
    link: "Read the Central Bank's regulations",
    href: "https://www.cbl.org.lr/publications/document-type/regulations",
  },
  sentence: {
    title: "Loan calculator",
    borrow: "Borrow $",
    at: "at",
    percent: "% a month, and pay it back over",
    months: "months.",
    amountLabel: "Loan amount in US dollars",
    rateLabel: "Interest a month, in percent",
    monthsLabel: "Months to repay",
    hint: "Change any number. Interest is charged on what you still owe.",
    eachMonth: "each month.",
    ofInterest: (amount: string) => `${amount} of the total is interest.`,
    link: "See every payment",
  },
  next: {
    title: "Lending to other people?",
    system: {
      type: "Software",
      title: "Loan and microfinance system, built on request",
      price: "Ask us",
      href: "/software/on-request",
    },
    slugs: ["start-a-susu-business"],
  },
} as const;

export const planCopy = {
  heading: "Managed or Handover: the full cost",
  description:
    "Compare what Corex software costs over 1 to 7 years: Managed (we host it) or Handover (you host it). Add your own hosting and support costs.",
  system: "System",
  years: (years: number) => `Years you will use it: ${years}`,
  billing: "How you pay for Managed",
  billingYear: "By the year",
  billingMonth: "By the month",
  ownCosts: "With Handover you also pay, each year",
  hosting: "Server, domain and backups (USD)",
  support: "Support and updates (USD)",
  ownNote: "Both amounts are examples, not Corex prices. Type in your own quotes.",
  maintenanceNote: (year: string) =>
    `Corex can look after this system after a Handover for ${year} a year, if you want it. The server amount is an example. Type in your own quote.`,
  error: "Type an amount from 0 to 1,000,000.",
  waiting: "Fill in both amounts to compare the plans.",
  verdict: {
    managed: (amount: string) => `Managed costs ${amount} less`,
    handover: (amount: string) => `Handover costs ${amount} less`,
    same: "Both plans cost the same",
  },
  over: (years: number) =>
    `Over ${years === 1 ? "1 year" : `${years} years`}, with the figures on this page.`,
  managed: "Managed",
  managedNote: "Hosting, daily backups, updates and support included.",
  handover: "Handover",
  handoverNote: (once: string, own: string) =>
    `${once} to Corex once (dark), and ${own} in your own costs (light).`,
  /** For the systems where a client chooses features. */
  quotedSeparately: {
    clinic:
      "This covers what every hospital or clinic gets. The features you choose, such as the lab, wards and pharmacy, are quoted separately.",
    hotel:
      "This covers what every hotel gets. The features you choose, such as the restaurant, halls and the booking page, are quoted separately.",
  },
  starting:
    "Worked out with our starting prices. Your quote depends on the changes you need, your branches and how much data we move in.",
  quote: "Get an exact quote",
  included: "What each plan includes",
  tableTitle: "Total paid, year by year",
  columns: ["After", "Managed", "Handover", "Difference"],
  year: (year: number) => `Year ${year}`,
  saves: {
    managed: (amount: string) => `Managed saves ${amount}`,
    handover: (amount: string) => `Handover saves ${amount}`,
    same: "The same",
  },
  choose: [
    {
      title: "Choose Managed if",
      text: "You have no IT staff, or you want one team responsible for keeping the system running.",
    },
    {
      title: "Choose Handover if",
      text: "You have your own IT team and server, and you want full control of both.",
    },
  ],
} as const;
