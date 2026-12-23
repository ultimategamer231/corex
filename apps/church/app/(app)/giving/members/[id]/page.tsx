import { money, todayIso } from "@corex/product/format";
import { rows, selectAll } from "@corex/product/queries";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { HandCoins } from "lucide-react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { CorrectGift, GiftBadge, GiftRow } from "@/components/giving-parts";
import { MemberGivingPhones, type PhoneRow } from "@/components/member-page-parts";
import { Panel } from "@/components/panel";
import { fewPhones } from "@/lib/demo";
import { shortDay } from "@/lib/door";
import { amounts, type Gift } from "@/lib/giving";
import { givingAccess } from "@/lib/giving-access";
import { getSettings } from "@/lib/org";

export const metadata: Metadata = { title: "Giving of a member" };

/** What one member gave: for the treasurer, and pastors when the church opened it (CHU-14). */
export default async function MemberGivingPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await givingAccess();
  if (!access.givers) redirect("/giving");
  const { supabase } = access;
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const [settings, member, list, promised, phones] = await Promise.all([
    getSettings(),
    supabase.rpc("member_name", { p_member: id }).then((r) => rows(r).at(0)),
    selectAll((from, to) =>
      supabase
        .rpc("gift_list", { p_member: id })
        .order("given_on", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    supabase
      .rpc("pledge_list", { p_member: id })
      .order("finished")
      .order("campaign")
      .order("id")
      .then(rows),
    access.treasurer
      ? supabase
          .rpc("member_phone_list", { p_member: id })
          .then(rows)
          .then((r) => fewPhones(r as PhoneRow[]))
      : null,
  ]);
  if (!member) notFound();
  const gifts = list as Gift[];
  const thisYear = todayIso(settings.timezone).slice(0, 4);
  const years = [...new Set([thisYear, ...gifts.map((g) => g.given_on.slice(0, 4))])];
  const counted = gifts.filter((g) => g.counts && g.now_minor !== 0);
  return (
    <>
      <header className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Initials name={member.name} size="lg" />
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold break-words md:text-3xl">
            {member.name}
          </h1>
          <p className="mt-1 text-[15px] text-ink-soft">{member.number}</p>
        </div>
      </header>
      {phones ? (
        <div className="mb-5 max-w-4xl">
          <MemberGivingPhones id={id} name={member.name} phones={phones} />
        </div>
      ) : null}
      {promised.length > 0 ? (
        <div className="mb-5 max-w-4xl">
          <Panel title="Pledges">
            <ul className="flex flex-col divide-y divide-border-subtle">
              {promised.map((p) => (
                <li key={p.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3">
                  <span className="font-semibold break-words">
                    {p.campaign}
                    {p.finished ? <span className="font-normal text-muted">, finished</span> : null}
                  </span>
                  <span className="text-ink-soft tabular-nums">
                    {money(p.paid, p.currency)} of {money(p.promised, p.currency)},{" "}
                    <span className="font-semibold text-ink">
                      {money(p.left_minor, p.currency)} left
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      ) : null}
      {gifts.length === 0 ? (
        <EmptyState
          icon={<HandCoins />}
          title="Nothing written down yet"
          description="Envelopes with this name and payments they sent appear here."
        />
      ) : (
        <div className="flex max-w-4xl flex-col gap-5">
          {years.map((year) => {
            const mine = gifts.filter((g) => g.given_on.startsWith(year));
            const types = [...new Set(counted.map((g) => g.type))]
              .map((type) => ({
                type,
                sum: amounts(
                  counted
                    .filter((g) => g.type === type && g.given_on.startsWith(year))
                    .map((g) => ({ currency: g.currency, amount: g.now_minor })),
                ),
              }))
              .filter((t) => t.sum);
            return (
              <Panel key={year} title={year}>
                {mine.length === 0 ? (
                  <p className="text-[15px] text-muted">Nothing yet this year.</p>
                ) : (
                  <>
                    {types.length > 0 ? (
                      <dl className="mb-2 rounded-lg bg-surface px-4 py-2">
                        {types.map((t) => (
                          <div
                            key={t.type}
                            className="flex min-h-10 flex-wrap items-center justify-between gap-x-4"
                          >
                            <dt className="text-ink-soft">{t.type}</dt>
                            <dd className="font-semibold tabular-nums">{t.sum}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : null}
                    <ul className="flex flex-col divide-y divide-border-subtle">
                      {mine.map((g) => (
                        <GiftRow key={g.id} gift={g} own day={shortDay(g.given_on)}>
                          {g.status !== "confirmed" ? (
                            <GiftBadge status={g.status} />
                          ) : !g.counts ? (
                            <span className="text-sm text-muted">Day still open</span>
                          ) : access.treasurer && g.now_minor > 0 ? (
                            <CorrectGift gift={g} />
                          ) : null}
                        </GiftRow>
                      ))}
                    </ul>
                  </>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </>
  );
}
