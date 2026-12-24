import { date, percent } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { AttentionList, BarSeries, Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import {
  MessageCircle,
  QrCode,
  Repeat2,
  SlidersHorizontal,
  Stamp,
  Star,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type * as React from "react";
import { Stamps } from "@/components/stamps";
import { Stars } from "@/components/stars";
import { amount, firstName, ordinal } from "@/lib/card";
import { bestDay, type Dashboard, greeting } from "@/lib/dashboard";
import { type GuestRow, guestQuery, nextReward } from "@/lib/guests";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });

export default async function DashboardPage() {
  const { supabase, member } = await getSession();
  // Waiters start where they work.
  if (!memberHas(member, MANAGER)) redirect("/stamp");
  const settings = await getSettings();
  const [d, ratings] = await Promise.all([
    supabase
      .rpc("dashboard")
      .then(rows)
      .then((v) => v as unknown as Dashboard),
    supabase
      .from("ratings")
      .select("id, stars, comment, guests(name)")
      .not("comment", "is", null)
      .order("created_at", { ascending: false })
      .limit(3)
      .then(rows),
  ]);
  const near = rows(
    await guestQuery(supabase, { search: "", show: "next", today: d.today }).limit(5),
  ) as GuestRow[];
  const options = readOptions(settings.config);
  const { words } = options;
  const currency = settings.baseCurrency;
  const title = `${greeting(settings.timezone)}, ${firstName(member.displayName)}`;
  if (d.guests === 0) {
    return (
      <>
        <PageHeader title={title} description="Two steps, and your first guest can join." />
        <AttentionList
          id="start"
          title="Get started"
          className="max-w-2xl"
          items={[
            {
              icon: <SlidersHorizontal />,
              title: "Check your stamp card",
              detail: "What guests earn, and the most you give.",
              href: "/card",
              action: "Open",
            },
            {
              icon: <QrCode />,
              title: `Put a QR code on each ${words.place}`,
              detail: "Add them and print them on paper.",
              href: "/tables",
              action: "Open",
            },
          ]}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader
        title={title}
        description={date(d.today)}
        actions={
          <>
            <Link href="/tables" className={buttonVariants({ variant: "secondary" })}>
              <QrCode aria-hidden="true" />
              QR codes
            </Link>
            <Link href="/messages" className={buttonVariants({ variant: "accent" })}>
              <MessageCircle aria-hidden="true" />
              Send messages
            </Link>
          </>
        }
      />
      <div className="flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-4">
          <Stat
            label="Guests"
            icon={<Users />}
            value={d.guests.toLocaleString("en-US")}
            detail={`${d.joined_week} joined this week`}
            href="/guests"
          />
          <Stat
            label="Came back"
            icon={<Repeat2 />}
            value={d.visited > 0 ? percent(d.came_back, d.visited) : "0%"}
            detail={`${d.came_back} of ${d.visited} guests`}
          />
          <Stat
            label="Stamps this week"
            icon={<Stamp />}
            value={d.stamps_week.toLocaleString("en-US")}
            detail={bestDay(d.days) ?? "In the last seven days"}
            href="/today"
          />
          <Stat
            label="Average rating"
            icon={<Star />}
            value={d.rating_average === null ? "None yet" : d.rating_average.toFixed(1)}
            detail={`From ${d.rating_count} ${d.rating_count === 1 ? "rating" : "ratings"}`}
            href="/ratings"
          />
        </div>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <BarSeries
            id="stamps-by-day"
            title="Stamps by day"
            caption="The last seven days"
            unit="Stamps"
            bars={d.days.map((day) => ({
              label: weekday.format(new Date(day.date)),
              value: day.stamps,
              text: String(day.stamps),
            }))}
          />
          <Panel
            id="near"
            title={`One ${words.visit} from a reward`}
            link={near.length > 0 ? { href: "/guests?show=next", label: "See all" } : undefined}
          >
            {near.length === 0 ? (
              <p className="text-sm text-muted">Nobody right now.</p>
            ) : (
              <Lines>
                {near.map((g) => (
                  <li
                    key={g.id}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/guests/${g.id}`}
                        className="inline-flex min-h-11 items-center py-2 font-semibold text-primary underline-offset-4 hover:underline"
                      >
                        {g.name}
                      </Link>
                      <p className="-mt-2 text-sm text-muted">{nextReward(g, currency, words)}</p>
                    </div>
                    <Stamps stamps={g.stamps} size={g.card_size} />
                  </li>
                ))}
              </Lines>
            )}
          </Panel>
          <Panel
            id="given"
            title="Discounts this month"
            caption={`${amount(d.discount_month, currency)} given on ${amount(d.bills_month, currency)} of ${words.bill}s`}
            link={{ href: "/reports?report=rewards", label: "Report" }}
          >
            {d.rewards_month.length === 0 ? (
              <p className="text-sm text-muted">No reward was used this month.</p>
            ) : (
              <Lines>
                {d.rewards_month.map((r) => (
                  <li
                    key={`${r.source}-${r.visit_no}`}
                    className="flex justify-between gap-4 py-2.5"
                  >
                    <span>
                      {r.source === "card"
                        ? `${ordinal(r.visit_no ?? 0)} ${words.visit}`
                        : r.source === "birthday"
                          ? "Birthday treats"
                          : "For bringing a friend"}
                    </span>
                    <span className="text-right tabular-nums">
                      {r.used} used
                      {r.discount_minor > 0 ? (
                        <strong>, {amount(r.discount_minor, currency)}</strong>
                      ) : null}
                    </span>
                  </li>
                ))}
              </Lines>
            )}
          </Panel>
          {options.ratings ? (
            <Panel
              id="latest"
              title="Latest from guests"
              link={ratings.length > 0 ? { href: "/ratings", label: "See all" } : undefined}
            >
              {ratings.length === 0 ? (
                <p className="text-sm text-muted">No comments yet.</p>
              ) : (
                <Lines>
                  {ratings.map((r) => (
                    <li key={r.id} className="flex flex-col gap-0.5 py-2.5">
                      <p className="flex items-center gap-3 font-semibold">
                        {firstName(r.guests?.name ?? "")}
                        <Stars value={r.stars} />
                      </p>
                      <p className="text-ink-soft">{r.comment}</p>
                    </li>
                  ))}
                </Lines>
              )}
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Lines({ children }: { children: React.ReactNode }) {
  return <ul className="flex flex-col divide-y divide-border-subtle">{children}</ul>;
}
