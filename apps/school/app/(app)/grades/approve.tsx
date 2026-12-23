import type { CurrentMember } from "@corex/core/auth";
import { configNumber } from "@corex/core/settings";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date, todayIso } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { ArrowLeft, CircleAlert, TrendingDown, TrendingUp } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import {
  dayAgo,
  type GradeFlag,
  gradeFlags,
  type SheetStatus,
  sheetSummary,
} from "@/lib/grade-check";
import { gradeRow, loadGradeSheet } from "@/lib/grade-sheet";
import { getSettings } from "@/lib/org";
import type { SchoolDb } from "@/lib/supabase";
import { approvePeriod, lockPeriod, reopenPeriod } from "./actions";

export type WaitingSheet = {
  id: string;
  class: string;
  subject: string;
  teacher: string;
  period: { id: string; name: string };
  status: SheetStatus;
  submittedAt: string | null;
};

/**
 * The approver's desk: the sheets that wait on the left, the open one on the right. On
 * phones the list comes first and a sheet opens on its own.
 */
export async function ApproveSheets({
  db,
  member,
  termId,
  waiting,
  open,
  chosen,
  publishes,
}: {
  db: SchoolDb;
  member: CurrentMember;
  termId: string;
  waiting: WaitingSheet[];
  open: WaitingSheet | undefined;
  /** The member opened this sheet, so phones show it instead of the list. */
  chosen: boolean;
  /** Approving publishes at once (the Principal's rule). */
  publishes: boolean;
}) {
  const { timezone } = await getSettings();
  const today = todayIso(timezone);
  return (
    <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <nav
        aria-label="Grade sheets to approve"
        className={cn(
          "lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:p-1",
          chosen && "max-lg:hidden",
        )}
      >
        <ul className="flex flex-col gap-2.5">
          {waiting.map((w) => {
            const active = w === open;
            return (
              <li key={`${w.id} ${w.period.id}`}>
                <Link
                  href={`/grades?sheet=${w.id}&period=${w.period.id}`}
                  aria-current={active ? "true" : undefined}
                  className={cn(
                    "flex min-h-11 flex-col gap-0.5 rounded-xl border bg-background px-4 py-3 transition-colors duration-150 hover:border-primary",
                    active ? "border-border lg:border-primary lg:bg-tint" : "border-border",
                  )}
                >
                  <span className="font-semibold text-ink">
                    {w.class}, {w.subject}
                  </span>
                  <span className="text-sm text-ink-soft">
                    {w.teacher}.{" "}
                    {w.submittedAt
                      ? dayAgo(
                          todayIso(timezone, new Date(w.submittedAt)),
                          today,
                          date(w.submittedAt, timezone),
                        )
                      : w.period.name}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {open ? (
        <div className={cn("min-w-0", !chosen && "max-lg:hidden")}>
          <Link
            href="/grades"
            className="mb-2 inline-flex min-h-11 items-center gap-2 font-semibold text-primary lg:hidden"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            All {waiting.length} sheets
          </Link>
          <OpenSheet
            key={`${open.id} ${open.period.id}`}
            db={db}
            member={member}
            termId={termId}
            sheet={open}
            publishes={publishes}
          />
        </div>
      ) : null}
    </div>
  );
}

const FLAG: Record<GradeFlag["kind"], { variant: "warning" | "danger"; icon: React.ReactNode }> = {
  down: { variant: "warning", icon: <TrendingDown /> },
  up: { variant: "warning", icon: <TrendingUp /> },
  below: { variant: "danger", icon: <CircleAlert /> },
};

export function Flags({ flags }: { flags: GradeFlag[] }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {flags.map((f) => (
        <Badge key={f.text} variant={FLAG[f.kind].variant} className="[&_svg]:size-3.5">
          <span aria-hidden="true">{FLAG[f.kind].icon}</span>
          {f.text}
        </Badge>
      ))}
    </span>
  );
}

const whole = (n: number | null | undefined) =>
  n === null || n === undefined ? "-" : String(Math.round(n * 100) / 100);
const oneDecimal = (n: number | null) => (n === null ? "-" : n.toFixed(1));

async function OpenSheet({
  db,
  member,
  termId,
  sheet,
  publishes,
}: {
  db: SchoolDb;
  member: CurrentMember;
  termId: string;
  sheet: WaitingSheet;
  publishes: boolean;
}) {
  const [data, settings] = await Promise.all([loadGradeSheet(db, sheet.id, termId), getSettings()]);
  if (!data) return null;
  const passMark = configNumber(settings, "pass_mark", 70);
  const at = data.periods.findIndex((p) => p.id === sheet.period.id);
  const earlier = data.periods.slice(0, at);
  const before = earlier[earlier.length - 1];
  const list = data.students(sheet.period.id).map((s) => {
    const row = gradeRow(s, sheet.period.id, before?.id);
    return { ...s, row, flags: gradeFlags(row, passMark) };
  });
  const sum = sheetSummary(
    list.map((s) => s.row),
    passMark,
  );
  const own = data.teacherId === member.userId;
  const name = `${sheet.class}, ${sheet.subject}`;
  const fields = {
    section_subject_id: sheet.id,
    marking_period_id: sheet.period.id,
    queue: "yes",
  };
  const figures: [string, string][] = [
    ["Class average", oneDecimal(sum.average)],
    ...(before
      ? [[`${before.name} average`, oneDecimal(sum.averageBefore)] as [string, string]]
      : []),
    [`Below ${passMark}`, `${sum.below} ${sum.below === 1 ? "student" : "students"}`],
    ["Large changes", `${sum.changed} ${sum.changed === 1 ? "student" : "students"}`],
  ];
  return (
    <section
      aria-labelledby="sheet-title"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-background p-4 md:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="sheet-title" className="font-display text-xl font-bold">
            {name}
          </h2>
          <p className="text-[15px] text-muted">
            {sheet.period.name}, {sheet.teacher}, {list.length} students
          </p>
        </div>
        <ul aria-label="Steps" className="flex flex-wrap gap-1.5">
          <li>
            <StatusBadge status="present" label="Teacher submitted" />
          </li>
          <li>
            {sheet.status === "approved" ? (
              <StatusBadge status="present" label="Approved" />
            ) : (
              <StatusBadge status="submitted" label="Your approval" />
            )}
          </li>
          <li>
            <StatusBadge status="not started" label="Families see it" />
          </li>
        </ul>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-xl bg-surface px-4 py-3 sm:flex sm:flex-wrap sm:gap-x-8">
        {figures.map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="font-display text-xl font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {sum.missing > 0 ? (
        <Alert tone="warning">
          {sum.missing} {sum.missing === 1 ? "student has" : "students have"} no grade in this
          sheet.
        </Alert>
      ) : null}
      <TableScroll label={`${name}, ${sheet.period.name}`}>
        <Table>
          <thead>
            <tr>
              <Th>Student</Th>
              {earlier.map((p) => (
                <Th key={p.id} className={cn("text-right", p.id !== before?.id && "max-sm:hidden")}>
                  {p.name}
                </Th>
              ))}
              <Th className="text-right">{sheet.period.name}</Th>
              <Th className="max-sm:hidden">Look at this</Th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <Td>
                  <span className="font-semibold">{s.name}</span>
                  {s.flags.length > 0 ? (
                    <span className="mt-1 block sm:hidden">
                      <Flags flags={s.flags} />
                    </span>
                  ) : null}
                </Td>
                {earlier.map((p) => (
                  <Td
                    key={p.id}
                    className={cn(
                      "text-right tabular-nums",
                      p.id !== before?.id && "max-sm:hidden",
                    )}
                  >
                    {whole(s.grades.get(p.id))}
                  </Td>
                ))}
                <Td className="text-right text-base font-bold tabular-nums">
                  {whole(s.row.grade)}
                </Td>
                <Td className="max-sm:hidden">
                  <Flags flags={s.flags} />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
      {own && sheet.status === "submitted" ? (
        <Alert tone="info">You teach this subject, so someone else must approve its grades.</Alert>
      ) : (
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 -mb-4 flex flex-wrap justify-end gap-2 rounded-b-2xl border-t border-border bg-background px-4 py-3 md:bottom-0 md:-mx-5 md:-mb-5 md:px-5 max-sm:[&>button]:flex-1">
          <Link
            href={`/grades/subject/${sheet.id}?period=${sheet.period.id}`}
            className={buttonVariants({ variant: "ghost", className: "mr-auto max-sm:hidden" })}
          >
            Open the full sheet
          </Link>
          <ConfirmAction
            action={reopenPeriod}
            fields={fields}
            triggerLabel="Send back"
            triggerSize="md"
            title={`Send ${name} back?`}
            description={`${sheet.teacher} can change the grades again and sees your reason at the top of the sheet.`}
            confirmLabel="Send back"
            reasonLabel="What should be checked?"
            variant="primary"
          />
          {sheet.status === "approved" ? (
            <ConfirmAction
              action={lockPeriod}
              fields={fields}
              triggerLabel="Publish"
              triggerVariant="accent"
              triggerSize="md"
              title={`Publish ${name}?`}
              description="Families see the grades at once, and they appear on report cards."
              confirmLabel="Publish"
              variant="primary"
            />
          ) : (
            <ConfirmAction
              action={approvePeriod}
              fields={fields}
              triggerLabel={publishes ? "Approve and publish" : "Approve"}
              triggerVariant="accent"
              triggerSize="md"
              title={`Approve ${name}?`}
              description={
                publishes
                  ? "Families see the grades at once, and they appear on report cards."
                  : "You can then publish them to families."
              }
              confirmLabel="Approve"
              variant="primary"
            />
          )}
        </div>
      )}
    </section>
  );
}
