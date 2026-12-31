import { rows } from "@corex/product/queries";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import type { Metadata } from "next";
import Link from "next/link";
import { ConfirmAction, FormField } from "@/components/action-form";
import { CARD, CardHead } from "@/components/card";
import { GrantTabs } from "@/components/grants/tabs";
import { AmountField } from "@/components/money/plain-amount";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { pageFrom, pageOf } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { OWNER_ONLY } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { words } from "@/words";
import { allowPurpose, endPurposeUse } from "../actions";

const G = words.grants;
const W = G.money;
export const metadata: Metadata = { title: G.tabs.money };
type Props = { searchParams: Promise<{ page?: string; uses?: string }> };
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";

/** What of the money belongs to grants, and what may be used for something else for now (FIN-59). */
export default async function PurposePage({ searchParams }: Props) {
  const { supabase, member, only } = await requirePartPage("grants");
  const [query, show, { main_currency: main }, now] = await Promise.all([
    searchParams,
    getShow(),
    getBusiness(),
    supabase.rpc("purpose_now").then(rows),
  ]);
  const uses = await readPage(pageFrom(query.uses), (from, to) =>
    supabase
      .from("purpose_uses")
      .select("id, base_minor, reason, state, made_name, made_at, grants(name)", { count: "exact" })
      .order("state", { ascending: false })
      .order("made_at", { ascending: false })
      .order("id")
      .range(from, to),
  );
  const all = now.find((r) => !r.grant_id) ?? { money: 0, kept: 0, allowed: 0 };
  const own = now
    .filter((r) => r.grant_id && r.kept > 0)
    .toSorted((a, b) => b.kept - a.kept || a.name.localeCompare(b.name));
  const page = pageFrom(query.page);
  const shown = pageOf(own, page);
  const free = all.money - all.kept;
  const owner = memberHas(member, OWNER_ONLY) && !only;
  const short = [
    ...(free < 0 ? [W.short(show.money(-free, main))] : []),
    ...own
      .filter((r) => r.account_id && r.kept > r.money)
      .map((r) => W.shortOwn(show.money(r.kept - r.money, main), r.name)),
  ];
  const boxes = [
    { label: W.all, value: all.money },
    { label: W.kept, value: all.kept },
    { label: W.own, value: Math.max(free, 0) },
  ];
  return (
    <>
      <PageHeader
        title={G.title}
        description={W.about}
        actions={
          owner && now.length > 1 ? (
            <DialogForm
              action={allowPurpose}
              button={W.allow}
              title={W.allow}
              about={W.allowAbout}
              save={W.allow}
            >
              <input type="hidden" name="id" value={crypto.randomUUID()} />
              {now.some((r) => r.account_id) ? (
                <FormField name="grant" label={W.from} required>
                  <Select>
                    <option value="">{W.fromAll}</option>
                    {options(
                      now
                        .filter((r) => r.account_id)
                        .map((r) => ({ id: r.grant_id, name: W.fromOwn(r.name) })),
                    )}
                  </Select>
                </FormField>
              ) : null}
              <AmountField name="amount" label={W.amount(main)} />
              <FormField name="reason" label={G.why} required>
                <Textarea maxLength={500} rows={2} />
              </FormField>
            </DialogForm>
          ) : null
        }
      />
      {only ? <PartNote part="grants" /> : null}
      <GrantTabs here="/grants/money" />
      <dl className={`${CARD} mb-5 grid divide-border max-sm:divide-y sm:grid-cols-3 sm:divide-x`}>
        {boxes.map((b) => (
          <div key={b.label} className="min-w-0 px-4 py-4 sm:px-6">
            <dt className="text-[15px] text-muted">{b.label}</dt>
            <dd className="font-display text-[24px] leading-tight font-bold break-words tabular-nums">
              {show.money(b.value, main)}
            </dd>
          </div>
        ))}
      </dl>
      {short.map((text) => (
        <p
          key={text}
          className="mb-5 rounded-lg bg-warning-subtle px-4 py-3 font-medium text-warning"
        >
          {text}
        </p>
      ))}
      <div className="flex flex-col gap-5">
        <TableScroll
          label={W.list}
          head={<CardHead id="whose" title={W.list} line={own.length === 0} />}
          foot={
            <Pages
              label={W.list}
              page={page}
              total={own.length}
              hrefFor={pageHref("/grants/money", { uses: query.uses })}
            />
          }
        >
          {own.length === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{W.none}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{G.name}</Th>
                  <Th numeric>{G.here}</Th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.grant_id}>
                    <Td className="py-1">
                      <Link className={link} href={`/grants/${r.grant_id}`}>
                        {r.name}
                      </Link>
                    </Td>
                    <Td numeric className="font-semibold">
                      {show.money(r.kept, main)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </TableScroll>
        <TableScroll
          label={W.uses}
          head={<CardHead id="uses" title={W.uses} line={uses.total === 0} />}
          foot={
            <Pages
              label={W.uses}
              page={uses.page}
              total={uses.total}
              hrefFor={pageHref("/grants/money", { page: query.page }, { name: "uses" })}
            />
          }
        >
          {uses.total === 0 ? (
            <p className="px-4 py-5 text-muted sm:px-6">{W.usesNone}</p>
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{G.why}</Th>
                  <Th className="@max-2xl:hidden">{W.from}</Th>
                  <Th numeric>{words.money.amount}</Th>
                  {owner ? (
                    <Th>
                      <span className="sr-only">{W.end}</span>
                    </Th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {uses.list.map((u) => (
                  <tr key={u.id}>
                    <Td>
                      <span className="block max-w-prose break-words">{u.reason}</span>
                      <span className="block text-sm text-muted">
                        {W.by(u.made_name ?? "", show.day(u.made_at))}
                      </span>
                    </Td>
                    <Td className="@max-2xl:hidden">{u.grants?.name ?? W.fromAll}</Td>
                    <Td numeric>{show.money(u.base_minor, main)}</Td>
                    {owner ? (
                      <Td className="text-right">
                        {u.state === "open" ? (
                          <ConfirmAction
                            action={endPurposeUse}
                            fields={{ id: u.id }}
                            triggerLabel={W.end}
                            triggerSize="sm"
                            title={W.endAsk}
                            description={W.endAbout}
                            confirmLabel={W.end}
                          />
                        ) : (
                          <State look="quiet">{W.ended}</State>
                        )}
                      </Td>
                    ) : null}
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
