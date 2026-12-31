import { rows } from "@corex/product/queries";
import { Input } from "@corex/ui/components/input";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setExpenseLimit } from "@/app/(app)/transactions/actions";
import { ConfirmAction, FormField } from "@/components/action-form";
import { CARD } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { PartNote } from "@/components/part-note";
import { DemoNote } from "@/components/settings/demo-note";
import { DialogForm } from "@/components/settings/dialog-form";
import { SecondPerson } from "@/components/settings/second-person";
import { State } from "@/components/state";
import { forInput } from "@/lib/amounts";
import { getBusiness, getShow } from "@/lib/business";
import { partState } from "@/lib/parts";
import { MANAGER } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.approvals.setup;
export const metadata: Metadata = { title: W.title };

/** From which amount a second person has to agree, and who that may be (FIN-52). */
export default async function ApprovalSettingsPage() {
  const { supabase, member } = await requireRoles(MANAGER);
  const part = await partState("approvals");
  if (part === "off") notFound();
  const [rule, { main_currency, country }, show] = await Promise.all([
    supabase.from("business").select("expense_limit_minor").maybeSingle().then(rows),
    getBusiness(),
    getShow(),
  ]);
  const limit = rule?.expense_limit_minor ?? null;
  const owner = memberHas(member, ["owner"]);
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        back={{ href: "/settings", label: words.setup.back }}
      />
      <DemoNote />
      {part === "read" ? <PartNote part="approvals" /> : null}
      <div className="flex max-w-3xl flex-col gap-5">
        <section className={`${CARD} p-4 sm:p-6`} aria-labelledby="limit">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 id="limit" className="font-display text-[19px] font-bold">
              {W.limit}
            </h2>
            <State look={limit === null ? "quiet" : "done"}>
              {limit === null ? W.off : W.on(show.money(limit, main_currency))}
            </State>
          </div>
          <p className="mt-1 text-muted">{W.amountHint}</p>
          {owner ? (
            <div className="mt-3 flex flex-wrap gap-2.5">
              {part === "on" ? (
                <DialogForm
                  action={setExpenseLimit}
                  button={limit === null ? words.approvals.setLimit : W.change}
                  small
                  title={W.limit}
                  about={W.amountHint}
                >
                  <FormField name="amount" label={W.amount(main_currency)} required>
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      defaultValue={limit === null ? "" : forInput(limit, main_currency, country)}
                    />
                  </FormField>
                </DialogForm>
              ) : null}
              {limit === null ? null : (
                <ConfirmAction
                  action={setExpenseLimit}
                  fields={{ off: "yes" }}
                  triggerLabel={W.remove}
                  title={W.removeAsk}
                  description={W.removeAbout}
                  confirmLabel={W.remove}
                />
              )}
            </div>
          ) : (
            <p className="mt-2">{W.onlyOwner}</p>
          )}
        </section>
        <SecondPerson />
      </div>
    </>
  );
}
