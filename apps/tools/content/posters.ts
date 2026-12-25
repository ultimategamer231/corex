import type { QrKind } from "./qr";

/** The 8 looks for the A4 poster and the table cards, in the order of the page. */
export const posterLooks = {
  framed: "Framed",
  clean: "Clean",
  bold: "Bold color",
  photo: "Your photo",
  steps: "Three steps",
  half: "Half and half",
  stripe: "Side stripe",
  big: "Big words",
} as const;
export type PosterLook = keyof typeof posterLooks;
export const posterLookList = Object.keys(posterLooks) as PosterLook[];

/** Every text of a poster that can be changed, with the name of its box. */
export const posterBoxes = {
  business: { label: "Name of your business", longest: 60 },
  words: { label: "Title", longest: 60 },
  help: { label: "How to scan", longest: 140 },
  line: { label: "Number or address", longest: 80 },
  step1: { label: "Step 1", longest: 40 },
  step2: { label: "Step 2", longest: 40 },
  step3: { label: "Step 3", longest: 40 },
  big: { label: "The big words", longest: 40 },
} as const;
export type PosterBox = keyof typeof posterBoxes;

/** What stands there until somebody changes it. */
export const posterWords: Record<QrKind, { end: string; step3: string; big: string }> = {
  website: { end: "tap the link", step3: "Tap the link", big: "Scan. Look. Order." },
  whatsapp: { end: "tap the link", step3: "Tap the link and write", big: "Scan. Chat. Order." },
  call: { end: "tap the number", step3: "Tap the number", big: "Scan. Call. Ask." },
  text: { end: "read the text", step3: "Read the text", big: "Scan. Read. Share." },
  wifi: { end: "tap Join", step3: "Tap Join", big: "Scan. Join. Browse." },
  contact: { end: "save the number", step3: "Save the number", big: "Scan. Save. Call." },
  email: { end: "tap the link", step3: "Tap the link and write", big: "Scan. Write. Send." },
};
