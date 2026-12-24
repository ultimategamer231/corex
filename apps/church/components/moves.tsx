import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants, type ButtonProps } from "@corex/ui/components/button";
import { Select } from "@corex/ui/components/select";
import { ArrowLeftRight, Check, Clock } from "lucide-react";
import Link from "next/link";
import { answerMove, askMove, cancelMove } from "@/app/(app)/branch-actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { MemberPicker } from "@/components/member-picker";
import { Tick } from "@/components/tick";
import type { Branch } from "@/lib/branches";
import type { Move } from "@/lib/moves";

/** Asks another branch to receive somebody: a chosen member, or one to look for. */
export function MoveDialog({
  member,
  to,
  trigger,
  size,
}: {
  member?: { id: string; firstName: string; hasFamily: boolean };
  /** The branches they can go to. */
  to: Branch[];
  trigger: string;
  size?: ButtonProps["size"];
}) {
  return (
    <FormDialog
      trigger={
        <>
          <ArrowLeftRight aria-hidden="true" />
          {trigger}
        </>
      }
      size={size}
      title={member ? `Move ${member.firstName} to another branch` : "Move a member"}
      description="The other branch accepts first. Attendance and certificates go along. Departments end, and what they gave stays with the branch that received it."
      action={askMove}
      submit="Ask the other branch"
    >
      {member ? (
        <input type="hidden" name="member" value={member.id} />
      ) : (
        <MemberPicker name="member" label="Member" />
      )}
      <FormField name="to" label="Moves to" required>
        <Select defaultValue="">
          <option value="">Choose</option>
          {to.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      </FormField>
      {member?.hasFamily === false ? null : (
        <Tick name="family" label="Their family in this branch goes along" />
      )}
    </FormDialog>
  );
}

/** One move in a list, with what this person can do about it. */
export function MoveRow({ move }: { move: Move }) {
  const { name } = move;
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-56">
        {move.can_open ? (
          <Link
            href={`/members/${move.member_id}`}
            className="-my-2.5 inline-flex min-h-11 items-center py-2.5 font-semibold break-words text-primary underline-offset-4 hover:underline"
          >
            {name}
          </Link>
        ) : (
          <p className="font-semibold break-words">{name}</p>
        )}
        <p className="text-[15px]">
          {move.from_name} to {move.to_name}
        </p>
        <p className="text-sm text-ink-soft">
          {move.number}, asked {date(move.asked_on)}
          {move.asked_by ? ` by ${move.asked_by}` : ""}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {move.can_answer ? (
          <>
            <ConfirmAction
              action={answerMove}
              fields={{ move: move.id, accept: "yes" }}
              triggerLabel={
                <>
                  Accept<span className="sr-only"> {name}</span>
                </>
              }
              triggerVariant="primary"
              title={`Accept ${name}?`}
              description={`From today they belong to ${move.to_name}. Their departments in ${move.from_name} end.`}
              confirmLabel="Accept"
              variant="primary"
            />
            <ConfirmAction
              action={answerMove}
              fields={{ move: move.id, accept: "no" }}
              triggerLabel={
                <>
                  Refuse<span className="sr-only"> {name}</span>
                </>
              }
              title={`Refuse ${name}?`}
              description={`They stay in ${move.from_name}, which can ask again.`}
              confirmLabel="Refuse"
            />
          </>
        ) : null}
        {move.can_cancel && !move.can_answer ? <TakeBack move={move} /> : null}
        {move.status === "waiting" && !move.can_answer ? (
          <WaitingFor branch={move.to_name} />
        ) : null}
        {move.status === "accepted" ? (
          <Badge variant="brand">
            <Check aria-hidden="true" className="size-3.5" />
            Moved {date(move.answered_on)}
          </Badge>
        ) : null}
        {move.status === "refused" ? <Badge>Refused {date(move.answered_on)}</Badge> : null}
        {move.status === "cancelled" ? <Badge>Taken back</Badge> : null}
      </div>
    </li>
  );
}

export function WaitingFor({ branch }: { branch: string }) {
  return (
    <Badge variant="warning" className="whitespace-normal">
      <Clock aria-hidden="true" className="size-3.5 shrink-0" />
      {branch} to accept
    </Badge>
  );
}

export function TakeBack({ move }: { move: Pick<Move, "id" | "name" | "to_name"> }) {
  return (
    <ConfirmAction
      action={cancelMove}
      fields={{ move: move.id }}
      triggerLabel={
        <>
          Take back<span className="sr-only"> the move of {move.name}</span>
        </>
      }
      triggerVariant="ghost"
      title={`Take back the move of ${move.name}?`}
      description={`${move.to_name} is no longer asked. Nothing changes for ${move.name}.`}
      confirmLabel="Take back"
    />
  );
}

export function AllMovesLink() {
  return (
    <Link href="/members/moves" className={buttonVariants({ variant: "secondary", size: "sm" })}>
      See all moves
    </Link>
  );
}
