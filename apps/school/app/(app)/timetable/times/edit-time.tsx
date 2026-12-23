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
import { useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import type { LessonTime } from "@/lib/timetable";
import { saveTime } from "../actions";

export function EditTime({ time }: { time: LessonTime }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          Edit<span className="sr-only"> {time.name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">{time.name}</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">
          The lessons at this time move with it, in every class.
        </DialogDescription>
        <ActionForm action={saveTime} aria-label="Lesson time" onSuccess={() => setOpen(false)}>
          <input type="hidden" name="id" value={time.id} />
          <FormField name="name" label="Name" required>
            <Input defaultValue={time.name} maxLength={40} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField name="starts_at" label="Starts" required>
              <Input type="time" defaultValue={time.starts_at.slice(0, 5)} />
            </FormField>
            <FormField name="ends_at" label="Ends" required>
              <Input type="time" defaultValue={time.ends_at.slice(0, 5)} />
            </FormField>
          </div>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              name="is_break"
              value="yes"
              defaultChecked={time.is_break}
              className="size-5"
            />
            Break, no lessons
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>Save time</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
