import type { ColumnRole } from "@/lib/bank/columns";

/** Statements of a bank or mobile money, matching them with the books, and counting cash. */
export const bank = {
  // The page of one account
  match: "Match with the bank",
  matchPhone: "Match",
  title: (account: string) => `${account} and the bank`,
  titleShort: "Match with the bank",
  about: "Each line of the statement belongs to an entry in your books.",
  upTo: (day: string) => `Matched up to ${day}`,
  neverMatched: "Not matched yet",
  toDo: (n: number) => (n === 1 ? "1 line to match" : `${n} lines to match`),
  countedOn: (day: string) => `Counted on ${day}`,
  neverCounted: "Not counted yet",
  state: "Checked",
  tabs: {
    open: "To match",
    books: "Only in the books",
    matched: "Matched",
    reports: "Finished",
    files: "Statements",
  },
  tabsLabel: "Parts of the matching",

  // Bringing a statement in
  upload: "Bring in a statement",
  uploadAbout:
    "The file your bank or mobile money gives you: Excel, CSV, OFX, CAMT or MT940. A line that is here already is not added twice.",
  uploadFirst: "Bring in the first statement of this account to start.",
  choose: "Choose the file",
  another: "Choose another file",
  reading: "Reading",
  looksGood: (n: number) => (n === 1 ? "1 line was found" : `${n} lines were found`),
  between: (from: string, to: string) => `From ${from} to ${to}`,
  sumIn: "Money in",
  sumOut: "Money out",
  before: "Balance before the first line",
  after: "Balance after the last line",
  beforeHint: "It stands at the top of the statement. A minus in front means you owed the bank.",
  leftOut: (n: number) => (n === 1 ? "1 row was left out:" : `${n} rows were left out:`),
  row: (line: number, why: string) => `Row ${line}: ${why}`,
  save: "Bring these lines in",
  columnsTitle: "What each column is",
  columnsAbout: "Corex remembers it for the next file of this account.",
  column: (n: number) => `Column ${n}`,
  example: (text: string) => `For example ${text}`,
  roles: {
    none: "Not needed",
    day: "Date",
    text: "What it was for",
    amount: "Amount, with a minus for money out",
    in: "Money in",
    out: "Money out",
    side: "In or out",
    fee: "Fee",
    balance: "Balance",
    reference: "Reference",
    number: "Number of the bank",
  } satisfies Record<ColumnRole, string>,
  order: "How the file writes a day",
  orders: { dmy: "Day first, 31/12/2026", mdy: "Month first, 12/31/2026" },
  again: "Read it again",
  allIn:
    "This file has no sign for money that went out, so every line counts as money in. If that is wrong, choose the column that says it.",
  feeOf: "Fee:",
  done: (fresh: number, known: number) =>
    [
      fresh === 0
        ? "Nothing new in this file."
        : fresh === 1
          ? "1 new line."
          : `${fresh} new lines.`,
      known === 0 ? "" : known === 1 ? "1 was here already." : `${known} were here already.`,
    ]
      .filter(Boolean)
      .join(" "),
  late: (n: number) =>
    n === 1
      ? "1 line was left out: its day belongs to a finished report."
      : `${n} lines were left out: their days belong to a finished report.`,
  gap: (amount: string) =>
    `Between this statement and the last one, ${amount} is missing. Bring in the statement between them as well.`,

  // The figures above the list
  atBank: "At the bank",
  inBooks: "In your books",
  onDay: (day: string) => `on ${day}`,
  difference: "Difference",
  equal: "The same",

  // The lines
  line: "Line of the bank",
  belongs: "Belongs to",
  date: "Date",
  what: "What",
  amount: "Amount",
  allMatched: "Every line of the statement is matched.",
  sure: (n: number) => (n === 1 ? "Match the sure one" : `Match all ${n} sure ones`),
  sureDone: (n: number) => (n === 1 ? "1 line is matched." : `${n} lines are matched.`),
  matching: "Matching",
  matchThis: "Match",
  enterThis: "Enter",
  lookAt: "Look",
  other: "Something else",
  otherFor: (what: string) => `Something else for ${what}`,
  forLine: (what: string) => ` ${what}`,
  suggestion: {
    entry: (day: string, what: string) => `${what}, ${day}`,
    unsure: "Probably this one",
    invoice: (number: string, name: string) => `Payment of invoice ${number} by ${name}`,
    bill: (number: string, name: string) => `Payment of bill ${number} to ${name}`,
    rule: (category: string) => `${category}, by your rule`,
    different: (amount: string, day: string) => `In the books it is ${amount}, on ${day}`,
    none: "Not found in the books",
  },
  matchedOne: "Matched.",
  enteredOne: "Entered and matched.",

  // One line
  lineTitle: "What is this line?",
  pick: "It is in the books",
  pickAbout: "Choose the entry, or several that make this amount together.",
  pickNone: "There is no open entry on this account.",
  chosen: (amount: string) => `Chosen: ${amount}`,
  fits: "That is the amount of the bank.",
  off: (amount: string, more: boolean) =>
    `That is ${amount} ${more ? "more" : "less"} than at the bank.`,
  bankSum: (amount: string) => `The lines of the bank: ${amount}`,
  others: "Other lines of the bank belong to it",
  othersAbout: "For example a transfer and its fee, or a mistake and its correction.",
  otherLines: "More lines of the bank",
  offIs: "What the difference is",
  matchChosen: "Match them",
  matchWithDifference: "Match, and enter the difference",
  enter: "It is not in the books yet",
  enterIn: "Money in",
  enterOut: "Money out",
  category: "Category",
  person: "Customer or supplier",
  nobody: "Nobody",
  note: "Note",
  enterButton: "Enter and match",
  rule: "Do the same for this text from now on",
  ruleHint: "The next lines with these words are suggested the same way.",
  ruleWords: "Words in the text of the bank",
  move: "Between your own accounts",
  moveIn: "From which account",
  moveOut: "To which account",
  moveAmount: (currency: string) => `Amount in ${currency}`,
  papers: { in: "An invoice was paid", out: "A bill was paid" },
  papersAbout: { in: "Invoices that are still open.", out: "Bills that are still open." },
  paper: { in: "Invoice", out: "Bill" },
  openAmount: (amount: string) => `${amount} open`,
  payButton: "Write down the payment",
  leaveOut: "It never comes into the books",
  leaveOutAbout:
    "For example a mistake the bank takes back later. The report lists it with your reason.",
  reason: "Why",
  leaveOutButton: "Leave it out",
  leftOutDone: "The line is left out.",
  takeIn: "Take it in again",
  takenIn: "The line is back in the list.",
  leftOutTitle: "Left out",

  // Only in the books
  booksAbout:
    "No line of the bank belongs to these yet. A cheque or a transfer can take days. Look twice at what is older.",
  booksNone: "Everything in the books is at the bank as well.",
  twice: "Perhaps entered twice",

  // Matched
  matchedNone: "Nothing is matched yet.",
  undo: "Undo",
  undoFor: (what: string) => `Undo ${what}`,
  undone: "The line is open again.",
  inReport: "In a report",
  withoutBooks: "Two lines of the bank that cancel each other",

  // Finishing
  finish: "Finish a month",
  finishAbout: "The report is kept as it is, for you and for the auditor.",
  finishDay: "Up to this day",
  finishBalance: "Balance of the bank on that day",
  finishButton: "Finish",
  finishing: "Finishing",
  finishOpen: (n: number) =>
    n === 1
      ? "1 line is still open above. Match it first."
      : `${n} lines are still open above. Match them first.`,
  startOff: (amount: string) =>
    `Before the first statement, the books and the bank were ${amount} apart. Write down why.`,
  finished: "The matching is finished.",
  reportsNone: "No month is finished yet.",
  by: "By",
  takeBack: "Take it back",
  takeBackAsk: (day: string) => `Take back the report of ${day}?`,
  takeBackAbout:
    "Its lines can be changed again. The old report stays in the list, marked as taken back.",
  takenBack: "Taken back",
  takenBackDone: "The report is taken back.",

  // Statements
  filesNone: "No statement was brought in yet.",
  file: "File",
  fromConnection: "From the bank itself",
  lines: "Lines",
  newLines: "New",
  removeFile: "Remove",
  removeFileFor: (name: string) => `Remove ${name}`,
  removeAsk: (name: string) => `Remove ${name}?`,
  removeAbout: "The lines only this file brought are removed as well.",
  removed: "The statement is removed.",

  // The report
  report: {
    title: (account: string) => `${account}: books and bank`,
    slug: "bank",
    on: (day: string) => `On ${day}`,
    bank: "Balance of the bank",
    notAtBank: "In the books, not at the bank yet",
    notInBooks: "At the bank, not in the books",
    leftOut: (text: string, reason: string) => `${text} (left out: ${reason})`,
    later: (text: string) => `${text} (in the books on a later day)`,
    start: "Difference from before the first statement",
    books: "Balance in the books",
    date: "Date",
    what: "What",
    amount: "Amount",
    finished: (name: string, when: string) => `Finished by ${name} on ${when}.`,
    takenBack: (name: string, when: string, why: string) =>
      `Taken back by ${name} on ${when}: ${why}`,
    lines: (n: number) =>
      n === 1 ? "1 line of the bank was matched." : `${n} lines of the bank were matched.`,
  },

  // Rules
  rules: "Rules",
  rulesAbout:
    "Lines with these words are suggested with this category. You still say yes to each one.",
  rulesNone: "There is no rule yet. Tick the box when you enter a line of the bank.",
  ruleSaved: "The rule is saved.",
  ruleRemoved: "The rule is removed.",
  removeRuleAsk: (text: string) => `Remove the rule for "${text}"?`,
  removeRuleAbout: "Nothing in the books changes.",
  directions: { in: "Money in", out: "Money out" },

  // Counting cash
  count: "Count the cash",
  countAbout: "Count what is in the box, then compare it with the books.",
  countDay: "Counted on the evening of",
  countPieces: "Notes and coins",
  countPiecesAbout: "Write how many there are of each.",
  piece: (value: string) => `How many of ${value}`,
  counted: "Counted",
  countTotal: "Counted in total",
  booksSay: "The books say",
  countEqual: "The box and the books are the same.",
  countLess: (amount: string) => `${amount} is missing.`,
  countMore: (amount: string) => `There is ${amount} too much.`,
  countReason: "Why is there a difference?",
  countReasonHint: "The difference is entered under cash differences.",
  countSave: "Save the count",
  countSaved: "The count is saved.",
  counts: "Counts",
  countsNone: "This box was not counted yet.",
  noDifference: "No difference",
  countReport: {
    title: (account: string) => `Cash count of ${account}`,
    slug: "cash count",
    pieces: "Notes and coins",
    of: (pieces: string, value: string) => `${pieces} of ${value}`,
    counted: "Counted",
    books: "In the books",
    difference: "Difference",
    reason: (text: string) => `Reason: ${text}`,
    by: (name: string, when: string) => `Counted by ${name}, saved on ${when}.`,
    later: (n: number, amount: string) =>
      n === 1
        ? `1 entry of ${amount} for this day was added after the count.`
        : `${n} entries of together ${amount} for this day were added after the count.`,
  },

  // A connected bank
  connect: "Connect the bank",
  connectAbout:
    "New lines then come by themselves every night. Corex can only read them, never pay.",
  company: "Company",
  key: "Access key",
  keyHint: "It is kept encrypted, and nobody can read it here again.",
  connectButton: "Connect",
  connected: "Connected",
  connectedDone: "The bank is connected.",
  fetch: "Get new lines",
  fetching: "Asking the bank",
  lastAsked: (when: string) => `Asked last on ${when}`,
  disconnect: "Disconnect",
  disconnectAsk: "Disconnect the bank?",
  disconnectAbout: "The access key is deleted. The lines that came stay.",
  disconnected: "The bank is disconnected.",

  errors: {
    file: "This is not a statement Corex can read. Ask your bank for Excel, CSV or OFX.",
    pdf: "A PDF cannot be read. Your bank can also give the statement as Excel, CSV or OFX.",
    oldExcel: "This is an old Excel file. Open it, save it as .xlsx and try again.",
    big: "This file is too big. Bring it in month by month.",
    tooMany: "This file has more than 5,000 lines. Bring it in month by month.",
    unreadable: "This file is damaged. Get it from the bank again.",
    noLines: "There is no payment in this file.",
    columns: "Choose which column is the date and which one is the amount.",
    noSign:
      "This file does not say what came in and what went out. Choose the column that says it.",
    currency: (found: string, own: string) =>
      `This statement is in ${found}, and the account in ${own}.`,
    twoAccounts: "This file has several accounts. Get one file for each account.",
    amount: "the amount cannot be read",
    day: "the date cannot be read",
    notDone: "the bank did not carry it out",
    before: "Enter the balance before the first line, like 1250.50",
    balance: "Enter the balance, like 1250.50",
    notThis: (amount: string) =>
      `The lines of the statement make ${amount} on that day. Look at the balance, or bring in the statement that is missing.`,
    dayField: "Choose the day",
    pick: "Choose what belongs together",
    category: "Choose a category",
    account: "Choose an account",
    paper: "Choose one",
    reason: "Write down why",
    words: "Enter at least two letters",
    count: "Enter what you counted",
    pieces: "Enter whole numbers",
    company: "Choose the company",
    key: "Enter the access key",
    connection: "The bank did not answer. Try again later.",
    refused: "The bank does not accept the access key.",
  },
};
