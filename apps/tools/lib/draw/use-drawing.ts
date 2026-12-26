"use client";

import { useCallback, useEffect, useState } from "react";
import { problemText } from "../errors";
import { type Draw, type Drawing, prepare } from "./drawing";

/**
 * The pages for the preview. The old ones stay until the new ones are ready, so the picture
 * never blinks while somebody types. `draw` must stay the same while the data does.
 */
export function useDrawing(draw: Draw | null): {
  drawing: (Drawing & { of: Draw }) | null;
  problem: string | null;
  again: () => void;
} {
  const [state, setState] = useState<{
    drawing: (Drawing & { of: Draw }) | null;
    problem: string | null;
  }>({
    drawing: null,
    problem: null,
  });
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!draw) return;
    let old = false;
    prepare(draw).then(
      (drawing) => {
        if (!old) setState({ drawing: { ...drawing, of: draw }, problem: null });
      },
      (error: unknown) => {
        if (!old) setState((before) => ({ ...before, problem: problemText(error) }));
      },
    );
    return () => {
      old = true;
    };
  }, [draw, round]);
  const again = useCallback(() => setRound((n) => n + 1), []);
  return { drawing: draw ? state.drawing : null, problem: state.problem, again };
}
