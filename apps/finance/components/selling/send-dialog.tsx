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
import { Label } from "@corex/ui/components/label";
import { Textarea } from "@corex/ui/components/textarea";
import { Check, Copy, ExternalLink, FileText, MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { makeLink } from "@/app/(app)/invoices/actions";
import { Working } from "@/components/spinner";
import type { DocumentKind } from "@/lib/document";
import { words } from "@/words";

const W = words.selling;

/**
 * Sends a document: a private link in a message the person can change first. The link is made
 * only when somebody asks for it, because each one opens the document for whoever has it.
 */
export function SendDialog({
  kind,
  id,
  days,
  title,
  text,
  phone,
  pdf,
  linkDays,
  demo,
  start = false,
  main = false,
  label = W.send,
}: {
  kind: DocumentKind;
  id: string;
  /** Of a statement. */
  days?: { from: string; to: string };
  title: string;
  /** The first words of the message, without the link. */
  text: string;
  /** For WhatsApp: digits with the country in front. */
  phone: string | null;
  pdf: string;
  linkDays: number;
  demo: boolean;
  /** Opens by itself, right after a document was finished. */
  start?: boolean;
  /** The one thing to do on this page. */
  main?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(start);
  const [link, setLink] = useState("");
  const [message, setMessage] = useState(text);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [working, run] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(next: boolean) {
    setOpen(next);
    // It opened by itself: coming back to this page must not open it again.
    if (!next && start) window.history.replaceState(null, "", window.location.pathname);
  }
  function make() {
    const form = new FormData();
    form.set("id", id);
    form.set("kind", kind);
    if (days) {
      form.set("from", days.from);
      form.set("to", days.to);
    }
    setError("");
    run(async () => {
      const result = await makeLink({ status: "idle", message: "" }, form).catch(() => null);
      const address = result?.status === "success" ? result.message : null;
      if (address) {
        setLink(address);
        setMessage((now) => `${now.trim()}\n${address}`);
      } else setError(result?.message ?? words.status.offline);
    });
  }
  async function copy() {
    await navigator.clipboard.writeText(message);
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2500);
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button variant={main ? "accent" : "secondary"}>
          <Send aria-hidden="true" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">{W.sendTitle(title)}</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">
          {W.sendAbout(linkDays)}
        </DialogDescription>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="send-words">{W.yourWords}</Label>
          <Textarea
            id="send-words"
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
        {link ? (
          <div className="flex flex-col gap-2.5">
            {demo ? (
              <p className="text-sm text-muted">{W.sendDemo}</p>
            ) : (
              <a
                href={
                  phone
                    ? whatsappLink(phone, message)
                    : `https://wa.me/?text=${encodeURIComponent(message)}`
                }
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "primary", size: "lg" })}
              >
                <MessageCircle aria-hidden="true" />
                {W.whatsapp}
              </a>
            )}
            {!demo && !phone ? <p className="text-sm text-muted">{W.whatsappNone}</p> : null}
            <Button variant="secondary" onClick={() => void copy()}>
              {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
              <span role="status">{copied ? W.copied : W.copy}</span>
            </Button>
            <a
              href={link}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "ghost" })}
            >
              <ExternalLink aria-hidden="true" />
              {W.openLink}
            </a>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <Button variant="primary" size="lg" disabled={working} onClick={make}>
              {working ? <Working>{W.makingLink}</Working> : W.makeLink}
            </Button>
            <a
              href={pdf}
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "ghost" })}
            >
              <FileText aria-hidden="true" />
              {W.openPdf}
            </a>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
