// The backup file (TOOL-21): everything a person made, as one file that only they get. Putting
// it back adds what is missing and never deletes anything.
import * as z from "zod/mini";
import { ToolError } from "./errors";
import { readPaper } from "./invoice/draft";
import { BACKUP_DRAFT, BACKUP_DRAFTS, BACKUP_VERSION } from "./make-backup";
import {
  currentKeeping,
  readDocuments,
  readDraft,
  startStore,
  tellWorkReturned,
  writeDocument,
  writeDraft,
} from "./store";

/** A thousand invoices are about 2 MB; a logo and a photo can add a few more. */
const LARGEST = 60_000_000;

const moment = z.object({ at: z.number().check(z.minimum(0), z.maximum(8.64e15)) });
const label = z.object({ corexTools: z.literal("backup"), version: z.int().check(z.minimum(1)) });
const file = z.object({
  // A name this version does not know yet must not take the others with it.
  drafts: z.catch(z.record(z.string(), z.unknown()), {}),
  documents: z.array(z.unknown()).check(z.maxLength(20_000)),
});

export async function lastBackup(): Promise<number | null> {
  const found = moment.safeParse(await readDraft(BACKUP_DRAFT));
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
    if (label.parse(content).version > BACKUP_VERSION) throw new ToolError("backup-too-new");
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
  for (const key of BACKUP_DRAFTS) {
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
