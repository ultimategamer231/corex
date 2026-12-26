"use client";

import { useCallback, useEffect, useState } from "react";
import { problemText } from "./errors";

/** What a tool can hand out: a name, a word on its form, and the way to make it. */
export type FilePlan = {
  name: string;
  /** "A4, 1 page". The size is added when the file is there. */
  detail: string;
  make: () => Promise<Blob>;
};

export type Made = { plan: FilePlan; blob: Blob };

/**
 * Makes the file as soon as the page shows it: its size is known, and the phone's menu
 * opens at the first tap, which some browsers allow only right after a touch.
 */
export function useMade(plan: FilePlan | null): {
  made: Made | null;
  problem: string | null;
  again: () => void;
} {
  const [state, setState] = useState<{ made: Made | null; problem: string | null }>({
    made: null,
    problem: null,
  });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!plan) return;
    let old = false;
    plan.make().then(
      (blob) => {
        if (!old) setState({ made: { plan, blob }, problem: null });
      },
      (error: unknown) => {
        if (!old) setState({ made: null, problem: problemText(error) });
      },
    );
    return () => {
      old = true;
    };
  }, [plan, round]);
  const again = useCallback(() => setRound((n) => n + 1), []);
  return {
    // Never hand out the file of an earlier choice.
    made: state.made?.plan === plan ? state.made : null,
    problem: state.problem,
    again,
  };
}
