/** The books on a device that works without internet. */
export const device = {
  title: "This device",
  about: "Go on working without internet. What you write is sent when the internet is back.",
  menu: "This device",

  start: {
    title: "Work without internet",
    points: [
      "Write down money, invoices, payments, bills and cash counts.",
      "Every device has its own invoice numbers, so no number is used twice.",
      "What is kept here is locked. Only you can open it.",
    ],
    own: "Use this only on a phone or computer of the business.",
    name: "Name of this device",
    nameHint: "For example Shop phone",
    allow: "Use this device without internet",
    ask: "Ask the owner",
    asking: "Asking",
    allowing: "Getting ready",
    asked: "The owner has to agree first",
    askedAbout: (name: string) =>
      `The owner sees "${name}" under Settings, Devices. This page changes when the answer is there.`,
    nameError: "Enter a name for this device",
  },

  opening: {
    title: "How it opens without internet",
    why: "Your books are locked on this device. Choose how you open them.",
    now: {
      finger: "Opens with your finger or face",
      password: "Opens with your password for this device",
      pin: "Opens with your PIN for this device",
    },
    none: "Choose this first. Without it nothing here opens when the internet is gone.",
    change: "Change",
    finger: "Use finger or face",
    fingerNot: "This device gives no key for it. Choose a password below.",
    fingerNotPin: "This device gives no key for it. Choose a PIN below.",
    or: "Or",
    password: "Password for this device",
    passwordHint: "At least 12 characters. Take another one than for signing in.",
    pin: "PIN for this device",
    pinHint: "6 digits. Not 123456 and not the same digit six times.",
    passwordShort: "This is too short",
    pinWeak: "Choose other digits",
    again: "Once more",
    save: "Save",
    saved: "Saved. This is how your books open here without internet.",
    notSame: "The two are not the same",
    notNow: "This needs the internet once. Please try again.",
  },

  unlock: {
    title: "Open your books",
    about: (name: string) => `${name}, there is no internet. You can go on on this device.`,
    finger: "Open with finger or face",
    open: "Open",
    opening: "Opening",
    left: (n: number) =>
      n === 1
        ? "This is not right. One more try, then the copy on this device is removed."
        : `This is not right. ${n} tries are left.`,
    notNow: "This did not work. Please try again.",
    gone: "The copy on this device was removed",
    goneAbout:
      "Sign in with internet to go on. What was not sent is still here, and only you can open it.",
    old: (days: number) =>
      days === 1
        ? "This device was not online for more than a day, so its copy was removed."
        : `This device was not online for more than ${days} days, so its copy was removed.`,
    waiting: (n: number) =>
      n === 1 ? "1 entry is still here and not sent." : `${n} entries are still here and not sent.`,
    noWay: "You have not chosen yet how your books open without internet. Sign in with internet.",
    other: "Somebody else",
  },

  state: {
    fine: "Works without internet",
    heard: (when: string) => `Last online ${when}`,
    filling: (percent: number) => `The books are coming: ${percent}% is here. Keep the app open.`,
    filled: "All the books are here.",
    lasting: "The browser keeps the data on this device.",
    notLasting:
      "The browser may remove the data when the device is full. Put this app on the home screen, and it stays.",
    home: "On an iPhone: open it in Safari, tap Share, then Add to Home Screen. On Android: open the menu of the browser, then Add to Home screen.",
    numbersOwn: (example: string) => `Invoices from here are numbered like ${example}.`,
    numbersOne: "This device gives the invoice numbers for the whole business.",
    numbersOther:
      "Another device gives the invoice numbers. An invoice from here gets its number when it is sent.",
    keep: (days: number) =>
      days === 1
        ? "After a day without internet the copy is removed. What was not sent stays."
        : `After ${days} days without internet the copy is removed. What was not sent stays.`,
  },

  closed: {
    title: "This device may not work without internet any more",
    about:
      "The owner closed it, or it was set up again. Its copy was removed. You can go on with internet as before.",
    waiting: (n: number) =>
      n === 1
        ? "1 entry was not sent. Save it in a file and give it to the owner."
        : `${n} entries were not sent. Save them in a file and give it to the owner.`,
    fine: "Everything was sent.",
    forget: "OK",
    forgetAsk: "Remove what was not sent?",
    forgetAbout: "Do this only when the owner has the file. Afterwards nobody can get it back.",
    forgetYes: "Remove it",
  },

  waiting: {
    title: "Waiting to be sent",
    none: "Everything is sent.",
    locked: (n: number) =>
      n === 1 ? "1 entry of somebody else waits here." : `${n} entries of somebody else wait here.`,
    photos: (n: number) => (n === 1 ? "1 photo is on its way." : `${n} photos are on their way.`),
    send: "Send now",
    sending: "Sending",
    look: "Look at it",
    kinds: {
      in: "Money in",
      out: "Money out",
      count: "Cash count",
      contact: "New contact",
      quote: "Quote",
      invoice: "Invoice",
      payment: "Payment from a customer",
      bill: "Bill",
      hours: "Hours",
      stock_count: "Stock count",
    },
    draft: "Draft",
    numberLater: "The number comes when it is sent",
    file: "Save a backup file",
    fileAbout:
      "The file holds what was not sent. Only your business can open it. The owner puts it in under Settings, Devices.",
    fileNow:
      "This device was not online for a week. Save a backup file, so that nothing is lost with the device.",
    fileName: (name: string, day: string) => `Not sent, ${name}, ${day}.json`,
    attention: (n: number) =>
      n === 1
        ? "1 entry arrived, but it could not be booked. The office looks at it."
        : `${n} entries arrived, but they could not be booked. The office looks at them.`,
  },

  links: {
    signedOut: "The internet is back. Sign in again to send your work.",
    signIn: "Sign in",
    back: "The internet is back.",
    goOn: "Go on with internet",
    ended: "The subscription has ended, so nothing new can be sent. It stays here.",
    refused: "You may not work in these books any more. What you wrote was given to the owner.",
    busy: "Too much at once. It goes on in a minute.",
  },

  desk: {
    title: "No internet",
    about: "Go on working. Everything is sent when the internet is back.",
    copied: (when: string) => `Lists as of ${when}`,
    write: "Write down",
    saved: "Saved on this device.",
    savedInvoice: (number: string) => `Invoice ${number} is ready.`,
    next: "Write down another one",
    needs: "This page needs the internet",
    needsAbout: {
      usual: "It opens again when the internet is back.",
      approve: "So that nothing is paid or approved twice.",
      closing: "So that every device has sent its work first.",
      bank: "The lines of your bank are not kept on devices.",
      cancel: "So that nobody takes something back while nobody can see it.",
      settings: "So that everybody works with the same settings.",
      payroll: "What each person earns is not kept on devices.",
      stock: "Goods are kept in one list for everybody. Stock counts work without internet.",
      projects: "Income and costs of each project and branch are added up there.",
      kept: "What you own and what you borrowed are counted in one place for everybody.",
    },
    home: "To the start page",
    countWhich: "Which cash box?",
    booksCopied: (when: string) => `The books as of ${when}`,
    preparing: "Adding it up",
    noBooks:
      "The books are not on this device yet. Open the app with internet for a few minutes, then they are.",
    filling: (percent: number) =>
      `Only ${percent}% of the books is on this device, so nothing is added up yet. Open the app with internet, and the rest comes.`,
    failed: "This could not be read. Please open the page again.",
    counted: (n: number) =>
      n === 1
        ? "1 entry that waits on this device is counted too."
        : `${n} entries that wait on this device are counted too.`,
    countedLater: (n: number) =>
      n === 1
        ? "1 entry waits on this device. It counts here when it is sent."
        : `${n} entries wait on this device. They count here when they are sent.`,
    countedPaid: "Payments for invoices count here when they are sent.",
    accounts: "Your accounts",
    history: "What happened",
    unknownInvoice: "This invoice is not on this device. It opens again with internet.",
    unknownBill: "This bill is not on this device. It opens again with internet.",
    unknownContact: "This name is not on this device. It opens again with internet.",
    unknownEntry: "This entry is not on this device. It opens again with internet.",
    openInvoices: "Invoices that are not paid yet, and what was made on this device.",
    nothing: "Nothing was made here since the internet is gone.",
    money: "Money written down on this device, until it is sent.",
    bills: "Bills written down on this device, until they are sent.",
    hours: "Hours written down on this device, until they are sent.",
    goods: "Stock counts written down on this device, until they are sent.",
  },

  paper: {
    pdf: "Save as PDF",
    share: "Share",
    working: "Making the PDF",
    cannot: "The PDF could not be made. Please try again.",
  },

  errors: {
    check: "Please look at the marked fields.",
    future: "This day has not come yet",
    reason: "Write down why there is a difference",
    notHere: "This is not on this device. Please do it with internet.",
    old: "This was changed with internet before. Please do it with internet.",
    storage: "This could not be saved on the device. Is it full? What you wrote is still here.",
    locked: "Your books are locked. Open them on the start page first.",
    photo: (mb: number) => `Take a photo or a PDF of up to ${mb} MB`,
  },

  number: {
    waits:
      "This invoice waits for its number. One device gives the numbers, and it does so as soon as it is online.",
    here: "This device gives the number now.",
  },

  sign: {
    warn: (days: number) => `Not online for ${days} days`,
    waiting: (n: number) => (n === 1 ? "1 entry waits" : `${n} entries wait`),
    leave: (n: number) =>
      n === 1
        ? "1 entry was not sent yet. It stays locked on this device until you sign in here again. Sign out anyway?"
        : `${n} entries were not sent yet. They stay locked on this device until you sign in here again. Sign out anyway?`,
  },

  settings: {
    title: "Devices",
    about: "Phones and computers that work without internet.",
    used: (n: number, most: number) => `${n} of ${most} devices in use`,
    device: "Device",
    numbers: "Last invoice",
    last: "Last online",
    waits: "Not sent",
    state: "State",
    states: { asked: "Asks", allowed: "In use", refused: "Refused", closed: "Closed" },
    never: "Never",
    none: "No device works without internet yet. Open this app on the phone or computer, then choose This device.",
    askedBy: (name: string, day: string) => `${name} asked on ${day}`,
    yes: "Allow",
    yesAsk: (name: string) => `Allow ${name}?`,
    yesAbout:
      "It then keeps a locked copy of what this person may see. Allow only a phone or computer of the business.",
    yesDone: "This device may work without internet now.",
    no: "Refuse",
    noAsk: (name: string) => `Refuse ${name}?`,
    noAbout: "It goes on working with internet.",
    rename: "Rename",
    renamed: "Saved.",
    close: "Close",
    closeTitle: (name: string) => `Close ${name}`,
    closeAbout:
      "Do this when the device is lost, sold or broken. It removes its copy as soon as it is online. If somebody has it and it never goes online, the lock and the days below protect the copy.",
    closeWhy: "Why, for example lost in a taxi on Friday",
    whyError: "Write down why",
    closed: "The device is closed.",
    missing: (list: string) => `Not arrived: ${list}`,
    missingMore: (list: string, n: number) => `Not arrived: ${list} and ${n} more`,
    holds: "Gives all invoice numbers",
    unsent: (n: number, day: string) => `${n} since ${day}`,
    silent: "Silent for more than 2 days",
    opens: { finger: "Finger or face", password: "Password", pin: "PIN" },
    noLock: "Not chosen yet",
    waitingHere: (n: number) =>
      n === 1 ? "1 entry could not be booked" : `${n} entries could not be booked`,
    rules: "Rules",
    keep: "Remove the copy after",
    keepDays: (n: number) => (n === 1 ? "1 day without internet" : `${n} days without internet`),
    way: "Invoice numbers",
    wayDevice: "Every device has its own series",
    wayOne: "One series for everybody",
    wayHint:
      "With one series, only one device can finish invoices without internet. Invoices from the others get their number when they are sent.",
    holder: "This device gives the numbers",
    holderNone: "None. Numbers only with internet",
    rulesSaved: "Saved.",
    rulesLater: (name: string) =>
      `Saved. It counts as soon as ${name} was online and has sent everything.`,
    file: "Backup file",
    fileAbout:
      "Did a device break or get lost, and is there a backup file? Choose it here. What arrived already is not booked twice.",
    fileField: "Choose the file",
    filePut: "Put it in",
    fileWorking: (n: number, of: number) => `${n} of ${of}`,
    fileDone: (n: number) => (n === 1 ? "1 entry is here now." : `${n} entries are here now.`),
    fileAttention: (n: number) =>
      n === 1 ? "1 of them could not be booked." : `${n} of them could not be booked.`,
    fileWrong: "This is not a backup file of this business.",
    fileCut: "The internet was cut. Choose the same file again, and it goes on.",
    ownerOnly: "Only the owner can change this.",
  },
};
