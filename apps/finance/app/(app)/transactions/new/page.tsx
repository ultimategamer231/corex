import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MoneyForm } from "@/components/money/money-form";
import { GiveForm, MoveForm } from "@/components/money/move-forms";
import { PageHeader } from "@/components/page-head";
import { PendingEntries } from "@/components/pending";
import { loadFormBasics, loadMoneyChoices, loadPlaces, usualPlace } from "@/lib/money-forms";
import { MANAGER, RECORDERS } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { loadStaffList } from "@/lib/staff";
import { words } from "@/words";

const W = words.money;
export const metadata: Metadata = { title: W.title };

const KINDS = { income: "in", expense: "out", transfer: "transfer", give: "give" } as const;
type Props = {
  searchParams: Promise<{
    type?: string;
    from?: string;
    to?: string;
    project?: string;
    category?: string;
  }>;
};

export default async function NewEntryPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(RECORDERS);
  const { type, from, to, project, category } = await searchParams;
  const kind = Object.entries(KINDS).find(([name]) => name === type)?.[1];
  const manager = memberHas(member, MANAGER);
  if (!kind || ((kind === "transfer" || kind === "give") && !manager)) notFound();
  const [basics, places] = await Promise.all([
    loadFormBasics(),
    loadPlaces(supabase, kind === "out" || kind === "transfer"),
  ]);
  const shared = { ...basics, places, id: crypto.randomUUID() };
  const known = (id: string | undefined) => places.find((p) => p.id === id)?.id;
  const usual = known(from) ?? (await usualPlace(supabase, member.userId, places));
  const head = (
    <PageHeader
      title={W.forms[kind]}
      description={
        kind === "transfer" ? W.transferAbout : kind === "give" ? W.giveAbout : undefined
      }
      back={{ href: "/transactions", label: W.title }}
    />
  );
  if (kind === "give")
    return (
      <>
        {head}
        <GiveForm {...shared} staff={await loadStaffList(supabase)} from={usual} />
      </>
    );
  if (kind === "transfer")
    return (
      <>
        {head}
        <MoveForm
          {...shared}
          start={{
            from: known(from) ?? "",
            to: known(to) ?? "",
            amount: "",
            arrived: "",
            fee: "",
            date: basics.today,
            memo: "",
          }}
        />
      </>
    );
  const choices = await loadMoneyChoices(supabase, kind);
  const chosen = choices.labels.projects.find((p) => p.id === project);
  return (
    <>
      {head}
      <div className="mb-5 max-w-5xl empty:hidden">
        <PendingEntries />
      </div>
      <MoneyForm
        {...shared}
        {...choices}
        kind={kind}
        start={{
          account: usual,
          amount: "",
          parts: [
            {
              account: choices.categories.find((c) => c.id === category)?.id ?? "",
              amount: "",
              tax: "",
              taxAmount: "",
              ...(chosen ? { project: chosen.id, branch: chosen.branch } : {}),
            },
          ],
          person: "",
          date: basics.today,
          memo: "",
          reference: "",
        }}
      />
    </>
  );
}
