import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows, selectAll } from "@corex/product/queries";
import type { Metadata } from "next";
import { HandForm } from "@/components/books/hand-form";
import { PageHeader } from "@/components/page-head";
import { forInput } from "@/lib/amounts";
import { getBusiness } from "@/lib/business";
import { loadYears } from "@/lib/closing";
import type { BookedLine } from "@/lib/hand-entry";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.closing.hand;
export const metadata: Metadata = { title: W.new };
type Props = { searchParams: Promise<{ kind?: string; date?: string; like?: string }> };

export default async function HandEntryPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const [query, business, settings] = await Promise.all([
    searchParams,
    getBusiness(),
    getSettings(),
  ]);
  const today = todayIso(settings.timezone);
  const [accounts, years, like] = await Promise.all([
    selectAll((from, to) =>
      supabase.rpc("hand_accounts").order("code").order("id").range(from, to),
    ),
    loadYears(supabase, business.books_start),
    isUuid(query.like)
      ? supabase
          .from("hand_entries")
          .select("kind, entry_date, memo, lines")
          .eq("id", query.like ?? "")
          .maybeSingle()
          .then(rows)
      : null,
  ]);
  const { country, main_currency: main } = business;
  // A year takes entries when it is over, until the one after it is closed.
  const over = years.filter(
    (y) => y.ends_on < today && !years.some((x) => x.starts_on > y.ends_on && x.state === "closed"),
  );
  const amount = (minor: number | undefined) => (minor ? forInput(minor, main, country) : "");
  const usable = new Set(accounts.map((a) => a.id));
  return (
    <>
      <PageHeader
        title={W.new}
        description={W.newAbout}
        back={{ href: "/journal", label: words.books.back }}
      />
      <HandForm
        id={crypto.randomUUID()}
        kind={(like?.kind ?? query.kind) === "year_end" ? "year_end" : "normal"}
        date={today}
        year={like?.entry_date ?? query.date}
        memo={like?.memo ?? ""}
        lines={((like?.lines ?? []) as BookedLine[]).map((l, i) => ({
          key: `like-${i}`,
          account: usable.has(l.account) ? l.account : "",
          debit: amount(l.debit),
          credit: amount(l.credit),
          memo: l.memo ?? "",
        }))}
        accounts={accounts.map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))}
        years={over.map((y) => ({ day: y.ends_on, name: y.name }))}
        main={main}
        country={country}
      />
    </>
  );
}
