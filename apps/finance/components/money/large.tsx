// Large expenses that wait for a second person (FIN-52): their state, the limit, and a note.
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import Link from "next/link";
import { State } from "@/components/state";
import { getBusiness, getShow } from "@/lib/business";
import { MANAGER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.approvals;
const LOOK = { waiting: "waits", approved: "done", declined: "wrong", withdrawn: "quiet" } as const;
export const link =
  "inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px]";

export function ExpenseState({ state }: { state: string }) {
  const known = state as keyof typeof LOOK;
  return <State look={LOOK[known]}>{W.states[known]}</State>;
}

/** From which amount somebody else has to agree. */
export async function LimitLine() {
  const { supabase, member } = await getSession();
  const [rule, { main_currency }, show] = await Promise.all([
    supabase.from("business").select("expense_limit_minor").maybeSingle().then(rows),
    getBusiness(),
    getShow(),
  ]);
  const limit = rule?.expense_limit_minor;
  return (
    <p className="flex flex-wrap items-center gap-x-4">
      {limit ? W.limitIs(show.money(limit, main_currency)) : W.noLimit}
      {memberHas(member, MANAGER) ? (
        <Link className={link} href="/settings/approvals">
          {limit ? W.setup.change : W.setLimit}
        </Link>
      ) : null}
    </p>
  );
}

/** Above the list of money: what this person has to answer, or asked for. */
export async function LargeNote() {
  const { supabase } = await getSession();
  const { count } = await supabase
    .from("expense_requests")
    .select("id", { count: "exact", head: true })
    .eq("state", "waiting");
  if (!count) return null;
  return (
    <Alert tone="info">
      <span className="flex flex-wrap items-center gap-x-4">
        {W.notice(count)}
        <Link className={link} href="/transactions/waiting">
          {W.see}
        </Link>
      </span>
    </Alert>
  );
}
