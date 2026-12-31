export const home = {
  morning: (name: string) => `Good morning, ${name}`,
  afternoon: (name: string) => `Good afternoon, ${name}`,
  evening: (name: string) => `Good evening, ${name}`,

  // The three sheets
  have: "Money you have now",
  haveTrend: (from: string, first: string, last: string) =>
    `Money you had at the end of each month since ${from}: from ${first} to ${last} now`,
  now: "Now",
  inMain: (amount: string) => `${amount} in the books`,
  noAccounts: "Add a cash box or a bank account to see your money here.",
  addAccount: "Add an account",
  stillToCome: "Customers still owe you",
  notLate: "Nothing is late.",
  late: (amount: string) => `${amount} of it is late.`,

  quick: "What do you want to do?",
  newInvoice: "New invoice",
  moneyIn: "Money in",
  moneyOut: "Money out",
  payment: "Payment received",

  // Money in and money out
  inOut: "Money in and money out",
  in: "Money in",
  out: "Money out",
  soFar: "so far",
  bar: (amountIn: string, amountOut: string) => `: money in ${amountIn}, money out ${amountOut}`,
  hint: "Choose a month to see its figures.",
  inOutNone: "Your first months will show here.",
  asTable: "Show the figures",
  month: "Month",
  /** "Profit in November" */
  resultIn: (result: string, month: string) => `${result} in ${month}`,
  more: (amount: string, month: string) => `${amount} more than in ${month}.`,
  less: (amount: string, month: string) => `${amount} less than in ${month}.`,
  same: (month: string) => `The same as in ${month}.`,
  seeWhy: "See why",

  // Who owes you
  owes: "Who owes you",
  owesNobody: "Nobody owes you money.",
  allInvoices: "All invoices",
  buckets: ["Not due yet", "1 to 30 days late", "31 to 60 days late", "More than 60 days late"],
  daysLate: (n: number) => (n === 1 ? "1 day late" : `${n} days late`),
  open: "Open",
  openInvoice: (name: string) => `Open the oldest invoice of ${name}`,

  // Whom you owe
  youOwe: "What you owe",
  youOweNobody: "You have no open bills.",
  allBills: "All bills",
  billDue: (day: string) => `To be paid by ${day}`,
  billLate: (day: string) => `Late since ${day}`,
  openBill: (name: string) => `Open the bill of ${name}`,

  // What waits for this person
  todo: "For you to do",
  taxFile: (period: string) => `Hand in the tax return of ${period}`,
  taxFileBy: (day: string) => `It has to be there by ${day}.`,
  taxFileAbout: "The figures are ready to look at.",
  taxPay: (period: string) => `Pay the tax of ${period}`,
  taxPayAbout: (amount: string, day: string | null) =>
    day ? `${amount}, by ${day}.` : `${amount} is open.`,
  taxChanged: (n: number) => (n === 1 ? "A tax return changed" : `${n} tax returns changed`),
  taxChangedAbout: "Something was booked after they were handed in.",
  todoNone: "Nothing waits for you.",
  look: "Look",
  attention: (n: number) => (n === 1 ? "1 thing needs attention" : `${n} things need attention`),
  attentionAbout: "From devices without internet, or changed by two people.",
  deviceAsks: (who: string, device: string) => `${who} asks to use ${device} without internet`,
  deviceAsksAbout: "Allow it only for a phone or computer of the business.",
  approvePayroll: (month: string) => `Payroll of ${month} waits for your approval`,
  payPayroll: (month: string) => `Payroll of ${month} is approved`,
  payPayrollAbout: "Pay it and write down from which account.",
  lateInvoices: (n: number) => (n === 1 ? "1 invoice is late" : `${n} invoices are late`),
  lateAbout: (amount: string) => `${amount} should have been paid`,
  saidPaid: (n: number) => (n === 1 ? "1 customer says they paid" : `${n} customers say they paid`),
  saidPaidAbout: "Look in your account, then write the payment down.",
  payDetails: (n: number) =>
    n === 1 ? "New payment details to confirm" : `${n} new payment details to confirm`,
  payDetailsAbout: "Compare them before they stand on your invoices.",
  drafts: (n: number) => (n === 1 ? "1 invoice is not finished" : `${n} invoices are not finished`),
  draftsAbout: "Customers have not received them yet.",
  lateBills: (n: number) => (n === 1 ? "1 bill is late" : `${n} bills are late`),
  lateBillsAbout: (amount: string) => `${amount} should be paid already.`,
  lateDues: "Tax and social security of salaries is late",
  soonDues: "Tax and social security of salaries is due within 7 days",
  duesAbout: (amount: string) => `${amount} to pay.`,
  lateKept: "Tax kept back from suppliers is late",
  soonKept: "Tax kept back from suppliers is due within 7 days",
  keptAbout: (amount: string) => `${amount} for the tax office.`,
  expensesAbout: "Nothing is booked before you agree.",
  hours: (n: number) =>
    n === 1 ? "1 entry of hours waits for you" : `${n} entries of hours wait for you`,
  hoursAbout: "Only approved hours are paid or billed.",
  soonBills: (n: number) =>
    n === 1 ? "1 bill to pay in the next 7 days" : `${n} bills to pay in the next 7 days`,
  soonBillsAbout: (amount: string) => `${amount} together.`,
  billDrafts: (n: number) => (n === 1 ? "1 bill is not finished" : `${n} bills are not finished`),
  billDraftsAbout: "They are not in the books yet.",
  goodsLow: (n: number) => (n === 1 ? "1 item is running low" : `${n} items are running low`),
  goodsLowAbout: "Order them in one step.",
  goodsBelow: (n: number) =>
    n === 1 ? "1 item was sold before it came" : `${n} items were sold before they came`,
  goodsBelowAbout: "Write down the delivery or the bill, or count what is there.",
  ordersLate: (n: number) => (n === 1 ? "1 order is late" : `${n} orders are late`),
  ordersLateAbout: "Ask the supplier when the goods come.",
  goodsUnbilled: (n: number) =>
    n === 1 ? "1 delivery waits for its bill" : `${n} deliveries wait for their bill`,
  goodsUnbilledAbout: "The goods are in stock already.",
  lateLoans: (n: number) => (n === 1 ? "1 loan payment is late" : `${n} loan payments are late`),
  soonLoans: (n: number) =>
    n === 1 ? "1 loan payment in the next 7 days" : `${n} loan payments in the next 7 days`,
  loansAbout: (amount: string) => `${amount} together.`,
  grantsShort: (amount: string) => `${amount} of the money of grants is missing`,
  grantsShortAbout: "It was used for something else, and nobody allowed it.",
  grantReports: (n: number) =>
    n === 1 ? "1 report for a donor is due" : `${n} reports for donors are due`,
  grantReportsAbout: "The figures are ready. Look at them, and send them to the donor.",
  grantsEnding: (n: number) =>
    n === 1 ? "1 grant ends in the next 30 days" : `${n} grants end in the next 30 days`,
  grantsEndingAbout: "See what is still left to spend.",
  remind: (n: number) => (n === 1 ? "1 customer to remind" : `${n} customers to remind`),
  remindAbout: "The reminder is written already. You only send it.",
  failed: (n: number) => (n === 1 ? "1 email did not go out" : `${n} emails did not go out`),
  failedAbout: "See why, and send it again.",
  stuck: (n: number) =>
    n === 1
      ? "1 repeating document could not be made"
      : `${n} repeating documents could not be made`,
  stuckAbout: "See what is missing.",
  days: (n: number) =>
    n === 1 ? "1 day of another system waits" : `${n} days of other systems wait`,
  daysAbout: "It is not in the books yet.",
  bankLines: (n: number, account: string) =>
    n === 1 ? `1 line of ${account} to match` : `${n} lines of ${account} to match`,
  bankLinesAbout: "Say what each line of the bank is in your books.",
  countCash: (account: string) => `Count the cash: ${account}`,
  countCashAbout: (day: string) => `It was counted last on ${day}.`,
  rateOf: (month: string) => `Exchange rate at the end of ${month}`,
  rateAbout: "Your foreign money needs it.",
  staffHold: (n: number) =>
    n === 1 ? "1 person still holds money" : `${n} people still hold money`,
  staffHoldAbout: (amount: string, day: string) =>
    `${amount} together, and nothing came back since ${day}.`,
  people: (n: number) => (n === 1 ? "1 person" : `${n} people`),

  closeMonth: (month: string) => `Close ${month}`,
  closeMonthAbout: "The month is over. See what is still open.",
  monthOpened: (month: string) => `${month} is open again`,
  monthOpenedAbout: (moment: string) => `Until ${moment}, then it closes by itself.`,
  askedToOpen: (who: string, month: string) => `${who} asks to open ${month} again`,
  yearEntries: (n: number) =>
    n === 1 ? "1 year-end entry to approve" : `${n} year-end entries to approve`,
  yearEntriesAbout: "It is not in the books before you approve it.",
  monthChanged: (months: string) => `Closed figures changed: ${months}`,
  monthChangedAbout: "This cannot be done in the app. Call Corex.",

  // Staff
  holding: "Money you hold",
  holdingAbout: "Add a receipt for everything you buy with it.",
  yours: "What you wrote down",
  yoursAll: "All your entries",
  yoursNone: "Nothing yet. Start with money in or money out.",
  date: "Date",
  what: "What",
  amount: "Amount",

  // For an outside accountant
  reader: {
    title: "Where to look",
    until: (day: string) => `You can read these books until ${day}.`,
    pages: {
      trial: ["Trial balance", "Every account on one day. Each figure opens its entries"],
      journal: ["Journal", "Every entry, also as an Excel file"],
      closing: ["Month end", "Closed months, the reports kept with them, and what changed later"],
      history: ["Who did what", "Every step with its person and time"],
    },
  },
};
