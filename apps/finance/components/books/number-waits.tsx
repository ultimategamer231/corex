"use client";

import { Alert } from "@corex/ui/components/alert";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent } from "react";
import { words } from "@/words";
import { useDesk } from "./desk";

const W = words.device.number;

/** An invoice that is finished, while one device has the numbers (FIN-18). */
export function NumberWaits({ problem }: { problem: string | null }) {
  const desk = useDesk();
  const router = useRouter();
  // This device is the one: it asks at once, and not only with its next contact.
  const holds = desk?.file?.holds === true;
  const ask = useEffectEvent(() => void desk?.talk().then(() => router.refresh()));
  useEffect(() => {
    if (holds && !problem) ask();
  }, [holds, problem]);
  return (
    <Alert tone={problem ? "warning" : "info"} className="mb-5">
      {problem ?? (holds ? W.here : W.waits)}
    </Alert>
  );
}
