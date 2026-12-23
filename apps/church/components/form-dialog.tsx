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
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";

/** A button that opens a small form and closes it once the form is saved. */
export function FormDialog({
  trigger,
  title,
  description,
  action,
  submit = "Save",
  children,
  ...button
}: {
  trigger: React.ReactNode;
  title: string;
  /** One line under the title; screen readers read it too. */
  description: string;
  action: (previous: FormState, formData: FormData) => Promise<FormState>;
  submit?: string;
  children: React.ReactNode;
} & Omit<ButtonProps, "title" | "children">) {
  const [open, setOpen] = useState(false);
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
            setOpen(false);
            if (state.message) toast.success(state.message);
          }}
        >
          {children}
          <SubmitButton className="self-start">{submit}</SubmitButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
