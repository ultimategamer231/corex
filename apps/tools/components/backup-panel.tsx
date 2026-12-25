"use client";

import { Button } from "@corex/ui/components/button";
import { Archive, RotateCcw, Share2 } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { lastBackup, putBack, type PutBack } from "@/lib/backup";
import { shortDay, today } from "@/lib/day";
import { useDeviceWord } from "@/lib/device";
import { problemText } from "@/lib/errors";
import { CANNOT_SEND, sendFile } from "@/lib/files";
import { BACKUP_MADE, saveBackup, type SavedBackup } from "@/lib/make-backup";
import { clearCount, subscribeStore } from "@/lib/store";
import { useKeeping } from "@/lib/use-draft";

const documents = (count: number) => `${count} ${count === 1 ? "document" : "documents"}`;

function resultOf({ documents: added, known, unread, other }: PutBack): string {
  const said = [
    added
      ? `${documents(added)} ${added === 1 ? "is" : "are"} back.`
      : known
        ? "Everything in this file is here already."
        : other
          ? "Your work is back."
          : "There is nothing in this file to put back.",
    added && known ? `${known} ${known === 1 ? "was" : "were"} here already.` : "",
    unread ? `${unread} could not be read and ${unread === 1 ? "was" : "were"} left out.` : "",
  ];
  return said.filter(Boolean).join(" ");
}

/** The time of the last backup and the documents that came after it. */
export function useBackupState(saved: readonly number[]): { last: number | null; fresh: number } {
  const [last, setLast] = useState<number | null>(null);
  const [round, setRound] = useState(0);
  const cleared = useSyncExternalStore(subscribeStore, clearCount, () => 0);
  useEffect(() => {
    let old = false;
    void lastBackup().then((at) => {
      if (!old) setLast(at);
    });
    const again = () => setRound((n) => n + 1);
    window.addEventListener(BACKUP_MADE, again);
    return () => {
      old = true;
      window.removeEventListener(BACKUP_MADE, again);
    };
  }, [round, cleared]);
  return { last, fresh: saved.filter((at) => last === null || at > last).length };
}

/** Saving everything as one file, and putting it back, also on another phone (TOOL-21). */
export function BackupPanel({ saved }: { saved: readonly number[] }) {
  const device = useDeviceWord();
  const kept = useKeeping() === "keep";
  const { last, fresh } = useBackupState(saved);
  const input = useRef<HTMLInputElement>(null);
  const [made, setMade] = useState<SavedBackup | null>(null);
  const [said, setSaid] = useState<{ text: string; wrong?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const work = async (job: () => Promise<{ text: string; wrong?: boolean }>) => {
    setBusy(true);
    setSaid(null);
    setMade(null);
    try {
      setSaid(await job());
    } catch (error) {
      setSaid({ text: problemText(error), wrong: true });
    }
    setBusy(false);
  };
  const save = () =>
    work(async () => {
      const made = await saveBackup();
      setMade(made);
      return made.whole
        ? {
            text: `Saved as ${made.name} in your Downloads. Send it to yourself too, so that it is not only on this ${device}.`,
          }
        : {
            text: "The browser did not let us read everything, so this backup is not complete. Close other pages of Corex Tools and try again.",
            wrong: true,
          };
    });

  const { length: count } = saved;
  const since =
    count === 0
      ? null
      : last === null
        ? `No backup yet. ${documents(count)} ${count === 1 ? "is" : "are"} only here.`
        : fresh === 0
          ? `Last backup: ${shortDay(today(new Date(last)))}. Nothing is new since then.`
          : `Last backup: ${shortDay(today(new Date(last)))}. ${documents(fresh)} ${fresh === 1 ? "is" : "are"} new since then.`;

  return (
    <section
      aria-labelledby="backup"
      className="dark-surface rounded-b-[19px] bg-primary-dark p-5 text-white sm:p-6 lg:p-8"
    >
      <h2 id="backup" className="text-[22px] leading-tight font-extrabold tracking-[-0.02em]">
        Keep a copy somewhere safe
      </h2>
      <p className="mt-2 max-w-[60ch] text-[15px] leading-relaxed text-on-dark">
        {kept
          ? `These documents are only on this ${device}. If you clear your browser or lose the ${device}, they are gone.`
          : "Nothing is saved here. These documents are gone when you close this page. A backup takes them with you."}
      </p>
      {since ? <p className="mt-3 text-[15px] font-semibold">{since}</p> : null}
      <div className="mt-4 grid gap-2.5 sm:flex">
        {count > 0 ? (
          <Button variant="accent" size="lg" disabled={busy} onClick={() => void save()}>
            <Archive aria-hidden="true" />
            Save a backup
          </Button>
        ) : null}
        <Button
          variant="outline"
          size="lg"
          disabled={busy}
          className="border-on-dark bg-transparent text-white hover:bg-white/10 hover:text-white"
          onClick={() => input.current?.click()}
        >
          <RotateCcw aria-hidden="true" />
          Put back from a backup
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".txt,.json,text/plain,application/json"
        className="hidden"
        aria-label="Put back from a backup"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void work(async () => ({ text: resultOf(await putBack(file)) }));
        }}
      />
      <div role="status" className="not-empty:mt-4">
        {said ? (
          <p
            className={
              said.wrong
                ? "rounded-xl bg-notice-subtle p-4 text-[15px] font-semibold text-ink"
                : "rounded-xl bg-white/10 p-4 text-[15px] leading-snug [overflow-wrap:anywhere]"
            }
          >
            {said.text}
          </p>
        ) : null}
      </div>
      {made?.whole ? (
        <Button
          variant="outline"
          size="lg"
          className="mt-2.5 w-full border-on-dark bg-transparent text-white hover:bg-white/10 hover:text-white sm:w-auto"
          onClick={() =>
            void sendFile(made.blob, made.name).then((end) => {
              if (end === "saved") setSaid({ text: CANNOT_SEND });
            })
          }
        >
          <Share2 aria-hidden="true" />
          Send it to yourself
        </Button>
      ) : null}
      <p className="mt-3 text-sm text-on-dark">
        The backup holds your customers&apos; names. Send it only to yourself.
      </p>
    </section>
  );
}
