"use client";

import { Button, type ButtonProps, buttonVariants } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { MessageCircle, Plus } from "lucide-react";
import type * as React from "react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createOrder, renewLink } from "@/app/(app)/hub/actions";
import { ActionForm, FormField, SubmitButton, useFormResult } from "@/components/action-form";
import type { FormState } from "@/lib/form-state";
import { PAID_WITH } from "@/lib/hub";

/** A form whose answer is a personal link, shown once with the message to send. */
function LinkDialog({
  trigger,
  title,
  description,
  submitLabel,
  action,
  children,
}: {
  trigger: React.ReactNode;
  title: string;
  description: string;
  submitLabel: string;
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<FormState | null>(null);
  const [copied, setCopied] = useState(false);
  const { text, chat } = sent?.data ?? {};
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          // Only now: a buyer who has the newest version leaves the list behind this
          // window, and the window with the link would go with them.
          if (sent) router.refresh();
          setSent(null);
          setCopied(false);
        }
      }}
    >
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {text && chat ? (
          <>
            <DialogTitle className="pr-10 text-xl font-bold">Send the link</DialogTitle>
            <DialogDescription className="text-[15px] text-ink-soft">
              {sent?.message} You see this link only now. Later you can make a new one.
            </DialogDescription>
            <p className="rounded-xl border border-border bg-surface p-4 text-[15px] break-words text-ink">
              {text}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span role="status" className="mr-auto text-sm text-muted">
                {copied ? "Copied." : ""}
              </span>
              <Button
                variant="secondary"
                onClick={() =>
                  void navigator.clipboard.writeText(text).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  )
                }
              >
                Copy the message
              </Button>
              <a
                href={chat}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "primary" })}
              >
                <MessageCircle aria-hidden="true" />
                Send on WhatsApp
              </a>
            </div>
          </>
        ) : (
          <>
            <DialogTitle className="pr-10 text-xl font-bold">{title}</DialogTitle>
            <DialogDescription className="text-[15px] text-ink-soft">
              {description}
            </DialogDescription>
            <ActionForm
              action={action}
              resetOnSuccess={false}
              aria-label={title}
              onSuccess={setSent}
            >
              {children}
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <SubmitButton variant="primary" pendingLabel="Working...">
                  {submitLabel}
                </SubmitButton>
              </div>
            </ActionForm>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function NewLink({
  orderId,
  orderNumber,
  corrected = false,
  label = "New link",
  variant = "secondary",
}: {
  orderId: string;
  orderNumber: string;
  /** Sent because the file was corrected; the message says so. */
  corrected?: boolean;
  label?: string;
  variant?: ButtonProps["variant"];
}) {
  return (
    <LinkDialog
      trigger={
        <Button variant={variant} size="sm" aria-label={`${label} for ${orderNumber}`}>
          {label}
        </Button>
      }
      title={`Make a new link for ${orderNumber}?`}
      description="It gives the newest version, works for 7 days and 5 downloads, and stops the link the buyer has now."
      submitLabel="Make the link"
      action={renewLink}
    >
      <input type="hidden" name="orderId" value={orderId} />
      {corrected ? <input type="hidden" name="corrected" value="yes" /> : null}
    </LinkDialog>
  );
}

function SeenBox() {
  const error = useFormResult().fieldErrors?.seen;
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-11 items-center gap-3 font-semibold text-ink">
        <input
          type="checkbox"
          name="seen"
          value="yes"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "seen-error" : undefined}
          className="size-6 shrink-0 accent-primary"
        />
        I saw this money in our account
      </label>
      {error ? (
        <p id="seen-error" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export type SellableTool = { id: string; title: string; price: string };

/** "New order": after the money arrived. The answer is the buyer's personal link. */
export function NewOrder({ tools, today }: { tools: SellableTool[]; today: string }) {
  const [toolId, setToolId] = useState(tools[0]?.id ?? "");
  const price = tools.find((tool) => tool.id === toolId)?.price ?? "";
  return (
    <LinkDialog
      trigger={
        <Button variant="accent">
          <Plus aria-hidden="true" />
          New order
        </Button>
      }
      title="New order"
      description="Check first that the money is in your account. A screenshot from the buyer is not enough."
      submitLabel="Make the order"
      action={createOrder}
    >
      <FormField name="toolId" label="Tool" required>
        <Select value={toolId} onChange={(event) => setToolId(event.target.value)}>
          {tools.map((tool) => (
            <option key={tool.id} value={tool.id}>
              {tool.title}, ${tool.price}
            </option>
          ))}
        </Select>
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="buyerName" label="Buyer's name" required>
          <Input autoComplete="off" maxLength={100} />
        </FormField>
        <FormField name="buyerPhone" label="WhatsApp number" required>
          <Input type="tel" autoComplete="off" />
        </FormField>
        <FormField name="paidWith" label="Paid with" required>
          <Select>
            {Object.entries(PAID_WITH).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField
          name="reference"
          label="Payment reference"
          hint="Each one can be used once. For cash, write your receipt number."
          required
        >
          <Input autoComplete="off" maxLength={80} />
        </FormField>
        <FormField name="price" label="Amount received (USD)" required>
          <Input key={toolId} inputMode="decimal" defaultValue={price} />
        </FormField>
        <FormField name="paidOn" label="Date of the payment" required>
          <Input type="date" max={today} defaultValue={today} />
        </FormField>
      </div>
      <SeenBox />
    </LinkDialog>
  );
}
