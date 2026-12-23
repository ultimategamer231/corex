"use client";

import { Button, buttonVariants } from "@corex/ui/components/button";
import { Check, Copy, MessageCircle } from "lucide-react";
import { useState } from "react";

/** Passes the invitation on: WhatsApp with the text ready, or the link alone. */
export function ShareLink({ link, text }: { link: string; text: string }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonVariants({ variant: "accent", size: "lg" })}
      >
        <MessageCircle aria-hidden="true" />
        Send on WhatsApp
      </a>
      <Button
        variant="secondary"
        onClick={() => {
          navigator.clipboard.writeText(link).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Link copied" : "Copy the link"}
      </Button>
      <p role="status" className="text-center text-sm break-all text-muted">
        {copied === false ? "Copying is not allowed here. Press and hold this link: " : ""}
        {link}
      </p>
    </div>
  );
}
