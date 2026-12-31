import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { saveKeptTax, startKeptTax } from "@/app/(app)/settings/kept-actions";
import { FormField } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { NothingYet } from "@/components/selling/list";
import { OnePress } from "@/components/selling/side";
import { DemoNote } from "@/components/settings/demo-note";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { Sources } from "@/components/taxes/country";
import { COUNTRY_STARTS } from "@/content/countries";
import { getBusiness, getShow } from "@/lib/business";
import { countries } from "@/lib/countries";
import { type KeptTax, loadKeptTaxes, requireKept } from "@/lib/kept";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.kept.setup;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ page?: string }> };

/** The kinds of tax the business keeps back when it pays a supplier (FIN-99). */
export default async function KeptTaxSettings({ searchParams }: Props) {
  await requireRoles(MANAGER);
  const { supabase, only } = await requireKept();
  const [taxes, show, { country }, params] = await Promise.all([
    loadKeptTaxes(supabase),
    getShow(),
    getBusiness(),
    searchParams,
  ]);
  const page = pageFrom(params.page);
  const add = (
    <DialogForm action={saveKeptTax} button={W.add} look="accent" title={W.add}>
      <Fields show={show} />
    </DialogForm>
  );
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        back={{ href: "/settings", label: words.setup.back }}
        actions={only || taxes.length === 0 ? null : add}
      />
      <DemoNote />
      {only ? <PartNote part="kept_tax" /> : null}
      <div className="flex flex-col gap-6">
        {taxes.length === 0 ? (
          <NothingYet title={W.none} about={W.noneAbout}>
            {only ? null : add}
          </NothingYet>
        ) : (
          <TableScroll
            label={W.title}
            foot={
              <Pages
                label={W.title}
                page={page}
                total={taxes.length}
                hrefFor={pageHref("/settings/kept-tax", {})}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.name}</Th>
                  <Th numeric>{W.percent}</Th>
                  <Th className="@max-2xl:hidden">{W.counts}</Th>
                  <Th className="@max-xl:hidden">{W.active}</Th>
                  <Th>
                    <span className="sr-only">{words.menu.more}</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {pageOf(taxes, page).map((t) => (
                  <tr key={t.id}>
                    <Td>
                      <span className="font-semibold break-words">{t.name}</span>
                      <span className="block text-sm text-muted">
                        {[t.authority, t.due_day ? W.dueOn(String(t.due_day)) : ""]
                          .filter(Boolean)
                          .join(". ")}
                      </span>
                    </Td>
                    <Td numeric>{`${show.figure(t.percent)}%`}</Td>
                    <Td className="@max-2xl:hidden">
                      {W.countsOn[t.counts_on as keyof typeof W.countsOn]}
                    </Td>
                    <Td className="@max-xl:hidden">
                      <State look={t.active ? "done" : "quiet"}>
                        {t.active ? W.active : W.off}
                      </State>
                    </Td>
                    <Td className="text-right">
                      {only ? null : (
                        <DialogForm
                          action={saveKeptTax}
                          button={W.edit}
                          named={t.name}
                          small
                          title={W.editTitle(t.name)}
                          about={W.later}
                        >
                          <Fields show={show} tax={t} />
                        </DialogForm>
                      )}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
        )}
        {only ? null : <Usual country={country} have={taxes} show={show} />}
      </div>
    </>
  );
}

/** What Corex found for this country. Nothing counts before somebody adds it. */
function Usual({ country, have, show }: { country: string; have: KeptTax[]; show: Show }) {
  const start = COUNTRY_STARTS[country];
  const names = new Set(have.map((t) => t.name.trim().toLowerCase()));
  const left = (start?.kept ?? []).flatMap((t, at) =>
    names.has(t.name.toLowerCase()) ? [] : [{ ...t, at }],
  );
  if (!start || left.length === 0) return null;
  const sources = [...new Map(left.map((t) => [t.source.url, t.source])).values()];
  return (
    <Card aria-labelledby="usual" className="max-w-3xl">
      <CardHead
        id="usual"
        title={W.start(countries().find((c) => c.code === country)?.name ?? country)}
        line
      />
      <div className="px-4 pt-3 sm:px-6">
        <p className="text-muted">{W.startAbout(show.day(start.checked))}</p>
        <Sources sources={sources} />
        <ul className="mt-1 list-disc space-y-1.5 pl-5 text-[15px]">
          {start.keptWatch.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      </div>
      <ul className="mt-4 divide-y divide-border border-t border-border">
        {left.map((t) => (
          <li key={t.name} className="flex items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
            <span>
              <span className="font-semibold">{t.name}</span>{" "}
              <span className="text-muted tabular-nums">{`${show.figure(t.percent)}%`}</span>
            </span>
            <OnePress
              action={startKeptTax}
              fields={{ id: crypto.randomUUID(), at: String(t.at) }}
              variant="secondary"
              size="sm"
            >
              {W.use}
              <span className="sr-only">: {t.name}</span>
            </OnePress>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Fields({ show, tax }: { show: Show; tax?: KeptTax }) {
  return (
    <>
      <input type="hidden" name="id" value={tax?.id ?? crypto.randomUUID()} />
      {tax ? null : <input type="hidden" name="active" value="yes" />}
      <FormField name="name" label={W.name} hint={W.nameHint} required>
        <Input maxLength={80} autoComplete="off" defaultValue={tax?.name} />
      </FormField>
      <FormField name="percent" label={W.percent} required>
        <Input
          inputMode="decimal"
          maxLength={8}
          autoComplete="off"
          defaultValue={tax ? show.figure(tax.percent) : ""}
        />
      </FormField>
      <FormField name="counts_on" label={W.counts} required>
        <Select defaultValue={tax?.counts_on ?? "net"}>
          {Object.entries(W.countsOn).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField name="authority" label={W.office}>
        <Input maxLength={80} autoComplete="off" defaultValue={tax?.authority ?? ""} />
      </FormField>
      <FormField name="due_day" label={W.due} hint={W.dueHint}>
        <Input
          inputMode="numeric"
          maxLength={2}
          autoComplete="off"
          defaultValue={tax?.due_day ?? ""}
        />
      </FormField>
      <FormField name="source" label={W.source}>
        <Input maxLength={300} autoComplete="off" defaultValue={tax?.source ?? ""} />
      </FormField>
      {tax ? (
        <label className="flex min-h-11 items-center gap-3">
          <input
            type="checkbox"
            name="active"
            value="yes"
            defaultChecked={tax.active}
            className="size-5 accent-primary"
          />
          {W.active}
        </label>
      ) : null}
    </>
  );
}
