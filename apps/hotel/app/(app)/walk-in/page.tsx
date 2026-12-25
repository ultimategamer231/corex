import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { Back } from "@/components/bits";
import { must } from "@/lib/action";
import { getPayers } from "@/lib/company-data";
import { addDays } from "@/lib/days";
import { getFeatures } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { DESK } from "@/lib/roles";
import { getRules } from "@/lib/rules";
import { requireRoles } from "@/lib/session";
import { getToday } from "@/lib/today";
import { getOffers } from "../bookings/offers";
import { WalkInForm } from "./walk-in-form";

export const metadata: Metadata = { title: "Walk-in guest" };

export default async function WalkInPage() {
  const { supabase } = await requireRoles(DESK);
  must(await supabase.rpc("catch_up"));
  const today = await getToday();
  const [offers, { baseCurrency }, rules, { on }, payers] = await Promise.all([
    getOffers(today, addDays(today, 1), false),
    getSettings(),
    getRules(),
    getFeatures(),
    getPayers(),
  ]);
  return (
    <>
      <Back href="/today">Front desk</Back>
      <PageHeader title="Walk-in guest" description="A guest at the door, without a booking" />
      <WalkInForm
        today={today}
        offers={offers}
        currency={baseCurrency}
        dayUseHours={rules.day_use_hours}
        payers={payers}
        askId={on.has("id_numbers")}
      />
    </>
  );
}
