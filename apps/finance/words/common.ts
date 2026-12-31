export const app = {
  name: "Accounting & Finance Management",
  short: "Accounting",
  about: "Accounting & Finance Management by Corex Digital Solutions.",
};

export const buttons = {
  save: "Save",
  saving: "Saving",
  cancel: "Cancel",
  working: "Working",
  close: "Close",
};

/** The connection, in the top bar. */
/** Pages that cannot be shown. */
export const noPage = {
  wrong: "Something went wrong",
  wrongAbout:
    "This page could not be loaded. Check your internet and try again. If it keeps happening, tell your administrator.",
  again: "Try again",
  missing: "Page not found",
  missingAbout: "It does not exist, or your role may not see it.",
  wrongAddress: "The address may be typed wrong, or the page has moved.",
  home: "Go to the start page",
};

export const status = {
  online: "Online",
  allSent: "Online, all sent",
  sending: (n: number) => `Sending ${n}`,
  offline: "No internet",
  notSavedOffline:
    "There is no internet, so this is not saved yet. What you wrote is still here. Press the button again when you are online.",
  notSaved:
    "This could not be saved. What you wrote is still here. Please try again. If it fails again, tell your administrator.",
  waiting: (n: number) => `No internet, ${n} waiting`,
  waitingShort: (n: number) => `${n} waiting`,
  device: "This device",
};

/** Lists and their pages. */
export const lists = {
  pages: (list: string) => `Pages of ${list}`,
  shown: (from: string, to: string, total: string) => `${from} to ${to} of ${total}`,
  previous: "Previous",
  next: "Next",
  page: (n: number) => `Page ${n}`,
  pageOf: (page: number, pages: number) => `Page ${page} of ${pages}`,
};

/** Shown for a page that is not on the device, without internet. */
export const offlinePage = {
  title: "No internet",
  about:
    "This page was not opened before, so it is not on this device. Pages you opened lately still work. What you write down is kept here and sent when the internet is back.",
  again: "Try again",
};
