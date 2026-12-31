import { rows } from "@corex/product/queries";
import Link from "next/link";
import { setAccountantApproves } from "@/app/(app)/paying/actions";
import { ConfirmAction } from "@/components/action-form";
import { CARD } from "@/components/card";
import { State } from "@/components/state";
import { getSession, memberHas } from "@/lib/session";
import { words } from "@/words";

const W = words.paying.setup;

/** Who may agree to payment runs and large expenses, and the rule for a business with one person. */
export async function SecondPerson() {
  const { supabase, member } = await getSession();
  const rules = await supabase
    .from("business")
    .select("accountant_approves, one_person")
    .maybeSingle()
    .then(rows);
  const allowed = rules?.accountant_approves ?? false;
  return (
    <>
      <section className={`${CARD} p-4 sm:p-6`} aria-labelledby="accountants">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h2 id="accountants" className="font-display text-[19px] font-bold">
            {W.accountant}
          </h2>
          <State look={allowed ? "done" : "quiet"}>{allowed ? W.allowed : W.notAllowed}</State>
        </div>
        <p className="mt-1 text-muted">{W.accountantAbout}</p>
        {memberHas(member, ["owner"]) ? (
          <div className="mt-3">
            <ConfirmAction
              action={setAccountantApproves}
              fields={{ on: allowed ? "no" : "yes" }}
              triggerLabel={allowed ? W.disallow : W.allow}
              title={allowed ? W.disallowAsk : W.allowAsk}
              description={W.accountantAbout}
              confirmLabel={allowed ? W.disallow : W.allow}
              variant="primary"
            />
          </div>
        ) : null}
      </section>
      <section className={`${CARD} p-4 sm:p-6`} aria-labelledby="one-person">
        <h2 id="one-person" className="font-display text-[19px] font-bold">
          {W.onePerson}
        </h2>
        <p className="mt-1 text-muted">{rules?.one_person ? W.onePersonOn : W.onePersonAbout}</p>
        <Link
          href="/settings/pay#alone"
          className="mt-1 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
        >
          {W.onePersonOpen}
        </Link>
      </section>
    </>
  );
}
