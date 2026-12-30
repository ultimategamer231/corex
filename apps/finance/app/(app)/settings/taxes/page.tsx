import { todayIso } from "@corex/product/format";
import { Alert } from "@corex/ui/components/alert";
import { Input } from "@corex/ui/components/input";
import type { Metadata } from "next";
import { ConfirmAction, FormField } from "@/components/action-form";
import { PageHeader } from "@/components/page-head";
import { NothingYet } from "@/components/selling/list";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { demoInstance } from "@/lib/demo";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { loadTaxes } from "@/lib/selling";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { saveTax } from "../selling-actions";

const W = words.setup;
const T = W.taxes;
export const metadata: Metadata = { title: T.title };

/** The first day a rate can have: it was always there. */
const ALWAYS = "1990-01-01";

export default async function TaxesPage() {
  const { supabase } = await requireRoles(MANAGER);
  const [taxes, show, settings] = await Promise.all([
    loadTaxes(supabase),
    getShow(),
    getSettings(),
  ]);
  const today = todayIso(settings.timezone);
  const since = (rates: { percent: string | number; from: string }[]) =>
    rates.slice(0, 5).map((r) => (
      <span key={r.from} className="block">
        {r.from === ALWAYS
          ? T.always(show.figure(r.percent))
          : T.since(show.figure(r.percent), show.day(r.from))}
      </span>
    ));
  const add = (
    <DialogForm action={saveTax} button={T.add} look="accent" title={T.add} about={T.about}>
      <input type="hidden" name="id" value={crypto.randomUUID()} />
      <FormField name="name" label={T.name} hint={T.nameHint} required>
        <Input maxLength={40} autoComplete="off" />
      </FormField>
      <FormField name="percent" label={T.percent} required>
        <Input inputMode="decimal" maxLength={10} autoComplete="off" />
      </FormField>
    </DialogForm>
  );
  return (
    <>
      <PageHeader
        title={T.title}
        description={T.about}
        back={{ href: "/settings", label: W.back }}
        actions={taxes.length > 0 ? add : null}
      />
      {demoInstance() ? (
        <Alert tone="info" className="mb-5">
          {W.demo}
        </Alert>
      ) : null}
      {taxes.length === 0 ? (
        <NothingYet title={T.none} about={T.noneAbout}>
          {add}
        </NothingYet>
      ) : (
        <TableScroll label={T.title}>
          <Table>
            <thead>
              <tr>
                <Th>{T.name}</Th>
                <Th className="max-sm:hidden">{T.rates}</Th>
                <Th className="max-sm:hidden">{T.state}</Th>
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
                    <span className="text-sm text-muted sm:hidden">{since(t.rates)}</span>
                  </Td>
                  <Td className="max-sm:hidden">{since(t.rates)}</Td>
                  <Td className="max-sm:hidden">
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
    </>
  );
}
