"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { ActionForm, SubmitButton } from "@corex/product/components/action-form";
import { leaveDevice, openLink, setMessages, stopMessages } from "@/app/(guest)/actions";

/** Opening is a button and not the page itself, so a link preview cannot use the code up. */
export function OpenLinkForm({ token }: { token: string }) {
  return (
    <ActionForm action={openLink} aria-label="Open my card">
      <input type="hidden" name="token" value={token} />
      <SubmitButton variant="accent" size="lg" className="w-full" pendingLabel="Opening...">
        Open my card on this phone
      </SubmitButton>
    </ActionForm>
  );
}

export function StopForm({ token }: { token: string }) {
  return (
    <ActionForm action={stopMessages} aria-label="Stop messages">
      <input type="hidden" name="token" value={token} />
      <SubmitButton size="lg" className="w-full" pendingLabel="Stopping...">
        Stop messages
      </SubmitButton>
    </ActionForm>
  );
}

export function MessagesForm({ consent }: { consent: boolean }) {
  return (
    <ActionForm action={setMessages} aria-label="Messages">
      <input type="hidden" name="consent" value={consent ? "no" : "yes"} />
      <SubmitButton variant={consent ? "secondary" : "primary"} className="self-start">
        {consent ? "Stop messages" : "Send me messages"}
      </SubmitButton>
    </ActionForm>
  );
}

/** Taking the card off this phone needs a second press: a waiter has to open it again. */
export function LeaveDevice({ staff }: { staff: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" className="self-start">
          Remove the card from this phone
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-sm">
        <DialogTitle className="pr-10 text-xl font-bold">Remove the card?</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">
          Your stamps are kept. To see the card again, ask a {staff} to open it on your phone.
        </DialogDescription>
        <DialogFooter>
          <form action={leaveDevice} className="w-full">
            <SubmitButton variant="danger" className="w-full" pendingLabel="Removing...">
              Remove the card
            </SubmitButton>
          </form>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
