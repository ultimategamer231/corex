"use client";

import { ScanButton } from "@corex/product/components/scanner";
import { toast } from "@corex/ui/components/sonner";
import { useRouter } from "next/navigation";
import { findByCard } from "@/app/(app)/search-actions";
import { cardNumber } from "@/lib/front-desk";

const TEXTS = {
  title: "Scan a patient card",
  description: "The camera looks for the code on a patient card.",
  start: "Hold the code on the card in the frame.",
};

/** Finds the patient whose card is in front of the camera. */
export function ScanCard({ to }: { to: "queue" | "patient" | "lab" }) {
  const router = useRouter();
  return (
    <ScanButton
      wide
      texts={TEXTS}
      read={(text) => {
        const code = cardNumber(text);
        return code ? { code } : { hint: "This is not a patient card of this center." };
      }}
      onCode={(code) => {
        // The lab has no patient list: it finds the tests of this card.
        if (to === "lab")
          return router.push(`/lab?${new URLSearchParams({ tab: "all", q: code })}`);
        void (async () => {
          const id = await findByCard(code).catch(() => undefined);
          if (id === undefined) toast.error("The patient could not be found. Check the internet.");
          else if (!id) toast.error(`No patient has the number ${code}.`);
          else router.push(to === "queue" ? `/queue?patient=${id}#walk-in` : `/patients/${id}`);
        })();
      }}
    />
  );
}
