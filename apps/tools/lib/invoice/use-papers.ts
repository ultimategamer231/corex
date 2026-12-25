"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  clearCount,
  readDocuments,
  removeDocument,
  storeVersion,
  subscribeStore,
  writeDocument,
} from "../store";
import { type Paper, readPaper } from "./draft";

/** The saved invoices and receipts. A change is there at once; the phone writes it after. */
export function usePapers(): {
  papers: Paper[];
  ready: boolean;
  save: (paper: Paper) => void;
  remove: (id: string) => void;
} {
  const version = useSyncExternalStore(subscribeStore, storeVersion, () => 0);
  const cleared = useSyncExternalStore(subscribeStore, clearCount, () => 0);
  // `readFor` tells the list from before "Clear everything" from the one after it.
  const [{ papers, readFor }, setState] = useState<{ papers: Paper[]; readFor: number }>({
    papers: [],
    readFor: -1,
  });
  // While something is being written, the phone still has the older one.
  const writing = useRef(0);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let old = false;
    if (writing.current === 0)
      void readDocuments().then((saved) => {
        if (old || writing.current > 0) return;
        setState({ papers: saved.flatMap((one) => readPaper(one) ?? []), readFor: cleared });
      });
    return () => {
      old = true;
    };
  }, [version, round, cleared]);

  const write = useCallback((work: Promise<void>) => {
    writing.current += 1;
    // A refusal shows in the bar at the top, and the work stays in this page.
    void work
      .catch(() => undefined)
      .finally(() => {
        writing.current -= 1;
        setRound((n) => n + 1);
      });
  }, []);
  const save = useCallback(
    (paper: Paper) => {
      setState(({ papers, readFor }) => ({
        readFor,
        papers: [...papers.filter(({ id }) => id !== paper.id), paper],
      }));
      write(writeDocument(paper));
    },
    [write],
  );
  const remove = useCallback(
    (id: string) => {
      setState(({ papers, readFor }) => ({
        readFor,
        papers: papers.filter((one) => one.id !== id),
      }));
      write(removeDocument(id));
    },
    [write],
  );
  return { papers, ready: readFor === cleared, save, remove };
}
