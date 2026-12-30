import { ALL_CURRENCIES, currencyInfo } from "@corex/core/money-any";
import { todayIso } from "@corex/product/format";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { ConfirmAction, FormField } from "@/components/action-form";
import { Card, CardHead } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { DialogForm } from "@/components/settings/dialog-form";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { loadCurrencies } from "@/lib/sale-form";
import { requireRoles } from "@/lib/session";
import { RatePair } from "@/components/settings/rate-pair";
import { words } from "@/words";
import { addRate, offerCurrency } from "../actions";

const W = words.setup;
const C = W.currencies;
export const metadata: Metadata = { title: C.title };

type Props = { searchParams: Promise<{ page?: string }> };

/** The currencies the lists offer, and the rates that fill in new entries. */
export default async function CurrenciesPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const [params, business, settings, show, used] = await Promise.all([
    searchParams,
    getBusiness(),
    getSettings(),
    getShow(),
    loadCurrencies(),
  ]);
  const rates = await readPage(pageFrom(params.page), (from, to) =>
    supabase
      .from("exchange_rates")
      .select("id, date, from_currency, to_currency, rate", { count: "exact" })
      .order("date", { ascending: false })
      .order("id")
      .range(from, to),
  );
  const main = business.main_currency;
  const other = used.find((c) => c !== main);
  const list = used.map((c) => (
    <option key={c} value={c}>
      {c}
    </option>
  ));
  return (
    <>
      <PageHeader
        title={C.title}
        description={C.about}
        back={{ href: "/settings", label: W.back }}
      />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <Card aria-labelledby="used">
          <CardHead id="used" title={C.used} line>
            <DialogForm action={offerCurrency} button={C.add} small title={C.add} save={C.add}>
              <input type="hidden" name="used" value="true" />
              <FormField name="code" label={C.currency} required>
                <Select defaultValue="">
                  <option value="">{C.errors.currency}</option>
                  {ALL_CURRENCIES.filter((c) => !used.includes(c.code)).map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </Select>
              </FormField>
            </DialogForm>
          </CardHead>
          <ul className="divide-y divide-border">
            {used.map((code) => (
              <li
                key={code}
                className="flex min-h-[60px] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6"
              >
                <span>
                  <span className="font-semibold">{code}</span>{" "}
                  <span className="text-muted">{currencyInfo(code).name}</span>
                </span>
                {code === main ? (
                  <span className="text-muted">{C.main}</span>
                ) : (
                  <ConfirmAction
                    action={offerCurrency}
                    fields={{ code, used: "false" }}
                    triggerLabel={
                      <>
                        {C.remove}
                        <span className="sr-only">: {code}</span>
                      </>
                    }
                    title={C.removeAsk(code)}
                    description={C.removeAbout}
                    confirmLabel={C.remove}
                  />
                )}
              </li>
            ))}
          </ul>
        </Card>
        <TableScroll
          label={C.rates}
          head={
            <CardHead id="rates" title={C.rates} line>
              {other ? (
                <DialogForm action={addRate} button={C.addRate} small title={C.addRate}>
                  <FormField name="date" label={C.date} required>
                    <Input type="date" defaultValue={todayIso(settings.timezone)} />
                  </FormField>
                  <RatePair main={main} other={other}>
                    {list}
                  </RatePair>
                </DialogForm>
              ) : null}
              <p className="w-full text-[15px] text-muted">{other ? C.ratesAbout : C.needsTwo}</p>
            </CardHead>
          }
          foot={
            <Pages
              label={C.rates}
              page={rates.page}
              total={rates.total}
              hrefFor={pageHref("/settings/currencies", {})}
            />
          }
        >
          {rates.list.length === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{C.ratesNone}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{C.date}</Th>
                  <Th>{C.rate}</Th>
                </tr>
              </thead>
              <tbody>
                {rates.list.map((r) => (
                  <tr key={r.id}>
                    <Td className="whitespace-nowrap">{show.day(r.date)}</Td>
                    <Td>{C.is(r.from_currency, show.figure(r.rate), r.to_currency)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </TableScroll>
      </div>
    </>
  );
}
