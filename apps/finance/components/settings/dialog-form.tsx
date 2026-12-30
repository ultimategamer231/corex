"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { toast } from "@corex/ui/components/sonner";
import type * as React from "react";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { useReads } from "@/components/reads";
import { words } from "@/words";

/** A small form behind a button. It closes when the save went through. */
export function DialogForm({
  action,
  button,
  named,
  look = "secondary",
  small = false,
  title,
  about,
  save = words.setup.save,
  saving,
  children,
}: {
  action: React.ComponentProps<typeof ActionForm>["action"];
  button: string;
  /** What it is about, for screen readers, when the same button stands in every row. */
  named?: string;
  look?: React.ComponentProps<typeof Button>["variant"];
  small?: boolean;
  title: string;
  about?: string;
  /** The words of its button, when it does more than saving. */
  save?: string;
  saving?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  if (useReads()) return null;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={look} size={small ? "sm" : "md"}>
          {button}
          {named ? <span className="sr-only">: {named}</span> : null}
        </Button>
      </DialogTrigger>
      <DialogContent {...(about ? {} : { "aria-describedby": undefined })}>
        <DialogTitle className="pr-10 text-xl font-bold">{title}</DialogTitle>
        {about ? (
          <DialogDescription className="text-[15px] text-ink-soft">{about}</DialogDescription>
        ) : null}
        <ActionForm
          action={action}
          aria-label={title}
          onSuccess={({ message }) => {
            setOpen(false);
            if (message) toast.success(message);
          }}
        >
          {children}
          <SubmitButton pendingLabel={saving}>{save}</SubmitButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
