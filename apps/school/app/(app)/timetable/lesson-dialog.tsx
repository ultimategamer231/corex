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
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { Pencil, Plus, Printer } from "lucide-react";
import { useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import type { Lesson } from "@/lib/timetable";
import { removeLesson, saveLesson } from "./actions";

/** One place in the week while changing the timetable: a button that opens its lesson. */
export function LessonDialog({
  when,
  weekday,
  periodId,
  lesson,
  subjects,
}: {
  /** "Monday, 8:00 am" */
  when: string;
  weekday: number;
  periodId: string;
  lesson?: Lesson;
  subjects: { id: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={cn(
            "group flex min-h-13 w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-left transition-colors duration-150 hover:border-primary hover:bg-surface",
            lesson ? "border-border" : "border-dashed border-border-strong text-muted",
          )}
        >
          {lesson ? (
            <>
              <span>
                <span className="block font-semibold text-ink">{lesson.subject}</span>
                <span className="block text-[13px] text-muted">
                  {lesson.teacher ?? "No teacher"}
                </span>
              </span>
              <Pencil aria-hidden="true" className="size-4 shrink-0 text-primary" />
            </>
          ) : (
            <>
              Add
              <Plus aria-hidden="true" className="size-4 shrink-0" />
            </>
          )}
          <span className="sr-only">, {when}</span>
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">
          {lesson ? "Change lesson" : "Add a lesson"}
        </DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">{when}</DialogDescription>
        <ActionForm action={saveLesson} aria-label="Lesson" onSuccess={() => setOpen(false)}>
          <input type="hidden" name="id" value={lesson?.id ?? ""} />
          <input type="hidden" name="weekday" value={weekday} />
          <input type="hidden" name="school_period_id" value={periodId} />
          <FormField name="section_subject_id" label="Subject and teacher" required>
            <Select defaultValue={lesson?.section_subject_id ?? ""}>
              <option value="">Choose a subject</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField name="room" label="Room">
            <Input defaultValue={lesson?.room ?? ""} maxLength={40} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>Save lesson</SubmitButton>
          </div>
        </ActionForm>
        {lesson ? (
          <ActionForm
            action={removeLesson}
            aria-label="Remove lesson"
            className="border-t border-border-subtle pt-4"
            onSuccess={() => setOpen(false)}
          >
            <input type="hidden" name="id" value={lesson.id} />
            <SubmitButton variant="secondary" pendingLabel="Removing..." className="self-start">
              Remove this lesson
            </SubmitButton>
          </ActionForm>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function PrintButton() {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      Print
    </Button>
  );
}
