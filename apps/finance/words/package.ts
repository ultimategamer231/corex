/** What a business bought: the packages and their parts (Settings, "Your package"). */
export const packages = {
  title: "Your package",
  about: "What is in it. Records stay when you change to another package.",
  names: { basic: "Basic", business: "Business", ngo: "NGO" },
  has: "In your package",
  basic: {
    title: "In every package",
    parts: [
      "Money in and out, cash and bank accounts, any currency",
      "Customers, quotes, invoices, reminders and private links",
      "Suppliers and bills",
      "Sales tax and tax returns",
      "Bank statements, counting cash, money for staff",
      "All reports, closing months and years",
      "Working without internet",
    ],
  },
  devices: "Devices that work without internet",
  deviceCount: (used: number, most: number) => `${used} of ${most} in use`,
  deviceMost: (most: number) => `Up to ${most}`,
  more: "Parts",
  from: (name: string) => `From ${name}`,
  parts: {
    paying: {
      name: "Payment runs",
      about: "Paying many bills and salaries at once, approved by a second person",
    },
    payroll: { name: "Payroll", about: "Salaries, payslips, and approving before paying" },
    approvals: {
      name: "Large expenses",
      about: "Above an amount you set, a second person has to agree",
    },
    kept_tax: {
      name: "Tax kept back from suppliers",
      about: "Keeping back tax when you pay a supplier, and the list for the tax office",
    },
    budgets: { name: "Budgets", about: "A plan for each category and month, beside what happened" },
    forecast: { name: "Forecast", about: "Your money in the next 30, 60 and 90 days" },
    spreading: {
      name: "Costs over time",
      about: "Spreading a cost over months, and counting a cost before its bill comes",
    },
    projects: { name: "Projects", about: "Income, costs and hours of each job, and what is left" },
    branches: {
      name: "Branches and departments",
      about: "A profit and loss for each branch and department",
    },
    hours: {
      name: "Staff hours",
      about: "Hours of your staff, for their pay and for the invoice of a customer",
    },
    stock: {
      name: "Stock and purchase orders",
      about: "How many you have, what they cost on average, and what you ordered",
    },
    things: {
      name: "What you own",
      about: "Vehicles, machines and computers that lose value each month by themselves",
    },
    loans: {
      name: "Loans",
      about: "A plan for each loan, with every payment split into the loan and its interest",
    },
    grants: {
      name: "Grants and donors",
      about: "Money with a purpose kept apart, budgets of donors, and the report for each of them",
    },
  },
  on: "In use",
  hidden: "Hidden",
  notIn: "Not in your package",
  hide: "Hide",
  hideAsk: (part: string) => `Hide ${part}?`,
  hideAbout: "It leaves the menu for everybody. Its records stay and stand in the reports.",
  show: "Use again",
  showAsk: (part: string) => `Use ${part} again?`,
  showAbout: "It is in the menu again, with everything that was there.",
  wasHidden: (part: string) => `${part} is hidden.`,
  wasShown: (part: string) => `${part} is in use again.`,
  change: "To change your package or add devices, write to Corex.",
  readOnly: (part: string) =>
    `${part} is not in your package. You can read and export what is here, but not add to it.`,
  refused: "This part is not in your package, or it is switched off in Settings.",
  try: {
    title: "Try another package",
    about: "Only your own screen changes.",
    use: (name: string) => `Show ${name}`,
    now: (name: string) => `You see the package ${name}.`,
  },
};
