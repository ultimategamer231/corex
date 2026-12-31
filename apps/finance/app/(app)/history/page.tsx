import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { periodFrom } from "@corex/product/period";
import { rows } from "@corex/product/queries";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import Link from "next/link";
import { Filters } from "@/components/filters";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getBusiness, getShow } from "@/lib/business";
import { momentText } from "@/lib/closing";
import { dayStart, isDay } from "@/lib/day-start";
import { AREAS, isArea, tell } from "@/lib/history";
import { getSettings } from "@/lib/org";
import { pageFrom } from "@/lib/pages";
import { openedAt, pageHref, readPage } from "@/lib/read-page";
import { OWNER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.history;
export const metadata: Metadata = { title: W.title };

type Props = {
  searchParams: Promise<{
    area?: string;
    person?: string;
    from?: string;
    to?: string;
    page?: string;
    at?: string;
  }>;
};

/** The activity log in plain words, for the Owner and whoever checks the books (CORE-03). */
export default async function HistoryPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles([...OWNER, "auditor"]);
  const [params, show, { main_currency }, { timezone }, pay, members] = await Promise.all([
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
    supabase.rpc("may_read_pay").then(rows),
    supabase
      .from("memberships")
      .select("user_id, display_name")
      .order("display_name")
      .order("user_id")
      .limit(1000)
      .then(rows),
  ]);
  const today = todayIso(timezone);
  const monthAgo = new Date(Date.parse(today) - 30 * 86_400_000).toISOString().slice(0, 10);
  const { from, to } = periodFrom(
    {
      from: isDay(params.from) ? params.from : undefined,
      to: isDay(params.to) ? params.to : undefined,
    },
    { from: monthAgo, to: today },
  );
  const area = isArea(params.area) ? params.area : undefined;
  const person = isUuid(params.person ?? "") ? params.person : undefined;
  const at = openedAt(params.at);
  const steps = await readPage(pageFrom(params.page), (first, last) => {
    let query = supabase
      .from("history")
      .select("id, created_at, actor_id, action, table_name, record_id, before, after, reason", {
        count: "exact",
      })
      .gte("created_at", dayStart(from, timezone))
      .lt("created_at", dayStart(to, timezone, 1))
      .lte("created_at", at);
    query = area ? query.eq("area", area) : query.neq("area", "logins");
    if (person) query = query.eq("actor_id", person);
    return query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(first, last);
  });
  const names = new Map(members.map((m) => [m.user_id, m.display_name ?? ""]));
  const list = await Promise.all(
    steps.list.map(async (s) => ({
      id: String(s.id),
      at: await momentText(s.created_at ?? "", show),
      who: s.actor_id ? (names.get(s.actor_id) ?? W.somebody) : W.system,
      ...tell(
        {
          action: s.action ?? "",
          table_name: s.table_name ?? "",
          record_id: s.record_id,
          before: s.before,
          after: s.after,
          reason: s.reason,
        },
        show,
        main_currency,
      ),
    })),
  );
  return (
    <>
      <PageHeader title={W.title} description={W.about} />
      <Filters label={words.books.show}>
        <div className="flex w-56 flex-col gap-1.5">
          <Label htmlFor="area">{W.area}</Label>
          <Select id="area" name="area" defaultValue={area ?? ""}>
            <option value="">{W.everything}</option>
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {W.areas[a]}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex w-52 flex-col gap-1.5">
          <Label htmlFor="person">{W.person}</Label>
          <Select id="person" name="person" defaultValue={person ?? ""}>
            <option value="">{W.everybody}</option>
            {[...names].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex w-44 flex-col gap-1.5">
          <Label htmlFor="from">{W.from}</Label>
          <Input id="from" name="from" type="date" defaultValue={from} />
        </div>
        <div className="flex w-44 flex-col gap-1.5">
          <Label htmlFor="to">{W.to}</Label>
          <Input id="to" name="to" type="date" defaultValue={to} />
        </div>
      </Filters>
      {steps.total === 0 ? (
        <NothingYet title={W.none} about={W.noneAbout} />
      ) : (
        <TableScroll
          label={W.title}
          foot={
            <Pages
              label={W.title}
              page={steps.page}
              total={steps.total}
              hrefFor={pageHref("/history", { area, person, from, to }, { at })}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th className="@max-xl:hidden">{W.when}</Th>
                <Th className="@max-xl:hidden">{W.who}</Th>
                <Th>{W.what}</Th>
                <Th>{W.step}</Th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id} className="[&>td]:align-top">
                  <Td className="whitespace-nowrap text-muted @max-xl:hidden">{s.at}</Td>
                  <Td className="@max-xl:hidden">{s.who}</Td>
                  <Td className="min-w-44">
                    {s.href ? (
                      <Link
                        href={s.href}
                        className="-my-2.5 inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2"
                      >
                        {s.what}
                      </Link>
                    ) : (
                      <span className="font-semibold">{s.what || s.step}</span>
                    )}
                    {s.changes.map((c) => (
                      <span key={c.label} className="block text-sm break-words text-ink-soft">
                        {W.change(c.label, c.from, c.to)}
                      </span>
                    ))}
                    {s.reason ? (
                      <span className="block text-sm text-ink-soft">{W.why(s.reason)}</span>
                    ) : null}
                    <span className="block text-sm text-muted @xl:hidden">
                      {s.who}, {s.at}
                    </span>
                  </Td>
                  <Td>
                    <State look={s.wrong ? "wrong" : "quiet"}>{s.step}</State>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </TableScroll>
      )}
      {!pay && member.roles.includes("auditor") ? (
        <p className="mt-4 text-[15px] text-muted">{W.hidden}</p>
      ) : null}
    </>
  );
}
