import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { ConfirmAction, FormField } from "@/components/action-form";
import { CARD } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { NothingYet } from "@/components/selling/list";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { CountryRules, CountryStartForm } from "@/components/taxes/country";
import { ReturnSetup } from "@/components/taxes/return-setup";
import { getBusiness, getShow } from "@/lib/business";
import { demoInstance } from "@/lib/demo";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { loadCurrencies } from "@/lib/sale-form";
import { loadTaxes } from "@/lib/selling";
import type { Tax } from "@/lib/tax-rates";
import { loadTaxSetup } from "@/lib/taxes";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { saveDueRule, saveTax } from "../tax-actions";

const W = words.setup;
const T = W.taxes;
const X = words.taxes.setup;
export const metadata: Metadata = { title: T.title };

/** The first day a rate can have: it was always there. */
const ALWAYS = "1990-01-01";
/** What counts until somebody chooses something else. */
const FIRST = { from: "", when: "sent" };

export default async function TaxesPage() {
  const { supabase } = await requireRoles(MANAGER);
  const [taxes, show, settings, business, currencies, setup, rules, firstTax] = await Promise.all([
    loadTaxes(supabase),
    getShow(),
    getSettings(),
    getBusiness(),
    loadCurrencies(),
    loadTaxSetup(supabase),
    supabase
      .from("tax_due_rules")
      .select("valid_from, due_when")
      .order("valid_from", { ascending: false })
      .limit(20)
      .then(rows),
    supabase
      .from("tax_lines")
      .select("entry_date")
      .neq("tax_minor", 0)
      .is("return_id", null)
      .order("entry_date")
      .limit(1)
      .then(rows),
  ]);
  const today = todayIso(settings.timezone);
  const since = (tax: Tax) =>
    tax.rates.slice(0, 5).map((r) => {
      const name = r.name && r.name !== tax.name ? `${r.name} ` : "";
      return (
        <span key={r.from} className="block">
          {name}
          {r.from === ALWAYS
            ? T.always(show.figure(r.percent))
            : T.since(show.figure(r.percent), show.day(r.from))}
          {r.source ? <span className="block text-sm text-muted">{r.source}</span> : null}
        </span>
      );
    });
  const now = rules.find((r) => r.valid_from <= today)?.due_when ?? FIRST.when;
  const add = (
    <DialogForm action={saveTax} button={T.add} look="accent" title={T.add} about={X.about}>
      <input type="hidden" name="id" value={crypto.randomUUID()} />
      <FormField name="name" label={T.name} hint={T.nameHint} required>
        <Input maxLength={40} autoComplete="off" />
      </FormField>
      <FormField name="percent" label={T.percent} required>
        <Input inputMode="decimal" maxLength={10} autoComplete="off" />
      </FormField>
      <FormField name="claim" label={X.claim} hint={X.claimHint}>
        <Input inputMode="decimal" maxLength={6} autoComplete="off" defaultValue="100" />
      </FormField>
      <FormField name="source" label={X.source} hint={X.sourceHint}>
        <Input maxLength={300} autoComplete="off" />
      </FormField>
    </DialogForm>
  );
  return (
    <>
      <PageHeader
        title={T.title}
        description={X.about}
        back={{ href: "/settings", label: W.back }}
        actions={taxes.length > 0 ? add : null}
      />
      {demoInstance() ? (
        <Alert tone="info" className="mb-5">
          {W.demo}
        </Alert>
      ) : null}
      <div className="flex flex-col gap-7">
        {taxes.length === 0 ? (
          <>
            <CountryStartForm country={business.country} show={show} />
            <NothingYet title={T.none} about={T.noneAbout}>
              {add}
            </NothingYet>
          </>
        ) : (
          <TableScroll label={T.title}>
            <Table>
              <thead>
                <tr>
                  <Th>{T.name}</Th>
                  <Th className="@max-xl:hidden">{T.rates}</Th>
                  <Th className="@max-2xl:hidden">{X.claimColumn}</Th>
                  <Th className="@max-xl:hidden">{T.state}</Th>
                  <Th>
                    <span className="sr-only">{words.menu.more}</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {taxes.map((t) => (
                  <tr key={t.id}>
                    <Td>
                      <span className="font-semibold">{t.name}</span>
                      <span className="text-sm text-muted @xl:hidden">{since(t)}</span>
                    </Td>
                    <Td className="@max-xl:hidden">{since(t)}</Td>
                    <Td className="@max-2xl:hidden">{`${show.figure(t.claim)}%`}</Td>
                    <Td className="@max-xl:hidden">
                      <State look={t.active ? "done" : "quiet"}>
                        {t.active ? T.offered : T.notOffered}
                      </State>
                    </Td>
                    <Td>
                      <div className="flex flex-wrap justify-end gap-2 max-sm:flex-col max-sm:items-stretch">
                        <DialogForm
                          action={saveTax}
                          button={T.newRate}
                          small
                          title={T.newRateTitle(t.name)}
                          about={T.newRateAbout}
                        >
                          <input type="hidden" name="id" value={t.id} />
                          <input type="hidden" name="name" value={t.name} />
                          <input type="hidden" name="active" value={t.active ? "yes" : "no"} />
                          <FormField name="percent" label={T.percent} required>
                            <Input inputMode="decimal" maxLength={10} autoComplete="off" />
                          </FormField>
                          <FormField name="from" label={T.from} required>
                            <Input type="date" defaultValue={today} />
                          </FormField>
                          <FormField name="rate_name" label={X.rateName} hint={X.rateNameHint}>
                            <Input maxLength={40} autoComplete="off" />
                          </FormField>
                          <FormField name="source" label={X.source} hint={X.sourceHint}>
                            <Input maxLength={300} autoComplete="off" />
                          </FormField>
                        </DialogForm>
                        <DialogForm
                          action={saveTax}
                          button={X.change}
                          small
                          title={X.changeTitle(t.name)}
                          about={X.changeAbout}
                        >
                          <input type="hidden" name="id" value={t.id} />
                          <input type="hidden" name="active" value={t.active ? "yes" : "no"} />
                          <FormField name="name" label={T.name} required>
                            <Input maxLength={40} autoComplete="off" defaultValue={t.name} />
                          </FormField>
                          <FormField name="claim" label={X.claim} hint={X.claimHint}>
                            <Input
                              inputMode="decimal"
                              maxLength={6}
                              autoComplete="off"
                              defaultValue={show.figure(t.claim)}
                            />
                          </FormField>
                        </DialogForm>
                        <ConfirmAction
                          action={saveTax}
                          fields={{ id: t.id, name: t.name, active: t.active ? "no" : "yes" }}
                          triggerLabel={t.active ? T.stop : T.use}
                          title={t.active ? T.stopAsk(t.name) : T.use}
                          description={T.stopAbout}
                          confirmLabel={t.active ? T.stop : T.use}
                          variant="primary"
                        />
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
        )}
        <section aria-labelledby="when">
          <div className="mb-3 flex max-w-3xl flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="when" className="font-display text-[19px] font-bold">
                {X.when}
              </h2>
              <p className="mt-1 max-w-xl text-muted">{X.whenAbout}</p>
            </div>
            <DialogForm
              action={saveDueRule}
              button={X.whenChange}
              title={X.when}
              about={X.whenChangeAbout}
            >
              <FormField name="when" label={X.when} required>
                <Select defaultValue={now === "sent" ? "paid" : "sent"}>
                  {Object.entries(X.whens).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="from" label={X.whenFrom} required>
                <Input type="date" defaultValue={today} />
              </FormField>
            </DialogForm>
          </div>
          <ul className={`${CARD} max-w-3xl divide-y divide-border`}>
            {[...rules.map((r) => ({ from: r.valid_from, when: r.due_when })), FIRST].map((r) => (
              <li key={r.from} className="flex flex-wrap justify-between gap-x-4 px-4 py-3 sm:px-6">
                <span className="font-semibold">{X.whens[r.when as keyof typeof X.whens]}</span>
                <span className="text-muted">
                  {r.from ? T.sinceDay(show.day(r.from)) : X.always}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <ReturnSetup
          setup={setup}
          first={`${(firstTax[0]?.entry_date ?? business.books_start).slice(0, 7)}-01`}
          main={business.main_currency}
          currencies={[...new Set([...currencies, ...(setup ? [setup.currency] : [])])]}
          show={show}
        />
        <CountryRules country={business.country} show={show} />
      </div>
    </>
  );
}
