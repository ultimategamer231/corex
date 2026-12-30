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
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { toast } from "@corex/ui/components/sonner";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { Check, Copy, ExternalLink, FileText, MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { makeLink } from "@/app/(app)/invoices/actions";
import { noteWhatsapp, sendEmail } from "@/app/(app)/invoices/message-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { useReads } from "@/components/reads";
import { Working } from "@/components/spinner";
import type { DocumentKind } from "@/lib/document";
import { words } from "@/words";

const W = words.selling;
const WAYS = ["email", "link"] as const;

type Sending = {
  kind: DocumentKind;
  id: string;
  /** Of a statement. */
  days?: { from: string; to: string };
  /** The first words of the message, without the link. */
  text: string;
  subject: string;
  /** The address of the customer; null when emails do not work here. */
  email: string | null;
  /** For WhatsApp: digits with the country in front. */
  phone: string | null;
  pdf: string;
  demo: boolean;
  /** This asks for money that is late or due soon. `step`: the rule it belongs to. */
  reminder?: { step?: string };
};

/**
 * Sends a document by email, or as a private link in a message. The link is made only when
 * somebody asks for it, because each one opens the document for whoever has it.
 */
export function SendDialog({
  title,
  linkDays,
  start = false,
  main = false,
  small = false,
  label = W.send,
  ...sending
}: Sending & {
  title: string;
  linkDays: number;
  /** Opens by itself, right after a document was finished. */
  start?: boolean;
  /** The one thing to do on this page. */
  main?: boolean;
  small?: boolean;
  label?: string;
}) {
  const reads = useReads();
  const [open, setOpen] = useState(start);
  // The way that works for this customer comes first.
  const [way, setWay] = useState<(typeof WAYS)[number]>(sending.email ? "email" : "link");
  const mail = way === "email" && sending.email !== null;

  function change(next: boolean) {
    setOpen(next);
    // It opened by itself: coming back to this page must not open it again.
    if (!next && start) window.history.replaceState(null, "", window.location.pathname);
  }
  if (reads) return null;
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <Button variant={main ? "accent" : "secondary"} size={small ? "sm" : "md"}>
          <Send aria-hidden="true" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">{W.sendTitle(title)}</DialogTitle>
        {sending.email === null ? null : (
          <fieldset className="grid grid-cols-2 rounded-lg bg-surface-muted p-1">
            <legend className="sr-only">{W.sendHow}</legend>
            {WAYS.map((value) => (
              <label
                key={value}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center justify-center rounded-md px-3 text-center font-semibold transition-colors has-focus-visible:outline-2 has-focus-visible:outline-primary",
                  way === value ? "bg-background text-primary shadow-sm" : "text-muted",
                )}
              >
                <input
                  type="radio"
                  name="way"
                  value={value}
                  checked={way === value}
                  onChange={() => setWay(value)}
                  className="sr-only"
                />
                {W.ways[value]}
              </label>
            ))}
          </fieldset>
        )}
        <DialogDescription className="text-[15px] text-ink-soft">
          {mail ? W.emailAbout : W.sendAbout(linkDays)}
        </DialogDescription>
        {mail ? <ByEmail {...sending} onSent={() => change(false)} /> : <ByLink {...sending} />}
      </DialogContent>
    </Dialog>
  );
}

/** What every message says about its document. */
function Hidden({ kind, id, days, reminder }: Pick<Sending, "kind" | "id" | "days" | "reminder">) {
  const fields = {
    kind,
    document: id,
    ...days,
    ...(reminder ? { reminder: "yes", ...(reminder.step ? { step: reminder.step } : {}) } : {}),
  };
  return Object.entries(fields).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
}

function ByEmail({ onSent, ...sending }: Sending & { onSent: () => void }) {
  // The same id until the server answered, so pressing twice sends one email.
  const [id, setId] = useState(() => crypto.randomUUID());
  return (
    <ActionForm
      action={async (previous, form) => {
        const result = await sendEmail(previous, form);
        setId(crypto.randomUUID());
        return result;
      }}
      resetOnSuccess={false}
      aria-label={W.sendEmail}
      onSuccess={({ message }) => {
        onSent();
        if (message) toast.success(message);
      }}
    >
      <Hidden {...sending} />
      <input type="hidden" name="id" value={id} />
      {sending.demo ? <Alert tone="info">{W.sendDemo}</Alert> : null}
      <FormField name="email" label={W.emailTo} required>
        <Input type="email" maxLength={254} autoComplete="off" defaultValue={sending.email ?? ""} />
      </FormField>
      <FormField name="subject" label={W.subjectLabel} required>
        <Input maxLength={200} autoComplete="off" defaultValue={sending.subject} />
      </FormField>
      <FormField name="words" label={W.yourWords} required>
        <Textarea rows={6} maxLength={4000} defaultValue={sending.text} />
      </FormField>
      <SubmitButton size="lg" pendingLabel={W.sending} disabled={sending.demo}>
        {W.sendEmail}
      </SubmitButton>
      <Pdf href={sending.pdf} />
    </ActionForm>
  );
}

function ByLink({ kind, id, days, text, phone, pdf, demo, reminder }: Sending) {
  const [link, setLink] = useState("");
  const [message, setMessage] = useState(text);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [working, run] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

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
  /** WhatsApp opens at once; writing down that it did must not hold anybody up. */
  function note() {
    const form = new FormData();
    form.set("id", crypto.randomUUID());
    form.set("kind", kind);
    form.set("document", id);
    form.set("words", message);
    form.set("phone", phone ?? "");
    if (days) {
      form.set("from", days.from);
      form.set("to", days.to);
    }
    if (reminder) form.set("reminder", "yes");
    if (reminder?.step) form.set("step", reminder.step);
    void noteWhatsapp({ status: "idle", message: "" }, form).catch(() => null);
  }
  return (
    <>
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
              onClick={note}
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
          <Pdf href={pdf} />
        </div>
      )}
    </>
  );
}

function Pdf({ href }: { href: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className={buttonVariants({ variant: "ghost" })}
    >
      <FileText aria-hidden="true" />
      {W.openPdf}
    </a>
  );
}
