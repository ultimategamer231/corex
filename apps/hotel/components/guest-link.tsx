"use client";

import { whatsappLink } from "@corex/core/phone";
import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Link2, MessageCircle } from "lucide-react";
import { useState } from "react";
import { makeGuestLink } from "@/app/(app)/bookings/guest-actions";
import { CopyLink } from "./copy-link";

/** Makes a link that opens the booking on the guest's phone, and helps to send it. */
export function GuestLink({
  booking,
  number,
  name,
  hotel,
  whatsapp,
}: {
  booking: string;
  number: string;
  name: string;
  hotel: string;
  whatsapp: string | null;
}) {
  const [state, setState] = useState<{ link?: string; error?: string }>({});
  const make = () => {
    setState({});
    void makeGuestLink(booking).then(setState, () =>
      setState({ error: "That did not work. Check the internet and try again." }),
    );
  };
  return (
    <Dialog onOpenChange={(open) => (open ? make() : undefined)}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          <Link2 aria-hidden="true" />
          Link for the guest
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogTitle className="pr-10 text-xl font-bold">Link for {name}</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">
          It opens this booking on one phone, once, within seven days. A phone that opened the
          booking before no longer can.
        </DialogDescription>
        {state.error ? <Alert tone="danger">{state.error}</Alert> : null}
        {state.link ? (
          <div className="flex flex-col gap-4">
            <p className="rounded-lg bg-surface p-3 text-sm break-all">{state.link}</p>
            <div className="flex flex-wrap gap-2">
              {whatsapp ? (
                <a
                  href={whatsappLink(
                    whatsapp,
                    `Hello ${name}, here is your booking ${number} at ${hotel}: ${state.link}`,
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: "primary", size: "sm" })}
                >
                  <MessageCircle aria-hidden="true" />
                  Send by WhatsApp<span className="sr-only"> (opens a new tab)</span>
                </a>
              ) : null}
              <CopyLink link={state.link} />
            </div>
          </div>
        ) : state.error ? null : (
          <p role="status">Making the link...</p>
        )}
      </DialogContent>
    </Dialog>
  );
}
