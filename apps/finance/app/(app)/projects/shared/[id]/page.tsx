import { todayIso } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/action-form";
import { CARD } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { PartNote } from "@/components/part-note";
import { OnePress, SideCard } from "@/components/selling/side";
import { SharedForm } from "@/components/shared-costs/shared-form";
import { State } from "@/components/state";
import { getBusiness, getShow } from "@/lib/business";
import { plainNumber } from "@/lib/form-starts";
import { keyText, loadShared } from "@/lib/grants";
import { loadLabels } from "@/lib/labels";
import { getSettings } from "@/lib/org";
import { requirePartPage } from "@/lib/part-page";
import { words } from "@/words";
import { finishShared } from "../actions";

const W = words.shared;
export const metadata: Metadata = { title: W.title };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> };

/** One shared cost: every key it had, and a new one from a day on (FIN-61). */
export default async function SharedCostPage({ params, searchParams }: Props) {
  const { supabase, office, only } = await requirePartPage("projects");
  const [{ id }, query, show, { country }, { timezone }] = await Promise.all([
    params,
    searchParams,
    getShow(),
    getBusiness(),
    getSettings(),
  ]);
  if (!isUuid(id)) notFound();
  const [cost] = await loadShared(supabase, [id]);
  const now = cost?.keys[0];
  if (!cost || !now) notFound();
  const { projects } = await loadLabels(
    supabase,
    now.parts.map((p) => p.project),
  );
  const today = todayIso(timezone);
  const open = cost.state === "open";
  const month = `${today.slice(0, 7)}-01`;
  return (
    <>
      <PageHeader
        title={cost.name}
        description={cost.note ?? undefined}
        back={{ href: "/projects/shared", label: W.title }}
        sign={open ? undefined : <State look="quiet">{W.notInUse}</State>}
      />
      {only ? <PartNote part="projects" /> : null}
      {query.done === "saved" ? (
        <Alert tone="success" className="mb-5">
          {W.saved}
        </Alert>
      ) : null}
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <section className={`${CARD} divide-y divide-border`} aria-label={W.how}>
            {cost.keys.map((k, i) => (
              <div key={k.from} className="px-4 py-3.5 sm:px-6">
                <p className="text-sm text-muted">
                  {i === 0 ? W.since(show.day(k.from)) : `${W.earlier}, ${show.day(k.from)}`}
                </p>
                <p className={i === 0 ? "font-semibold" : undefined}>{keyText(k.parts, show)}</p>
              </div>
            ))}
          </section>
          {office && open ? (
            <section aria-labelledby="change">
              <h2 id="change" className="mb-3 text-lg font-semibold">
                {W.edit}
              </h2>
              <SharedForm
                key={now.from}
                id={id}
                name={cost.name}
                note={cost.note ?? ""}
                from={now.from > month ? now.from : month}
                parts={now.parts.map((p) => ({
                  project: p.project,
                  share: plainNumber(p.share, country),
                }))}
                projects={projects.map(({ id: project, name }) => ({ id: project, name }))}
                country={country}
                editing
              />
            </section>
          ) : null}
        </div>
        {office ? (
          <SideCard title={words.menu.more}>
            {open ? (
              <ConfirmAction
                action={finishShared}
                fields={{ id, done: "yes" }}
                triggerLabel={W.finish}
                triggerSize="md"
                title={W.finishAsk}
                description={W.finishAbout}
                confirmLabel={W.finish}
                variant="primary"
              />
            ) : (
              <OnePress action={finishShared} fields={{ id, done: "no" }} variant="secondary">
                {W.reopen}
              </OnePress>
            )}
          </SideCard>
        ) : null}
      </div>
    </>
  );
}
