import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { LeaveForm } from "@/components/things/leave-form";
import { getShow } from "@/lib/business";
import { loadCounterparties } from "@/lib/finance";
import { loadFormBasics, loadPlaces, usualPlace } from "@/lib/money-forms";
import { requirePartPage } from "@/lib/part-page";
import { words } from "@/words";

const W = words.things;
export const metadata: Metadata = { title: W.leave };
type Props = { params: Promise<{ id: string }> };

export default async function LeavePage({ params }: Props) {
  const { supabase, office, member } = await requirePartPage("things");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  if (!office) redirect(`/owned/${id}`);
  const [thing, basics, show, places, people] = await Promise.all([
    supabase
      .from("thing_list")
      .select("name, worth_minor, state, booked_on")
      .eq("id", id)
      .maybeSingle()
      .then(rows),
    loadFormBasics(),
    getShow(),
    loadPlaces(supabase, false),
    loadCounterparties(supabase),
  ]);
  if (!thing) notFound();
  if (thing.state !== "running" && thing.state !== "done") redirect(`/owned/${id}`);
  return (
    <>
      <PageHeader
        title={W.leaveTitle(thing.name ?? "")}
        description={W.leaveAbout}
        back={{ href: `/owned/${id}`, label: thing.name ?? W.back }}
      />
      <LeaveForm
        id={id}
        moneyId={crypto.randomUUID()}
        worth={show.money(thing.worth_minor, basics.main)}
        places={places}
        usual={await usualPlace(supabase, member.userId, places)}
        people={people
          .filter((c) => c.active && c.type !== "vendor")
          .map(({ id: person, name }) => ({ id: person, name }))}
        first={thing.booked_on ?? basics.today}
        today={basics.today}
        main={basics.main}
      />
    </>
  );
}
