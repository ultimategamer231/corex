"use client";

import { QrCode } from "@corex/product/components/qr-code";
import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@corex/ui/components/dialog";
import { toast } from "@corex/ui/components/sonner";
import { Copy, MessageCircle, Smartphone } from "lucide-react";
import { useState, useTransition } from "react";
import { makeMemberLink, type MemberLink, textMemberLink } from "@/app/(app)/members/page-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";

/** Makes a link to a member's own page and offers the ways to hand it over (CHU-15). */
export function SendPage({ id, name, demo }: { id: string; name: string; demo: boolean }) {
  const [link, setLink] = useState<MemberLink | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const first = name.split(" ")[0] ?? name;
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await makeMemberLink(id).catch(() => ({
              message: "No connection. Try again.",
            }));
            if ("url" in result) setLink(result);
            else setError(result.message);
          });
        }}
      >
        <Smartphone aria-hidden="true" />
        {pending ? "Making a link..." : "Send the link"}
        <span className="sr-only"> to {name}</span>
      </Button>
      {error ? (
        <Alert tone="danger" className="w-full">
          {error}
        </Alert>
      ) : null}
      <Dialog open={link !== null} onOpenChange={(open) => (open ? undefined : setLink(null))}>
        <DialogContent className="max-w-sm">
          <DialogTitle className="pr-10 text-xl font-bold">The page of {name}</DialogTitle>
          <DialogDescription className="text-[15px] text-ink-soft">
            Only for {first}: whoever opens this link gets the page. It works once, until tomorrow.
            Giving stays closed until the treasurer opens it.
          </DialogDescription>
          {link ? (
            <div className="flex flex-col gap-3">
              {link.whatsapp ? (
                <a
                  href={link.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "primary" })}
                >
                  <MessageCircle aria-hidden="true" />
                  Send on WhatsApp
                </a>
              ) : (
                <p className="text-[15px]">
                  {demo
                    ? "In your own system, WhatsApp opens here with the link. The demo sends nothing."
                    : `${first} has no phone number here, or asked for no messages. Let them scan the code.`}
                </p>
              )}
              {link.sms ? (
                <ActionForm
                  action={textMemberLink}
                  aria-label="Text message"
                  onSuccess={() => {
                    setLink(null);
                    toast.success("Text message sent.");
                  }}
                >
                  <input type="hidden" name="member" value={id} />
                  <SubmitButton variant="secondary" className="w-full" pendingLabel="Sending...">
                    Send as SMS
                  </SubmitButton>
                </ActionForm>
              ) : null}
              <Button
                variant="secondary"
                onClick={() =>
                  void navigator.clipboard.writeText(link.url).then(
                    () => toast.success("Link copied."),
                    () => toast.error("This browser does not allow copying."),
                  )
                }
              >
                <Copy aria-hidden="true" />
                Copy the link
              </Button>
              <p className="text-center text-[15px] text-ink-soft">
                Or let {first} scan this with their phone:
              </p>
              <QrCode
                text={link.url}
                label={`Code that opens the page of ${name}`}
                className="mx-auto w-full max-w-56"
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
