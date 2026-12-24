import { money, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { AttentionList, type AttentionItem, BarSeries } from "@corex/ui/components/dashboard";
import { buttonVariants } from "@corex/ui/components/button";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import {
  ArrowLeftRight,
  Award,
  CalendarCheck,
  HandCoins,
  MessageCircle,
  Network,
  Sprout,
  UserPlus,
  UserRoundX,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AllBranches } from "@/components/all-branches";
import { BirthdaysPanel, EventsPanel } from "@/components/week-ahead";
import { lastServiceDays, PEOPLE, serviceBars, whoCame } from "@/lib/attendance";
import { getBranches } from "@/lib/branches";
import { longDay } from "@/lib/door";
import { givenThisMonth, givingNeeds } from "@/lib/giving-needs";
import { memberQuery } from "@/lib/members";
import { movesToAnswer } from "@/lib/moves";
import { greeting } from "@/lib/my-page";
import { getSettings } from "@/lib/org";
import { allBranches, isUsherOnly, OFFICE, TREASURER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { followedUp, lateContacts, preparedMessages, toSign } from "@/lib/waiting";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { supabase, member } = await getSession();
  if (isUsherOnly(member.roles)) redirect("/door");
  const [settings, branches] = await Promise.all([getSettings(), getBranches()]);
  const today = todayIso(settings.timezone);
  const office = memberHas(member, OFFICE);
  if (branches.several && !branches.current && (office || memberHas(member, TREASURER)))
    return (
      <AllBranches
        title={allBranches(member.roles)}
        today={today}
        needs={await (office ? officeNeeds(today) : givingNeeds())}
      />
    );
  return (
    <>
      <PageHeader
        title={`${greeting(new Date(), settings.timezone)}, ${member.displayName}`}
        description={
          branches.several && branches.current
            ? `${longDay(today)}, ${branches.current.name}`
            : longDay(today)
        }
        actions={
          office ? (
            <>
              <Link href="/messages" className={buttonVariants({ variant: "secondary" })}>
                <MessageCircle aria-hidden="true" />
                Send a message
              </Link>
              <Link href="/members/new" className={buttonVariants({ variant: "accent" })}>
                <UserPlus aria-hidden="true" />
                Add a member
              </Link>
            </>
          ) : undefined
        }
      />
      {office ? (
        <OfficeDashboard today={today} />
      ) : memberHas(member, TREASURER) ? (
        <TreasurerDashboard today={today} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat
            label={member.roles.includes("dept_head") ? "My department" : "Departments"}
            value={
              rows(
                await (member.roles.includes("dept_head")
                  ? supabase
                      .from("departments")
                      .select("name, department_heads!inner(user_id)")
                      .eq("active", true)
                      .eq("department_heads.user_id", member.userId)
                      .order("name")
                  : supabase.from("departments").select("name").eq("active", true)),
              )
                .map((d) => d.name)
                .join(", ") || "None yet"
            }
            icon={<Network />}
            href={member.roles.includes("dept_head") ? "/departments" : undefined}
          />
          {member.roles.includes("dept_head") ? (
            <div className="sm:col-span-2">
              <AttentionList id="needs" title="Needs you" items={await lateNeeds()} />
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}

async function lateNeeds(): Promise<AttentionItem[]> {
  const late = await lateContacts();
  if (late === 0) return [];
  return [
    {
      icon: <Sprout />,
      title: `${late} ${late === 1 ? "call or visit is" : "calls or visits are"} late`,
      detail: "People in follow-up",
      href: "/soul-winning",
      action: "Open",
    },
  ];
}

const monthName = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(day));

/** Two currencies, two amounts: never one number (CHU-07). */
function GivenStat({
  given,
  today,
  className,
}: {
  given: { USD: number; LRD: number };
  today: string;
  className?: string;
}) {
  return (
    <Stat
      label={`Giving in ${monthName(today)}`}
      value={
        <>
          <span className="block">{money(given.USD, "USD")}</span>
          <span className="block">{money(given.LRD, "LRD")}</span>
        </>
      }
      icon={<HandCoins />}
      href="/giving"
      className={className}
    />
  );
}

async function TreasurerDashboard({ today }: { today: string }) {
  const [given, needs] = await Promise.all([givenThisMonth(today), givingNeeds()]);
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      {given ? <GivenStat given={given} today={today} /> : null}
      <AttentionList id="needs" title="Needs you" items={needs} />
    </div>
  );
}

/** How many members of the branch somebody looks at. */
async function countMembers(today: string, show: "all" | "new" | "away"): Promise<number> {
  const [{ supabase }, branches] = await Promise.all([getSession(), getBranches()]);
  const { count } = await memberQuery(
    supabase,
    { search: "", show, today, branches },
    { head: true },
  );
  return count ?? 0;
}

async function officeNeeds(today: string): Promise<AttentionItem[]> {
  const [members, away, waiting, late, messages, unsigned, moving] = await Promise.all([
    countMembers(today, "all"),
    countMembers(today, "away"),
    givingNeeds(),
    lateNeeds(),
    preparedMessages(),
    toSign(),
    movesToAnswer(),
  ]);
  const { several, current } = await getBranches();
  const needs: AttentionItem[] = [...waiting, ...late];
  if (moving > 0)
    needs.push({
      icon: <ArrowLeftRight />,
      title: `${moving} ${moving === 1 ? "member wants" : "members want"} to move ${several && !current ? "to another branch" : "here"}`,
      detail: "The branch they go to answers",
      href: "/members/moves",
      action: "Answer",
    });
  if (unsigned > 0)
    needs.push({
      icon: <Award />,
      title: `${unsigned} ${unsigned === 1 ? "certificate waits" : "certificates wait"} for your signature`,
      detail: "Baptism, dedication, marriage or membership",
      href: "/certificates?show=waiting",
      action: "Sign",
    });
  if (messages > 0)
    needs.push({
      icon: <MessageCircle />,
      title: `${messages} ${messages === 1 ? "message is" : "messages are"} ready to send`,
      detail: "Written for you",
      href: "/messages",
      action: "Open",
    });
  if (away > 0)
    needs.push({
      icon: <UserRoundX />,
      title: `${away} ${away === 1 ? "member" : "members"} not seen in six weeks`,
      detail: "No excuse recorded",
      href: "/members?show=away",
      action: "See names",
    });
  if (members === 0)
    needs.push({
      icon: <UserPlus />,
      title: "Bring in your members",
      detail: "From Excel, or one by one",
      href: "/members/import",
      action: "Start",
    });
  return needs;
}

async function OfficeDashboard({ today }: { today: string }) {
  const { supabase } = await getSession();
  const { current } = await getBranches();
  const [members, joined, days, souls, given, needs] = await Promise.all([
    countMembers(today, "all"),
    countMembers(today, "new"),
    lastServiceDays(supabase, current?.id ?? null),
    followedUp(),
    givenThisMonth(today),
    officeNeeds(today),
  ]);
  const last = days.at(-1);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat
          label="Members"
          value={members.toLocaleString("en-US")}
          detail={joined > 0 ? `${joined} joined in the last four weeks` : undefined}
          icon={<Users />}
          href="/members"
        />
        <Stat
          label="Last main service"
          value={last ? (last.members + last.guests).toLocaleString("en-US") : "None yet"}
          detail={last ? whoCame(last) : "Check people in at the door"}
          icon={<CalendarCheck />}
          href="/attendance"
        />
        <Stat
          label="In follow-up"
          value={souls.open.toLocaleString("en-US")}
          detail={souls.ready > 0 ? `${souls.ready} ready to join` : "New people the church visits"}
          icon={<Sprout />}
          href="/soul-winning"
        />
        {given ? <GivenStat given={given} today={today} /> : null}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-5 max-lg:order-last">
          {days.length > 1 ? (
            <BarSeries
              id="last-services"
              title="People at the main service"
              caption={`Last ${days.length} times`}
              bars={serviceBars(days)}
              parts={PEOPLE}
              unit="People"
            />
          ) : null}
          <BirthdaysPanel today={today} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <AttentionList id="needs" title="Needs you" items={needs} />
          <EventsPanel today={today} />
        </div>
      </div>
    </div>
  );
}
