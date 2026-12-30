import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import { ConfirmAction } from "@/components/action-form";
import { CARD } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { NothingYet } from "@/components/selling/list";
import { DialogForm } from "@/components/settings/dialog-form";
import { PayFields } from "@/components/settings/pay-fields";
import { State } from "@/components/state";
import { demoInstance } from "@/lib/demo";
import { MANAGER, OWNER } from "@/lib/roles";
import { loadSellingSettings } from "@/lib/selling";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";
import { addPayDetail, confirmPayDetail, removePayDetail, setOnePerson } from "../selling-actions";

const W = words.setup;
const P = W.pay;
export const metadata: Metadata = { title: P.title };

export default async function PaySettingsPage() {
  const { supabase, member } = await requireRoles(MANAGER);
  const manager = memberHas(member, OWNER);
  const owner = memberHas(member, ["owner"]);
  const [details, { one_person: alone }] = await Promise.all([
    supabase
      .from("pay_details")
      .select("id, kind, company, holder, number, note, state, created_by")
      .in("state", ["waiting", "confirmed"])
      .order("created_at")
      .limit(50)
      .then(rows),
    loadSellingSettings(supabase),
  ]);
  const add = manager ? (
    <DialogForm action={addPayDetail} button={P.add} look="accent" title={P.add} about={P.about}>
      <PayFields id={crypto.randomUUID()} />
    </DialogForm>
  ) : null;
  return (
    <>
      <PageHeader
        title={P.title}
        description={P.about}
        back={{ href: "/settings", label: W.back }}
        actions={details.length > 0 ? add : null}
      />
      {demoInstance() ? (
        <Alert tone="info" className="mb-5">
          {W.demo}
        </Alert>
      ) : null}
      {details.length === 0 ? (
        <NothingYet title={P.none} about={P.noneAbout}>
          {add}
        </NothingYet>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {details.map((d) => {
            const waits = d.state === "waiting";
            const own = d.created_by === member.userId && !alone;
            return (
              <li key={d.id} className={`${CARD} flex flex-col gap-3 p-4 sm:p-5`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-muted">{P.kinds[d.kind as keyof typeof P.kinds]}</p>
                    <h2 className="text-lg font-semibold break-words">{d.company}</h2>
                  </div>
                  <State look={waits ? "waits" : "done"}>{waits ? P.waits : P.used}</State>
                </div>
                <div className="break-words">
                  <p className="font-display text-xl font-bold tabular-nums">{d.number}</p>
                  <p>{d.holder}</p>
                  {d.note ? <p className="text-muted">{d.note}</p> : null}
                </div>
                {waits && own ? <p className="text-sm text-muted">{P.ownWork}</p> : null}
                <div className="mt-auto flex flex-wrap gap-2.5">
                  {waits && !own ? (
                    <ConfirmAction
                      action={confirmPayDetail}
                      fields={{ id: d.id }}
                      triggerLabel={P.confirm}
                      triggerVariant="primary"
                      variant="primary"
                      title={P.confirmAsk(d.number)}
                      description={P.confirmAbout}
                      confirmLabel={P.confirm}
                    />
                  ) : null}
                  {manager && !waits ? (
                    <DialogForm
                      action={addPayDetail}
                      button={P.replace}
                      small
                      title={P.replaceTitle(d.company)}
                      about={P.replaceAbout}
                    >
                      <PayFields id={crypto.randomUUID()} replaces={d} />
                    </DialogForm>
                  ) : null}
                  {manager ? (
                    <ConfirmAction
                      action={removePayDetail}
                      fields={{ id: d.id }}
                      triggerLabel={P.remove}
                      title={P.removeAsk(d.company)}
                      description={P.removeAbout}
                      confirmLabel={P.remove}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {owner ? (
        <section aria-labelledby="alone" className={`${CARD} mt-6 max-w-3xl p-4 sm:p-6`}>
          <h2 id="alone" className="font-display text-[19px] font-bold">
            {P.onePerson}
          </h2>
          <p className="mt-1 mb-3 text-muted">{P.onePersonAbout}</p>
          <ConfirmAction
            action={setOnePerson}
            fields={{ on: alone ? "no" : "yes" }}
            triggerLabel={alone ? P.onePersonOff : P.onePersonOn}
            title={alone ? P.onePersonOff : P.onePersonAsk}
            description={alone ? P.about : P.onePersonAbout}
            confirmLabel={alone ? P.onePersonOff : P.onePersonOn}
            variant="primary"
          />
        </section>
      ) : null}
    </>
  );
}
