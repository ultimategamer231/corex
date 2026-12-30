// Where a supplier or an employee gets their money (FIN-49).
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { confirmPayee, removePayee, savePayee } from "@/app/(app)/paying/actions";
import { ConfirmAction, FormField } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { localDay } from "@/lib/bank/data";
import { getShow } from "@/lib/business";
import { partState } from "@/lib/parts";
import { loadPayees, type Payee } from "@/lib/paying";
import { MANAGER } from "@/lib/roles";
import { loadSellingSettings } from "@/lib/selling";
import { getSession, memberHas } from "@/lib/session";
import { words } from "@/words";

const D = words.paying.details;
export type PayeeOf = { contact: string } | { employee: string };

function PayeeFields({ who, now }: { who: PayeeOf; now?: Payee }) {
  return (
    <>
      <input type="hidden" name="id" value={crypto.randomUUID()} />
      {"contact" in who ? (
        <input type="hidden" name="contact" value={who.contact} />
      ) : (
        <input type="hidden" name="employee" value={who.employee} />
      )}
      <FormField name="kind" label={D.kind} required>
        <Select defaultValue={now?.kind ?? "bank"}>
          {Object.entries(D.kinds).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField name="company" label={D.company} required>
        <Input maxLength={80} autoComplete="off" defaultValue={now?.company} />
      </FormField>
      <FormField name="branch" label={D.branch}>
        <Input maxLength={60} autoComplete="off" defaultValue={now?.branch ?? ""} />
      </FormField>
      <FormField name="holder" label={D.holder} required>
        <Input maxLength={120} autoComplete="off" defaultValue={now?.holder} />
      </FormField>
      <FormField name="number" label={D.number} required>
        <Input maxLength={60} autoComplete="off" />
      </FormField>
    </>
  );
}

/** Confirming, by somebody else than who wrote it. */
export function ConfirmPayee({ d }: { d: { id: string; number: string } }) {
  return (
    <ConfirmAction
      action={confirmPayee}
      fields={{ id: d.id }}
      triggerLabel={
        <>
          {D.confirm}
          <span className="sr-only">: {d.number}</span>
        </>
      }
      triggerVariant="primary"
      variant="primary"
      title={D.confirmAsk(d.number)}
      description={D.confirmAbout}
      confirmLabel={D.confirm}
    />
  );
}

/** The card on the page of a supplier or employee. Nothing where paying is not in the package. */
export async function PayeeCard({ who, name }: { who: PayeeOf; name: string }) {
  const state = await partState("paying");
  if (state === "off") return null;
  const { supabase, member } = await getSession();
  const [list, { one_person: alone }, show] = await Promise.all([
    loadPayees(supabase, who),
    loadSellingSettings(supabase),
    getShow(),
  ]);
  const change = state === "on" && memberHas(member, MANAGER);
  const used = list.find((d) => d.state === "confirmed");
  if (list.length === 0 && !change) return null;
  const shown = await Promise.all(
    list.map(async (d) => ({ ...d, day: show.day(await localDay(d.created_at)) })),
  );
  return (
    <Card aria-labelledby="payee">
      <CardHead id="payee" title={D.card} line>
        {change ? (
          <DialogForm
            action={savePayee}
            button={used ? D.change : D.add}
            small
            title={used ? D.changeTitle(name) : D.add}
            about={used ? `${D.addAbout} ${D.addNote}` : D.addAbout}
          >
            <PayeeFields who={who} now={used} />
          </DialogForm>
        ) : null}
      </CardHead>
      {shown.length === 0 ? (
        <p className="px-4 py-5 text-muted sm:px-6">{D.none}</p>
      ) : (
        <ul className="divide-y divide-border">
          {shown.map((d) => {
            const waits = d.state === "waiting";
            const own = d.created_by === member.userId && !alone;
            return (
              <li key={d.id} className="flex flex-col gap-3 px-4 py-4 sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 break-words">
                    <p className="text-sm text-muted">
                      {[D.kinds[d.kind as keyof typeof D.kinds], d.company, d.branch]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                    <p className="font-display text-lg font-bold tabular-nums">{d.number}</p>
                    <p>{d.holder}</p>
                  </div>
                  <State look={waits ? "waits" : "done"}>{waits ? D.waits : D.used}</State>
                </div>
                {waits && d.created_name ? (
                  <p className="text-sm text-muted">
                    {own ? D.ownWork : D.wrote(d.created_name, d.day)}
                  </p>
                ) : null}
                {memberHas(member, MANAGER) ? (
                  <div className="flex flex-wrap gap-2.5">
                    {waits && !own ? <ConfirmPayee d={d} /> : null}
                    <ConfirmAction
                      action={removePayee}
                      fields={{ id: d.id }}
                      triggerLabel={
                        <>
                          {D.remove}
                          <span className="sr-only">: {d.number}</span>
                        </>
                      }
                      title={D.removeAsk(d.company)}
                      description={D.removeAbout}
                      confirmLabel={D.remove}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
