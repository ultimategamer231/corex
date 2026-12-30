"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { useState } from "react";
import { addMark } from "@/app/(app)/invoices/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { words } from "@/words";

const W = words.selling;

/** The number and code a tax office gave this invoice. */
export function MarkForm({ id, today }: { id: string; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          {W.markAdd}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">{W.mark}</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">{W.markAbout}</DialogDescription>
        <ActionForm action={addMark} onSuccess={() => setOpen(false)}>
          <input type="hidden" name="id" value={id} />
          <FormField name="number" label={W.markNumber} required>
            <Input maxLength={120} autoComplete="off" />
          </FormField>
          <FormField name="code" label={W.markCode} hint={W.markCodeHint}>
            <Textarea rows={2} maxLength={2000} />
          </FormField>
          <FormField name="day" label={W.markDay} required>
            <Input type="date" defaultValue={today} max={today} />
          </FormField>
          <SubmitButton>{W.markSave}</SubmitButton>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
