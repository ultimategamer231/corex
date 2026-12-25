// Every way in which a tool can fail, and what the person can do next (TOOL-07).

export const problems = {
  "not-a-picture":
    "This file is not a picture we can open. Choose a JPG, PNG, WebP, GIF or SVG file.",
  "picture-too-big":
    "This picture is too big to open here. Choose a smaller one, or take a screenshot of it.",
  "picture-broken": "This picture is damaged. Try another one, or take a screenshot of it.",
  "no-letters":
    "The letters for your page could not be loaded. Check your internet and tap Try again.",
  "no-memory": "Your phone has too little free memory for this. Close other apps and try again.",
  "not-a-backup":
    "This file is not a Corex Tools backup. Choose the file with a name such as Corex-Tools-backup-2026-12-28.json.",
  "backup-too-new":
    "This backup was made by a newer version of Corex Tools. Connect to the internet, open this page again and try once more.",
  "backup-no-room":
    "Your browser does not let us save here now, often because the storage is full. Delete something large, open this page again and choose the same file once more. Nothing is doubled.",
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
