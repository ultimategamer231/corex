"use client";

// Making the backup file (TOOL-21). Reading one is in backup.ts. This half is small, so that
// "Clear everything" can offer a backup on every page, also without internet.
import { today } from "./day";
import { saveFile } from "./files";
import { readEverything, writeDraft } from "./store";

export const BACKUP_VERSION = 1;
/** The work that goes along. The sign-in stays out: a backup is no key to an account. */
export const BACKUP_DRAFTS = [
  "business",
  "invoice-style",
  "invoice-numbers",
  "invoice",
  "receipt",
  "cv",
  "qr",
] as const;
/** When the last backup was made here. */
export const BACKUP_DRAFT = "backup";

/** Told to the page when a backup was made. */
export const BACKUP_MADE = "corex-tools-backup";

export type SavedBackup = { blob: Blob; name: string; whole: boolean };

/**
 * `day` is today as "2026-12-28", in the time of the phone. Not `whole`: the browser did not
 * let us read what is saved, and the page must say so before anybody clears anything.
 */
export async function makeBackup(day: string): Promise<SavedBackup> {
  const all = await readEverything();
  const drafts = Object.fromEntries(
    BACKUP_DRAFTS.filter((key) => all.drafts[key] !== undefined).map((key) => [
      key,
      all.drafts[key],
    ]),
  );
  const text = JSON.stringify({
    corexTools: "backup",
    version: BACKUP_VERSION,
    made: day,
    drafts,
    documents: all.documents,
  });
  return {
    blob: new Blob([text], { type: "text/plain" }),
    // Phones hand on a text file, and no .json file.
    name: `Corex-Tools-backup-${day}.txt`,
    whole: all.whole,
  };
}

/** Written down only after the file was handed to the phone. */
export const rememberBackup = (now: number): Promise<void> => writeDraft(BACKUP_DRAFT, { at: now });

/** Makes the file and hands it to the downloads of the phone. */
export async function saveBackup(): Promise<SavedBackup> {
  const now = Date.now();
  const made = await makeBackup(today());
  saveFile(made.blob, made.name);
  // Half a backup does not count as one.
  if (made.whole) await rememberBackup(now).catch(() => undefined);
  window.dispatchEvent(new Event(BACKUP_MADE));
  return made;
}
