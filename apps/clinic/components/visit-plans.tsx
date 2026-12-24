import { Section } from "@corex/product/components/section";
import { money } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import Link from "next/link";
import { setSessionDone } from "@/app/(app)/plans/actions";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { PlanForm } from "@/components/plan-form";
import {
  doneCount,
  nextSession,
  type Plan,
  PLAN_STATUS,
  plainName,
  planSummary,
  planTotal,
} from "@/lib/plans";

/** The patient's running plans, with the session of today, and a new one from the doctor. */
export function VisitPlans({
  encounterId,
  plans,
  choices,
}: {
  encounterId: string;
  plans: Plan[];
  /** Empty when no plan can be made here. */
  choices: { id: string; name: string; price_minor: number; currency: string }[];
}) {
  return (
    <Section title="Treatment plan" id="plan">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5">
        {plans.length === 0 ? (
          <p className="text-muted">
            For care over several visits, such as physiotherapy or dental work.
          </p>
        ) : (
          <ul className="-my-3 flex flex-col divide-y divide-border">
            {plans.map((p) => {
              const state = PLAN_STATUS[p.status];
              const next =
                p.status === "accepted" && p.sent_at ? nextSession(p.plan_sessions) : null;
              const item = p.plan_items.find((i) => i.id === next?.item_id);
              const label = item
                ? `${plainName(item.description)}, ${next?.number} of ${item.quantity}`
                : "";
              return (
                <li key={p.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                        href={`/plans/${p.id}`}
                      >
                        {planSummary(p.plan_items)}
                      </Link>
                      <p className="text-sm text-muted">
                        {money(planTotal(p.plan_items), p.currency)}
                        {p.plan_sessions.length
                          ? `, ${doneCount(p.plan_sessions)} of ${p.plan_sessions.length} sessions done`
                          : ""}
                      </p>
                    </div>
                    <Badge variant={state?.variant}>{state?.label}</Badge>
                  </div>
                  {next ? (
                    <ActionForm action={setSessionDone}>
                      <input type="hidden" name="id" value={next.id} />
                      <input type="hidden" name="done" value="true" />
                      <div className="flex flex-wrap items-center gap-3">
                        <SubmitButton size="sm">
                          Mark as done<span className="sr-only">: {label}</span>
                        </SubmitButton>
                        <span className="text-sm text-ink-soft">{label}</span>
                      </div>
                    </ActionForm>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {choices.length ? (
          <details className="border-t border-border pt-2">
            <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
              Make a plan
            </summary>
            <PlanForm encounterId={encounterId} choices={choices} />
          </details>
        ) : null}
      </div>
    </Section>
  );
}
