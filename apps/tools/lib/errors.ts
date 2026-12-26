// Every way in which a tool can fail, and what the person can do next (TOOL-07).

export const problems = {
  "not-a-picture":
    "This file is not a picture we can open. Choose a JPG, PNG, WebP, GIF or SVG file.",
  "picture-too-big":
    "This picture is too big to open here. Choose a smaller one, or take a screenshot of it.",
  "picture-broken": "This picture is damaged. Try another one, or take a screenshot of it.",
  "picture-heic":
    "This photo has the iPhone format HEIC, which this browser cannot open. Take a screenshot of it, or choose JPG in the camera settings of the iPhone.",
  "no-letters":
    "The letters for your page could not be loaded. Check your internet and tap Try again.",
  "no-memory": "Your phone has too little free memory for this. Close other apps and try again.",
  "not-a-backup":
    "This file is not a Corex Tools backup. Choose the file with a name such as Corex-Tools-backup-2026-12-28.txt.",
  "backup-too-new":
    "This backup was made by a newer version of Corex Tools. Connect to the internet, open this page again and try once more.",
  "backup-no-room":
    "Your browser does not let us save here now, often because the storage is full. Delete something large, open this page again and choose the same file once more. Nothing is doubled.",
  "not-a-pdf": "This file is not a PDF. Choose a file with a name that ends in .pdf.",
  "pdf-locked":
    "This file is locked with a password. Ask the sender for a copy without a password, or choose another file.",
  "pdf-damaged":
    "This file is damaged and cannot be opened. Ask the sender to send it again, or choose another file.",
  "pdf-too-big":
    "These files are too big for a phone: 50 MB is the most in one job. Choose a smaller file, or do it in two parts.",
  "pdf-too-many-pages":
    "This is too much for a phone: 200 pages are the most in one job. Choose a shorter file, or do it in two parts.",
  "too-many-photos":
    "40 photos are the most in one PDF. Make a second PDF with the others. Choose 40 or fewer.",
  "pdf-not-started":
    "The PDF part did not start. Check your internet and try again. If your browser is very old, update it or try another phone. The other tools still work.",
  "not-saved-file":
    "The file could not be made. Try again. If it happens again, reload this page. Your work is kept.",
} as const;

export type Problem = keyof typeof problems;

export class ToolError extends Error {
  constructor(readonly code: Problem) {
    super(problems[code]);
    this.name = "ToolError";
  }
}

/** The words for any failure; one nobody planned gets the general advice. */
export const problemText = (error: unknown): string =>
  error instanceof ToolError ? error.message : problems["not-saved-file"];
