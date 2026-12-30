/** Invoices and bills that come back by themselves. */
export const repeating = {
  title: { invoice: "Repeating invoices", bill: "Repeating bills" },
  about: {
    invoice: "For rent, school fees or a contract: the same invoice comes back by itself.",
    bill: "For your own rent, internet or insurance: the same bill comes back by itself.",
  },
  add: { invoice: "New repeating invoice", bill: "New repeating bill" },
  edit: { invoice: "Repeating invoice", bill: "Repeating bill" },
  repeat: "Repeat it",
  every: {
    week: (n: number) => (n === 1 ? "Every week" : `Every ${n} weeks`),
    month: (n: number) => (n === 1 ? "Every month" : `Every ${n} months`),
    year: (n: number) => (n === 1 ? "Every year" : `Every ${n} years`),
  },
  none: { invoice: "No repeating invoices yet", bill: "No repeating bills yet" },
  next: "Next one",
  nextOn: (day: string) => `Next on ${day}`,
  rhythm: "How often",
  amount: "Amount",
  state: { running: "Running", paused: "Paused", ended: "Ended", stuck: "Needs you" },
  filter: "Choose which to show",

  // The form
  schedule: "When",
  countLabel: "Every",
  unit: "Period",
  units: { week: "weeks", month: "months", year: "years" },
  start: "Day of the first one",
  startNext: "Day of the next one",
  ends: "Last day",
  endsHint: "Leave it empty and it goes on until you stop it.",
  payDays: "Days to pay",
  how: "What happens on that day",
  ways: {
    invoice: {
      draft: "It waits as a draft, and I finish it",
      finish: "It is finished, and I send it",
      email: "It is finished and goes out by email",
    },
    bill: { draft: "It waits as a draft, and I check it", finish: "It is saved in the books" },
  },
  noEmail: "This customer has no email address. Add it, or the invoice waits for you.",
  emailOff: "Emails do not work here yet, so the invoice waits for you.",
  save: "Save",
  saved: "Saved.",

  // One of them
  made: "What it made",
  madeNone: "Nothing yet.",
  draft: "Draft",
  pause: "Pause",
  goOn: "Go on",
  end: "End it",
  endAsk: "End it?",
  endAbout: "Nothing new is made any more. What was made stays.",
  goOnAbout: "What was missed while it was paused is not made.",
  problem: "The last one could not be made",
  again: "Try again",
  changed: { running: "It runs again.", paused: "It is paused.", ended: "It has ended." },
  tried: "It is tried again now.",

  errors: {
    count: "Enter a number between 1 and 12",
    ends: "This day is before the first one",
    payDays: "Enter between 0 and 365 days",
    changed: "Somebody else changed this in the meantime. Open it again.",
  },
};
