import { type RefObject, useEffect, useEffectEvent } from "react";

/** After a form was kept on the device it is emptied; what React remembers has to follow. */
export function useReset(ref: RefObject<HTMLElement | null>, clear: () => void) {
  const cleared = useEffectEvent(clear);
  useEffect(() => {
    const form = ref.current?.closest("form");
    const run = () => cleared();
    form?.addEventListener("reset", run);
    return () => form?.removeEventListener("reset", run);
  }, [ref]);
}
