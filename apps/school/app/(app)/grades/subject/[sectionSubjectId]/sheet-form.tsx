"use client";

import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Input } from "@corex/ui/components/input";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { useState } from "react";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { SaveBar } from "@/components/register";
import { formatScore } from "@/lib/averages";
import { gradeFlags } from "@/lib/grade-check";
import { saveHsScores, submitPeriod } from "../../actions";

export type SheetFormStudent = {
  id: string;
  name: string;
  number: string;
  /** The saved grade's row, or a new id, so a repeated save never doubles. */
  gradeId: string;
  saved: number | null;
  before: number | null;
  average: number | null;
};

/**
 * One class subject in one marking period. The bar at the bottom shows one step at a
 * time: save what was typed, then submit what is saved.
 */
export function SheetForm({
  fields,
  period,
  before,
  approver,
  passMark,
  canEdit,
  canSubmit,
  again,
  students,
}: {
  fields: { section_subject_id: string; marking_period_id: string };
  period: string;
  /** Name of the period before this one. */
  before?: string;
  /** Who approves: "Principal". */
  approver: string;
  passMark: number;
  canEdit: boolean;
  canSubmit: boolean;
  /** The sheet was sent back once. */
  again: boolean;
  students: SheetFormStudent[];
}) {
  // What was typed since the last save, by student.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const saved = (s: SheetFormStudent) => (s.saved === null ? "" : String(s.saved));
  const changed = students.filter((s) => (typed[s.id] ?? saved(s)) !== saved(s));
  const missing = students.filter((s) => s.saved === null).length;
  const started = missing < students.length;
  const submit = again ? "Submit again" : "Submit";
  return (
    <div className="flex flex-col gap-4">
      <ActionForm
        action={saveHsScores}
        aria-label="Grade sheet"
        resetOnSuccess={false}
        offline="hs_scores"
        onSuccess={() => setTyped({})}
      >
        <input type="hidden" name="section_subject_id" value={fields.section_subject_id} />
        <input type="hidden" name="marking_period_id" value={fields.marking_period_id} />
        <TableScroll label="Grade sheet">
          <Table>
            <thead>
              <tr>
                <Th>Student</Th>
                {before ? <Th className="text-right max-sm:px-2">{before}</Th> : null}
                <Th className={canEdit ? undefined : "text-right"}>{period}</Th>
                <Th className="text-right max-md:hidden">Semester average so far</Th>
              </tr>
            </thead>
            <tbody>
              {students.map((s) => {
                const value = typed[s.id] ?? saved(s);
                const grade = value.trim() === "" ? null : Number(value);
                const flags = gradeFlags(
                  { grade: Number.isFinite(grade) ? grade : null, before: s.before },
                  passMark,
                );
                const change = flags.find((f) => f.kind !== "below");
                return (
                  <tr key={s.id}>
                    <Td>
                      <span className="font-semibold">{s.name}</span>
                      <p className="text-sm text-muted max-sm:hidden">{s.number}</p>
                    </Td>
                    {before ? (
                      <Td className="text-right text-muted tabular-nums max-sm:px-2">
                        {s.before ?? "-"}
                      </Td>
                    ) : null}
                    <Td className={canEdit ? "max-sm:pl-2" : "text-right"}>
                      {canEdit ? (
                        <>
                          <input type="hidden" name={`sid_${s.id}`} value={s.gradeId} />
                          <input type="hidden" name={`old_${s.id}`} value={saved(s)} />
                          <Input
                            name={`score_${s.id}`}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={100}
                            step="0.01"
                            value={value}
                            onChange={(e) =>
                              setTyped((all) => ({ ...all, [s.id]: e.target.value }))
                            }
                            aria-label={`${period} grade for ${s.name}`}
                            aria-describedby={change ? `change-${s.id}` : undefined}
                            className={cn(
                              "w-20 [appearance:textfield] text-center font-semibold tabular-nums sm:w-24 [&::-webkit-inner-spin-button]:appearance-none",
                              change && "border-warning bg-warning-subtle",
                            )}
                          />
                        </>
                      ) : (
                        <span className="font-bold tabular-nums">{s.saved ?? "-"}</span>
                      )}
                      {change ? (
                        <span
                          id={`change-${s.id}`}
                          className="mt-1 block text-[13px] font-semibold text-warning"
                        >
                          {change.text}
                        </span>
                      ) : null}
                    </Td>
                    <Td className="text-right tabular-nums max-md:hidden">
                      {formatScore(s.average)}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
        {canEdit && (changed.length > 0 || !started || !canSubmit) ? (
          <SaveBar note="No internet? Save anyway. New grades send themselves when you are back online.">
            <SubmitButton
              variant="accent"
              className="max-md:w-full"
              disabled={changed.length === 0}
            >
              Save grades
            </SubmitButton>
          </SaveBar>
        ) : null}
      </ActionForm>
      {canSubmit && started && changed.length === 0 ? (
        <SaveBar>
          <span className="contents max-md:[&>button]:w-full">
            <ConfirmAction
              action={submitPeriod}
              fields={fields}
              triggerLabel={submit}
              triggerVariant="accent"
              triggerSize="md"
              title={`Submit ${period} grades?`}
              description={`${
                missing > 0
                  ? `${missing} ${missing === 1 ? "student has" : "students have"} no grade yet. `
                  : ""
              }The ${approver} checks and approves them. You cannot change them after that unless they are sent back.`}
              confirmLabel="Submit grades"
              variant="primary"
            />
          </span>
        </SaveBar>
      ) : null}
    </div>
  );
}
