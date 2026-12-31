import { todayIso } from "@corex/product/format";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-head";
import { ThingForm } from "@/components/things/thing-form";
import { getBusiness, getShow } from "@/lib/business";
import { loadLabels } from "@/lib/labels";
import { getSettings } from "@/lib/org";
import { requirePartPage } from "@/lib/part-page";
import { loadToList, lostOpen, sourceKey } from "@/lib/things";
import { words } from "@/words";

const W = words.things;
export const metadata: Metadata = { title: W.form };
type Props = { searchParams: Promise<{ what?: string }> };

export default async function ListThingPage({ searchParams }: Props) {
  const { supabase, office } = await requirePartPage("things");
  if (!office) redirect("/owned");
  const [{ what }, business, show, settings, waiting, labels] = await Promise.all([
    searchParams,
    getBusiness(),
    getShow(),
    getSettings(),
    loadToList(supabase),
    loadLabels(supabase),
  ]);
  const chosen = waiting.find((w) => sourceKey(w) === what);
  if (!chosen) redirect("/owned");
  const main = business.main_currency;
  const since = chosen.source_kind === "bill" || chosen.source_kind === "money";
  return (
    <>
      <PageHeader
        title={W.form}
        description={W.formOf(
          chosen.name,
          show.money(chosen.open_minor, main),
          show.day(chosen.day),
        )}
        back={{ href: "/owned", label: W.back }}
      />
      <ThingForm
        id={crypto.randomUUID()}
        source={sourceKey(chosen)}
        bought={{ name: chosen.name, day: chosen.day, open: chosen.open_minor }}
        branches={labels.branches}
        // Something bought since the books began has lost nothing before them.
        lostBefore={since ? 0 : await lostOpen(supabase, todayIso(settings.timezone))}
        main={main}
        country={business.country}
      />
    </>
  );
}
