import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { CardHead } from "@/components/card";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { WriteLink } from "@/components/reads";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { countMonths } from "@/lib/costs";
import { getSettings } from "@/lib/org";
import { pageFrom, pageOf } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref, readPage } from "@/lib/read-page";
import { boughtHref, loadToList, sourceKey, thingState } from "@/lib/things";
import { words } from "@/words";

const W = words.things;
export const metadata: Metadata = { title: W.title };
type Props = {
  searchParams: Promise<{ name?: string; show?: string; page?: string; list?: string }>;
};
const link =
  "inline-flex min-h-11 min-w-11 items-center font-medium text-primary underline-offset-[3px] hover:underline";
const SHOWS = { now: ["running", "done"], ended: ["sold", "gone"] } as const;

/** What the business owns and what it is worth today, with what was bought and nobody listed (FIN-55, FIN-109). */
export default async function OwnedPage({ searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("things");
  const [query, show, business, settings] = await Promise.all([
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
  ]);
  if (office) await countMonths(supabase, todayIso(settings.timezone));
  const main = business.main_currency;
  const which = query.show === "ended" || query.show === "all" ? query.show : "now";
  const name = (query.name ?? "").trim();
  const asked = pageFrom(query.page);
  const [all, waiting, things] = await Promise.all([
    supabase.from("things").select("id").limit(1).then(rows),
    loadToList(supabase),
    readPage(asked, (from, to) => {
      let q = supabase
        .from("thing_list")
        .select(
          "id, name, code, place, account_name, bought_on, cost_minor, lost_minor, worth_minor, state, months_left, first_month",
          { count: "exact" },
        );
      if (which !== "all") q = q.in("state", [...SHOWS[which]]);
      if (name) {
        const like = `"%${name.replace(/[\\%_"]/g, "\\$&")}%"`;
        q = q.or(`name.ilike.${like},code.ilike.${like}`);
      }
      return q.order("name").order("id").range(from, to);
    }),
  ]);
  const listPage = pageFrom(query.list);
  const none = all.length === 0;
  return (
    <>
      <PageHeader title={W.title} description={W.about} />
      {only ? <PartNote part="things" /> : null}
      <div className="flex flex-col gap-5">
        {waiting.length > 0 && !only ? (
          <TableScroll
            label={W.waiting}
            head={
              <div>
                <CardHead id="waiting" title={W.waiting} />
                <p className="-mt-2 px-4 pb-3 text-muted sm:px-6">{W.waitingAbout}</p>
              </div>
            }
            foot={
              <Pages
                label={W.waiting}
                page={listPage}
                total={waiting.length}
                hrefFor={pageHref(
                  "/owned",
                  { name: name || undefined, show: query.show, page: query.page },
                  { name: "list" },
                )}
              />
            }
          >
            <Table>
              <thead>
                <tr>
                  <Th>{W.thing}</Th>
                  <Th className="@max-2xl:hidden">{W.category}</Th>
                  <Th className="@max-xl:hidden">{W.bought}</Th>
                  <Th numeric>{W.cost}</Th>
                  {office ? (
                    <Th>
                      <span className="sr-only">{W.add}</span>
                    </Th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {pageOf(waiting, listPage).map((w) => {
                  const href = boughtHref(w.source_kind, w.source_id);
                  return (
                    <tr key={sourceKey(w)}>
                      <Td className="py-1">
                        {href ? (
                          <Link className={link} href={href}>
                            {w.name}
                          </Link>
                        ) : (
                          <span className="inline-flex min-h-11 items-center">{w.name}</span>
                        )}
                        {w.contact ? (
                          <span className="block pb-2 text-sm text-muted">{w.contact}</span>
                        ) : null}
                      </Td>
                      <Td className="@max-2xl:hidden">{w.account_name}</Td>
                      <Td className="whitespace-nowrap @max-xl:hidden">{show.day(w.day)}</Td>
                      <Td numeric className="font-semibold">
                        {show.money(w.open_minor, main)}
                      </Td>
                      {office ? (
                        <Td className="py-1 text-right">
                          <WriteLink
                            href={`/owned/new?what=${sourceKey(w)}`}
                            className={buttonVariants({ variant: "secondary", size: "sm" })}
                          >
                            {W.add}
                            <span className="sr-only">{W.addOf(w.name)}</span>
                          </WriteLink>
                        </Td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </TableScroll>
        ) : null}
        {none ? (
          waiting.length > 0 && !only ? null : (
            <NothingYet title={W.none} about={office ? W.noneAbout : W.noneRead}>
              {office ? (
                <WriteLink href="/bills/new" className={buttonVariants({ variant: "accent" })}>
                  {W.addBill}
                </WriteLink>
              ) : null}
            </NothingYet>
          )
        ) : (
          <>
            <Filters label={W.filter}>
              <div className="flex w-60 max-w-full flex-col gap-1.5">
                <Label htmlFor="name">{W.search}</Label>
                <Input id="name" name="name" type="search" defaultValue={name} maxLength={80} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="show">{W.show}</Label>
                <Select id="show" name="show" defaultValue={which === "now" ? "" : which}>
                  <option value="">{W.shows.now}</option>
                  <option value="ended">{W.shows.ended}</option>
                  <option value="all">{W.shows.all}</option>
                </Select>
              </div>
            </Filters>
            {things.list.length === 0 ? (
              <p className="text-muted">{W.noneHere}</p>
            ) : (
              <TableScroll
                label={W.title}
                foot={
                  <Pages
                    label={W.title}
                    page={things.page}
                    total={things.total}
                    hrefFor={pageHref("/owned", {
                      name: name || undefined,
                      show: which === "now" ? undefined : which,
                      list: query.list,
                    })}
                  />
                }
              >
                <Table>
                  <thead>
                    <tr>
                      <Th>{W.thing}</Th>
                      <Th className="@max-3xl:hidden">{W.category}</Th>
                      <Th className="@max-2xl:hidden">{W.bought}</Th>
                      <Th numeric className="@max-xl:hidden">
                        {W.cost}
                      </Th>
                      <Th numeric className="@max-2xl:hidden">
                        {W.lost}
                      </Th>
                      <Th numeric>{W.worth}</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {things.list.map((t) => {
                      const sign = thingState(t);
                      const under = [t.code, t.place].filter(Boolean).join(", ");
                      return (
                        <tr key={t.id}>
                          <Td className="py-1">
                            <Link className={link} href={`/owned/${t.id}`}>
                              {t.name}
                            </Link>
                            {t.state === "running" ? null : (
                              <State look={sign.look} className="my-1 ml-2.5">
                                {sign.label}
                              </State>
                            )}
                            {under ? (
                              <span className="block pb-2 text-sm text-muted">{under}</span>
                            ) : null}
                          </Td>
                          <Td className="@max-3xl:hidden">{t.account_name}</Td>
                          <Td className="whitespace-nowrap @max-2xl:hidden">
                            {show.day(t.bought_on ?? "")}
                          </Td>
                          <Td numeric className="@max-xl:hidden">
                            {show.amount(t.cost_minor, main)}
                          </Td>
                          <Td numeric className="@max-2xl:hidden">
                            {show.amount(t.lost_minor, main)}
                          </Td>
                          <Td numeric className="font-semibold">
                            {show.money(t.worth_minor, main)}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </TableScroll>
            )}
          </>
        )}
      </div>
    </>
  );
}
