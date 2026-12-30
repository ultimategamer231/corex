import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { FormField } from "@/components/action-form";
import { Conflicts } from "@/components/attention/conflicts";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { loadConflicts, loadWork, LOOK } from "@/lib/attention-data";
import { getShow } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.attention;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ show?: string; page?: string; both?: string }> };

/**
 * Work of devices that could not be booked, and what two people changed. The office settles it;
 * everybody else sees what they wrote themselves (F12).
 */
export default async function AttentionPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(RECORDERS);
  const [query, show] = await Promise.all([searchParams, getShow()]);
  const office = memberHas(member, MANAGER);
  const settled = query.show === "settled";
  const [work, conflicts] = await Promise.all([
    loadWork(supabase, settled, pageFrom(query.page), show),
    office && !settled ? loadConflicts(supabase, pageFrom(query.both), show) : null,
  ]);
  const nothing = work.total === 0 && !conflicts?.total;
  return (
    <>
      <PageHeader title={W.title} description={office ? W.about : W.aboutOwn} />
      <Filters label={W.show}>
        <FormField name="show" label={W.show}>
          <Select defaultValue={settled ? "settled" : ""}>
            <option value="">{W.open}</option>
            <option value="settled">{W.settled}</option>
          </Select>
        </FormField>
      </Filters>
      {nothing ? (
        <NothingYet title={settled ? W.noneSettled : W.none} about={settled ? "" : W.noneAbout} />
      ) : null}
      <div className="flex flex-col gap-5">
        {work.total > 0 ? (
          <TableScroll
            label={W.work}
            foot={
              <Pages
                label={W.work}
                page={work.page}
                total={work.total}
                hrefFor={pageHref("/attention", { show: query.show, both: query.both })}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.what}</Th>
                  <Th className="@max-2xl:hidden">{W.why}</Th>
                  <Th className="@max-4xl:hidden">{W.by}</Th>
                  <Th numeric>{W.amount}</Th>
                </tr>
              </thead>
              <tbody>
                {work.list.map((w) => (
                  <tr key={w.id}>
                    <Td>
                      <Link
                        href={`/attention/${w.id}`}
                        className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-[3px]"
                      >
                        {[w.kind, w.who].filter(Boolean).join(", ")}
                      </Link>
                      <span className="flex pb-1">
                        <State look={LOOK[w.state]}>{W.states[w.state]}</State>
                      </span>
                      <span className="block pb-1 text-[15px] text-muted @2xl:hidden">{w.why}</span>
                      <span className="block text-sm text-muted @4xl:hidden">
                        {`${w.by}, ${w.at}`}
                      </span>
                    </Td>
                    <Td className="max-w-80 @max-2xl:hidden">{w.why}</Td>
                    <Td className="@max-4xl:hidden">
                      {w.by}
                      <span className="block text-sm text-muted">{w.at}</span>
                    </Td>
                    <Td numeric>{w.amount}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
        ) : null}
        {conflicts ? (
          <Conflicts
            found={conflicts}
            hrefFor={pageHref("/attention", { page: query.page }, { name: "both" })}
          />
        ) : null}
      </div>
    </>
  );
}
