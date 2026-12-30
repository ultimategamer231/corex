import { rows } from "@corex/product/queries";
import { Input } from "@corex/ui/components/input";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  connectCompany,
  disconnectCompany,
  setAccountantApproves,
} from "@/app/(app)/paying/actions";
import { ConfirmAction, FormField } from "@/components/action-form";
import { Card, CardHead, CARD } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { FormatDialog } from "@/components/paying/format-form";
import { DemoNote } from "@/components/settings/demo-note";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { loadAccounts } from "@/lib/finance";
import { partState } from "@/lib/parts";
import { payCompanies } from "@/lib/pay/company";
import { USUAL_FORMAT } from "@/lib/pay/format";
import { loadPayFormat } from "@/lib/paying";
import { MANAGER, OWNER } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const P = words.paying;
const W = P.setup;
export const metadata: Metadata = { title: W.title };

/** Who may approve payment runs, and the file each bank wants. */
export default async function PayingSettingsPage() {
  const { supabase, member } = await requireRoles(MANAGER);
  if ((await partState("paying")) === "off") notFound();
  const [rules, accounts, connections] = await Promise.all([
    supabase.from("business").select("accountant_approves, one_person").maybeSingle().then(rows),
    loadAccounts(supabase),
    supabase.from("payment_connections").select("account_id, company").eq("state", "on").then(rows),
  ]);
  const places = accounts.filter(
    (a) => a.active && (a.type === "bank" || a.type === "mobile_money"),
  );
  const formats = await Promise.all(places.map((a) => loadPayFormat(supabase, a.id)));
  const companies = payCompanies();
  const manager = memberHas(member, OWNER);
  const allowed = rules?.accountant_approves ?? false;
  const alone = rules?.one_person ?? false;
  return (
    <>
      <PageHeader
        title={P.title}
        description={W.about}
        back={{ href: "/settings", label: words.setup.back }}
      />
      <DemoNote />
      <div className="flex max-w-3xl flex-col gap-5">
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
          <p className="mt-1 text-muted">{alone ? W.onePersonOn : W.onePersonAbout}</p>
          <Link
            href="/settings/pay#alone"
            className="mt-1 inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
          >
            {W.onePersonOpen}
          </Link>
        </section>
        <Card aria-labelledby="files">
          <CardHead id="files" title={W.file} line />
          <p className="px-4 pt-4 text-muted sm:px-6">{W.fileAbout}</p>
          {places.length === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{P.noAccount}</p>
          ) : (
            <ul className="divide-y divide-border">
              {places.map((a, i) => {
                const format = formats[i] ?? USUAL_FORMAT;
                const connected = connections.some((c) => c.account_id === a.id);
                return (
                  <li
                    key={a.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6"
                  >
                    <div className="min-w-0 flex-1 basis-60">
                      <p className="font-semibold break-words">{a.name}</p>
                      <p className="text-sm text-muted">
                        {`${W.kinds[format.kind]}: ${format.columns.map((c) => c.title || W.fields[c.field]).join(", ")}`}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      <FormatDialog account={{ id: a.id, name: a.name }} format={format} />
                      {manager && connected ? (
                        <ConfirmAction
                          action={disconnectCompany}
                          fields={{ account: a.id }}
                          triggerLabel={W.disconnect}
                          title={W.disconnectAsk}
                          description={W.disconnectAbout}
                          confirmLabel={W.disconnect}
                        />
                      ) : manager ? (
                        companies.map((c) => (
                          <DialogForm
                            key={c.id}
                            action={connectCompany}
                            button={W.connect(c.name)}
                            small
                            title={W.connect(c.name)}
                            about={P.sendAbout}
                          >
                            <input type="hidden" name="account" value={a.id} />
                            <input type="hidden" name="company" value={c.id} />
                            <FormField name="key" label={W.key} hint={W.keyHint} required>
                              <Input type="password" autoComplete="off" maxLength={500} />
                            </FormField>
                          </DialogForm>
                        ))
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
