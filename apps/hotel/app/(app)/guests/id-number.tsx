"use client";

import { Button } from "@corex/ui/components/button";
import { Eye } from "lucide-react";
import { useState, useTransition } from "react";
import { showId } from "../house-actions";
import { ID_KINDS } from "@/lib/bookings";

/** Closed until somebody presses; every opening is in the activity log. */
export function IdNumber({ guest }: { guest: string }) {
  const [shown, setShown] = useState<{ kind: string; number: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  if (shown)
    return (
      <p className="text-[15px]">
        {ID_KINDS[shown.kind as keyof typeof ID_KINDS]}: <strong>{shown.number}</strong>
      </p>
    );
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        className="self-start"
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              setShown(await showId(guest));
              setFailed(false);
            } catch {
              setFailed(true);
            }
          })
        }
      >
        <Eye aria-hidden="true" />
        Show the ID number
      </Button>
      {failed ? <p className="text-sm text-danger">It could not be opened. Try again.</p> : null}
    </>
  );
}
