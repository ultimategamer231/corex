"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Initials } from "@corex/ui/components/initials";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { CheckCheck, WifiOff } from "lucide-react";
import { useState } from "react";
import { correctAttendance, recordAttendance } from "@/app/(app)/attendance/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import {
  countMarks,
  type Mark,
  MARK_LABEL,
  MARK_LETTER,
  type MarkCounts,
  MARKS,
} from "@/lib/attendance";

/** The color of a mark when it is chosen. */
const CHOSEN: Record<Mark, string> = {
  present: "peer-checked:border-primary peer-checked:bg-primary",
  late: "peer-checked:border-warning peer-checked:bg-warning",
  absent: "peer-checked:border-danger peer-checked:bg-danger",
  excused: "peer-checked:border-info peer-checked:bg-info",
};
const SOLID: Record<Mark, string> = {
  present: "bg-primary",
  late: "bg-warning",
  absent: "bg-danger",
  excused: "bg-info",
};

/** How many are present, late, absent and excused; also explains the letters. */
export function MarkTiles({ counts }: { counts: MarkCounts }) {
  return (
    <ul aria-label="Totals" className="grid grid-cols-4 gap-2 md:gap-3">
      {MARKS.map((m) => (
        <li
          key={m}
          className="flex items-center gap-3 rounded-xl border border-border bg-background px-3 py-2.5 max-md:flex-col max-md:gap-1 max-md:px-1 md:px-4 md:py-3.5"
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex size-7 shrink-0 items-center justify-center rounded-lg text-sm font-bold text-white md:size-8",
              SOLID[m],
            )}
          >
            {MARK_LETTER[m]}
          </span>
          <span className="flex flex-col max-md:items-center">
            <span className="font-display text-xl leading-tight font-bold tabular-nums">
              {counts[m]}
            </span>
            <span className="text-[13px] text-muted md:text-sm">{MARK_LABEL[m]}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The class in two columns on wide screens, down the first and then the second. */
export function ClassList({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-background px-3 md:px-5">
      <ul className="lg:columns-2 lg:gap-8">{children}</ul>
    </div>
  );
}

const ROW =
  "flex break-inside-avoid items-center justify-between gap-2 border-b border-border-subtle py-2";

/**
 * Attendance of one class on one day. Everyone starts as present, so only the others need
 * a tap. Works without a connection (lib/offline-forms.ts).
 */
export function RegisterForm({
  classId,
  day,
  students,
  recorded,
}: {
  classId: string;
  day: string;
  /** Students without a mark that day; `recordId` keeps a repeated save from doubling. */
  students: { id: string; name: string; recordId: string }[];
  /** Marks that are saved already. */
  recorded: MarkCounts;
}) {
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const open = countMarks(students.map((s) => marks[s.id] ?? "present"));
  const counts = countMarks([]);
  for (const m of MARKS) counts[m] = open[m] + recorded[m];
  return (
    <ActionForm
      action={recordAttendance}
      aria-label="Class register"
      resetOnSuccess={false}
      offline="attendance"
    >
      <MarkTiles counts={counts} />
      {students.length > 0 ? (
        <>
          <input type="hidden" name="class_id" value={classId} />
          <input type="hidden" name="class_ref_type" value="section" />
          <input type="hidden" name="date" value={day} />
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted">Everyone starts as present. Tap the others.</p>
            <Button variant="secondary" size="sm" className="shrink-0" onClick={() => setMarks({})}>
              <CheckCheck aria-hidden="true" />
              Mark all present
            </Button>
          </div>
          <ClassList>
            {students.map((s) => (
              <li key={s.id} className={ROW}>
                <input type="hidden" name={`id_${s.id}`} value={s.recordId} />
                <span className="flex min-w-0 items-center gap-3">
                  <Initials name={s.name} className="max-md:hidden" />
                  <span className="min-w-0 font-semibold">{s.name}</span>
                </span>
                <fieldset className="flex shrink-0 gap-1">
                  <legend className="sr-only">{s.name}</legend>
                  {MARKS.map((m) => (
                    <label key={m} className="relative size-11 cursor-pointer">
                      <input
                        type="radio"
                        name={`status_${s.id}`}
                        value={m}
                        checked={(marks[s.id] ?? "present") === m}
                        onChange={() => setMarks((all) => ({ ...all, [s.id]: m }))}
                        aria-label={`${MARK_LABEL[m]}, ${s.name}`}
                        className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                      />
                      <span
                        aria-hidden="true"
                        className={cn(
                          "pointer-events-none flex size-full items-center justify-center rounded-[10px] border border-border text-[15px] font-bold text-ink-soft transition-colors duration-150",
                          "peer-checked:text-white peer-hover:border-border-strong",
                          "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                          CHOSEN[m],
                        )}
                      >
                        {MARK_LETTER[m]}
                      </span>
                    </label>
                  ))}
                </fieldset>
              </li>
            ))}
          </ClassList>
          <SaveBar note="No internet? Save anyway. It sends itself when you are back online.">
            <SubmitButton variant="accent" className="max-md:w-full">
              Save attendance
            </SubmitButton>
          </SaveBar>
        </>
      ) : null}
    </ActionForm>
  );
}

/** The main button of a long sheet; on phones it stays above the menu. */
export function SaveBar({ note, children }: { note?: string; children: React.ReactNode }) {
  return (
    <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 -mx-4 flex items-center justify-between gap-4 border-t border-border bg-background px-4 py-3 md:static md:mx-0 md:rounded-2xl md:border-0 md:bg-tint md:px-5">
      {note ? (
        <p className="hidden items-center gap-2.5 text-[15px] text-primary-dark md:flex">
          <WifiOff aria-hidden="true" className="size-5 shrink-0" />
          {note}
        </p>
      ) : (
        <span className="hidden md:block" />
      )}
      <div className="flex gap-2 max-md:w-full">{children}</div>
    </div>
  );
}

/** Changes a saved mark, with a reason that stays in the activity log. */
export function CorrectMark({ id, name, status }: { id: string; name: string; status: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm">
          Correct<span className="sr-only"> {name}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">Correct {name}</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">
          The old mark and your reason stay in the activity log.
        </DialogDescription>
        <ActionForm
          action={correctAttendance}
          aria-label={`Correct attendance for ${name}`}
          onSuccess={() => setOpen(false)}
        >
          <input type="hidden" name="id" value={id} />
          <FormField name="status" label="New status" required>
            <Select defaultValue={status}>
              {MARKS.map((m) => (
                <option key={m} value={m}>
                  {MARK_LABEL[m]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField name="reason" label="Reason" required>
            <Textarea rows={2} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <SubmitButton>Save correction</SubmitButton>
          </div>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
