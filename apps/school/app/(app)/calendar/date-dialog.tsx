"use client";

import { Badge } from "@corex/ui/components/badge";
import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { Plus } from "lucide-react";
import { useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { type CalendarDate, type Kind, KINDS } from "@/lib/calendar";
import { removeDate, saveDate } from "./actions";

/** A date in the calendar: its details, or the form for those who keep the calendar. */
export function DateDialog({
  date,
  when,
  day,
  edits,
  className,
  children,
}: {
  /** Left out for a new date. */
  date?: CalendarDate;
  /** "Monday 14 to Friday 18 December 2026" */
  when?: string;
  /** The day proposed for a new date. */
  day: string;
  edits: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {date ? (
          <button type="button" className={className}>
            {children}
          </button>
        ) : (
          <Button>
            <Plus aria-hidden="true" />
            Add a date
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">
          {date ? (edits ? "Change a date" : date.title) : "Add a date"}
        </DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">
          {when ?? "Parents, students and staff see it at once."}
        </DialogDescription>
        {date && !edits ? (
          <>
            <Badge variant="neutral" className="self-start">
              {KINDS[date.kind as Kind]}
            </Badge>
            {date.note ? <p>{date.note}</p> : null}
          </>
        ) : null}
        {edits ? (
          <ActionForm action={saveDate} aria-label="Date" onSuccess={() => setOpen(false)}>
            <input type="hidden" name="id" value={date?.id ?? ""} />
            <FormField name="title" label="Title" required>
              <Input defaultValue={date?.title} maxLength={120} />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField name="kind" label="What it is" required>
                <Select defaultValue={date?.kind ?? "event"}>
                  {Object.entries(KINDS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="starts_at" label="Time">
                <Input type="time" defaultValue={date?.starts_at?.slice(0, 5)} />
              </FormField>
              <FormField name="starts_on" label="Day" required>
                <Input type="date" defaultValue={date?.starts_on ?? day} />
              </FormField>
              <FormField name="ends_on" label="Last day" hint="Only when it takes several days.">
                <Input
                  type="date"
                  defaultValue={date && date.ends_on > date.starts_on ? date.ends_on : undefined}
                />
              </FormField>
            </div>
            <FormField name="note" label="Note">
              <Textarea rows={2} defaultValue={date?.note ?? ""} maxLength={500} />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <SubmitButton>Save date</SubmitButton>
            </div>
          </ActionForm>
        ) : null}
        {date && edits ? (
          <ActionForm
            action={removeDate}
            aria-label="Remove date"
            className="border-t border-border-subtle pt-4"
            onSuccess={() => setOpen(false)}
          >
            <input type="hidden" name="id" value={date.id} />
            <SubmitButton variant="secondary" pendingLabel="Removing..." className="self-start">
              Remove this date
            </SubmitButton>
          </ActionForm>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
