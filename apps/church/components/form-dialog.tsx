"use client";

import type { FormState } from "@corex/product/form-state";
import { Button, type ButtonProps } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { toast } from "@corex/ui/components/sonner";
import type * as React from "react";
import { useEffect, useRef, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";

/** A button that opens a small form and closes it once the form is saved. */
export function FormDialog({
  trigger,
  title,
  description,
  action,
  submit = "Save",
  keepOpen = false,
  children,
  ...button
}: {
  trigger: React.ReactNode;
  title: string;
  /** One line under the title; screen readers read it too. */
  description: string;
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  submit?: string;
  /** For many in a row: after each save the form is empty again, at its first field. */
  keepOpen?: boolean;
  children: React.ReactNode;
} & Omit<ButtonProps, "title" | "children">) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(0);
  const fields = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (saved > 0)
      fields.current?.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
  }, [saved]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" {...button}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogTitle className="pr-10 text-xl font-bold">{title}</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">{description}</DialogDescription>
        <ActionForm
          action={action}
          aria-label={title}
          onSuccess={(state) => {
            if (keepOpen) {
              setSaved((n) => n + 1);
              return;
            }
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          <div key={saved} ref={fields} className="flex flex-col gap-4">
            {children}
          </div>
          <SubmitButton className="self-start">{submit}</SubmitButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
