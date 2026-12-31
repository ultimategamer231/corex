import { appAddress } from "@corex/product/address";
import { greeting, todayIso } from "@corex/product/format";
import { cookies } from "next/headers";
import { after } from "next/server";
import { AccountantHomePage } from "@/components/home/accountant-home";
import { OwnerHomePage } from "@/components/home/owner-home";
import { StaffHomePage } from "@/components/home/staff-home";
import { PageHeader } from "@/components/page-head";
import { getBusiness, getShow } from "@/lib/business";
import { countMonths } from "@/lib/costs";
import { deliverAll } from "@/lib/deliver";
import { getSettings } from "@/lib/org";
import { makeDueNow } from "@/lib/repeating";
import { MANAGER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { VIEW_COOKIE, viewFor } from "@/lib/view";
import { words } from "@/words";

const W = words.home;

export default async function HomePage() {
  const [session, business, settings, show, store] = await Promise.all([
    getSession(),
    getBusiness(),
    getSettings(),
    getShow(),
    cookies(),
  ]);
  const today = todayIso(settings.timezone);
  // What repeats is there when the office comes, also without the daily job (FIN-22).
  if (memberHas(session.member, MANAGER) && (await makeDueNow(session.supabase, today)) > 0) {
    // Those that go out by email leave after the page is there.
    const address = await appAddress();
    after(() => deliverAll(address, 20_000));
  }
  if (memberHas(session.member, MANAGER)) await countMonths(session.supabase, today);
  const view = viewFor(session.member.roles, store.get(VIEW_COOKIE)?.value);
  if (view === "accountant")
    return <AccountantHomePage session={session} business={business} today={today} />;
  const hello = { "Good morning": W.morning, "Good afternoon": W.afternoon }[
    greeting(new Date(), settings.timezone)
  ];
  const name = session.member.displayName.split(" ")[0] ?? "";
  return (
    <>
      <PageHeader title={(hello ?? W.evening)(name)} description={show.longDay(today)} />
      {view === "owner" ? (
        <OwnerHomePage session={session} business={business} />
      ) : (
        <StaffHomePage session={session} />
      )}
    </>
  );
}
