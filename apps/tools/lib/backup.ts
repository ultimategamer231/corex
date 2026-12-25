// The backup file (TOOL-21): everything a person made, as one file that only they get. Putting
// it back adds what is missing and never deletes anything.
import { z } from "zod";
import { ToolError } from "./errors";
import { readPaper } from "./invoice/draft";
import {
  currentKeeping,
  readDocuments,
  readDraft,
  readEverything,
  startStore,
  tellWorkReturned,
  writeDocument,
  writeDraft,
} from "./store";

const VERSION = 1;
/** A thousand invoices are about 2 MB; a logo and a photo can add a few more. */
const LARGEST = 60_000_000;

/** The work that goes along. The sign-in stays out: a backup is no key to an account. */
const DRAFTS = [
  "business",
  "invoice-style",
  "invoice-numbers",
  "invoice",
  "receipt",
  "cv",
  "qr",
] as const;
/** When the last backup was made here. */
const DRAFT = "backup";

const label = z.object({ corexTools: z.literal("backup"), version: z.number().int().min(1) });
const file = z.object({
  // A name this version does not know yet must not take the others with it.
  drafts: z.record(z.string(), z.unknown()).catch({}),
  documents: z.array(z.unknown()).max(20_000),
});

/**
 * `day` is today as "2026-12-28", in the time of the phone. Not `whole`: the browser did not
 * let us read what is saved, and the page must say so before anybody clears anything.
 */
export async function makeBackup(
  day: string,
): Promise<{ blob: Blob; name: string; whole: boolean }> {
  const all = await readEverything();
  const drafts = Object.fromEntries(
    DRAFTS.filter((key) => all.drafts[key] !== undefined).map((key) => [key, all.drafts[key]]),
  );
  const text = JSON.stringify({
    corexTools: "backup",
    version: VERSION,
    made: day,
    drafts,
    documents: all.documents,
  });
  return {
    blob: new Blob([text], { type: "application/json" }),
    name: `Corex-Tools-backup-${day}.json`,
    whole: all.whole,
  };
}

/** Written down only after the file was handed to the phone. */
export const rememberBackup = (now: number): Promise<void> => writeDraft(DRAFT, { at: now });

export async function lastBackup(): Promise<number | null> {
  const found = z.object({ at: z.number().min(0).max(8.64e15) }).safeParse(await readDraft(DRAFT));
  return found.success ? found.data.at : null;
}

export type PutBack = {
  /** Documents that were missing here, or older here. */
  documents: number;
  /** Documents of the file that are here already, the same or newer. */
  known: number;
  /** Something in the file that is no document of ours. */
  unread: number;
  /** Other work, such as the business details, that was missing here. */
  other: number;
};

/** Puts a backup back. The file is checked as a whole before anything is written. */
export async function putBack(backup: Blob): Promise<PutBack> {
  if (backup.size > LARGEST) throw new ToolError("not-a-backup");
  let found: z.infer<typeof file>;
  try {
    const content: unknown = JSON.parse(await backup.text());
    // The version first: the rest of a newer file may look different.
    if (label.parse(content).version > VERSION) throw new ToolError("backup-too-new");
    found = file.parse(content);
  } catch (error) {
    throw error instanceof ToolError ? error : new ToolError("not-a-backup");
  }
  await startStore();
  // Without reading what is here nobody knows which work is newer.
  const mustSave = () => {
    if (currentKeeping() === "failed") throw new ToolError("backup-no-room");
  };
  mustSave();

  const here = new Map<string, number>();
  for (const saved of await readDocuments()) {
    const paper = readPaper(saved);
    if (paper) here.set(paper.id, paper.saved);
  }
  mustSave();
  const result: PutBack = { documents: 0, known: 0, unread: 0, other: 0 };
  for (const saved of found.documents) {
    // Only what a document can have is taken over, never the object of the file itself.
    const paper = readPaper(saved);
    if (!paper) {
      result.unread += 1;
      continue;
    }
    const mine = here.get(paper.id);
    if (mine !== undefined && mine >= paper.saved) {
      result.known += 1;
      continue;
    }
    await writeDocument(paper).catch(mustSave);
    here.set(paper.id, paper.saved);
    result.documents += 1;
  }
  for (const key of DRAFTS) {
    const value = found.drafts[key];
    if (typeof value !== "object" || value === null) continue;
    // Work that is open here is newer than the backup and stays as it is.
    if ((await readDraft(key)) !== undefined) continue;
    mustSave();
    // Every form checks its saved work again when it opens it.
    await writeDraft(key, value).catch(mustSave);
    result.other += 1;
  }
  if (result.other > 0) tellWorkReturned();
  return result;
}
