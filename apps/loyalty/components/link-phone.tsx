"use client";

import { Alert } from "@corex/ui/components/alert";
import { Button } from "@corex/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@corex/ui/components/dialog";
import { Smartphone } from "lucide-react";
import { useState, useTransition } from "react";
import { makeGuestLink } from "@/app/(app)/counter-actions";
import { QrCode } from "@corex/product/components/qr-code";

/**
 * For a guest with a new or lost phone: a QR code that opens their card on the phone that
 * scans it. It works once, for ten minutes (LOY-08).
 */
export function LinkPhone({ guestId, name }: { guestId: string; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button
        variant="link"
        className="-my-1.5 self-start px-0 text-sm"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await makeGuestLink(guestId);
            if ("url" in result) setUrl(result.url);
            else setError(result.message);
          });
        }}
      >
        <Smartphone aria-hidden="true" />
        {pending ? "Making a code..." : "Open the card on another phone"}
      </Button>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Dialog open={url !== null} onOpenChange={(open) => (open ? undefined : setUrl(null))}>
        <DialogContent className="max-w-sm">
          <DialogTitle className="pr-10 text-xl font-bold">
            Scan with {name}&apos;s phone
          </DialogTitle>
          <DialogDescription className="text-[15px] text-ink-soft">
            Only for {name}: whoever scans this gets the card. It works once, in the next ten
            minutes, and the earlier phone stops showing the card.
          </DialogDescription>
          {url ? (
            <QrCode
              text={url}
              label="Code that opens the card"
              className="mx-auto w-full max-w-64"
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
