import { formatPhone } from "@corex/core/phone";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows, selectAll } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { PackageSearch, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import { GiveBack } from "@/components/give-back";
import { Pills } from "@/components/pills";
import { ProblemFields } from "@/components/problem-form";
import { shortDay } from "@/lib/days";
import { requireFeature } from "@/lib/feature-state";
import { CLEANERS, DESK, OFFICE } from "@/lib/roles";
import { byNumber } from "@/lib/rooms";
import { memberHas, requireRoles } from "@/lib/session";
import { staffNames } from "@/lib/staff";
import { foundThing } from "../house-actions";
import { giveAway, setKeptAt } from "./actions";

export const metadata: Metadata = { title: "Lost and found" };

export default async function FoundPage({
  searchParams,
}: {
  searchParams: Promise<{ show?: string }>;
}) {
  const { supabase, member } = await requireRoles(CLEANERS);
  await requireFeature("lost_found");
  const desk = memberHas(member, DESK);
  const office = memberHas(member, OFFICE);
  const done = desk && (await searchParams).show === "done";
  const [rooms, here, closed, nameOf] = await Promise.all([
    supabase.rpc("house_rooms").then(rows),
    // The housekeeper reads only what they found themselves (HOT-10).
    selectAll((from, to) =>
      supabase
        .from("found_things")
        .select("*")
        .eq("state", "here")
        .order("found_at", { ascending: false })
        .order("id")
        .range(from, to),
    ),
    done
      ? supabase
          .from("found_things")
          .select("*")
          .neq("state", "here")
          .order("closed_at", { ascending: false })
          .limit(100)
          .then(rows)
      : [],
    desk ? staffNames(supabase) : null,
  ]);
  const list = done ? closed : here;
  const owners =
    desk && !done && here.length > 0
      ? await supabase.rpc("likely_owners", { p_ids: here.map((f) => f.id) }).then(rows)
      : [];
  const roomName = (id: string | null) => rooms.find((r) => r.id === id)?.number;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Lost and found"
        description={
          desk ? "What guests left behind, and who got it back" : "What you found, until it is back"
        }
        actions={
          <FormDialog
            variant="accent"
            trigger={
              <>
                <Plus aria-hidden="true" />I found something
              </>
            }
            title="I found something"
            description="Bring it to the front desk. They look for the guest."
            action={foundThing}
          >
            <ProblemFields about="found" rooms={[...rooms].sort(byNumber)} />
          </FormDialog>
        }
      />
      {desk ? (
        <div className="mb-5">
          <Pills
            label="Show"
            items={[
              { href: "/found", label: "Still here", count: here.length, active: !done },
              { href: "/found?show=done", label: "Gone", active: done },
            ]}
          />
        </div>
      ) : null}
      {list.length === 0 ? (
        <EmptyState
          icon={<PackageSearch />}
          title={done ? "Nothing given back yet" : "Nothing is here"}
          description="Write down what a guest left in a room, with the room. The front desk sees who slept there."
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((f) => {
            const where = f.place ?? `Room ${roomName(f.room_id) ?? ""}`;
            const last = owners.filter((o) => o.thing_id === f.id);
            return (
              <li
                key={f.id}
                className="flex flex-col gap-3 rounded-xl border border-border-strong/40 bg-background p-4 md:flex-row md:items-center"
              >
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold wrap-anywhere">{f.what}</h2>
                  <p className="text-[15px] text-ink-soft">
                    {where}, {shortDay(f.found_at.slice(0, 10))}
                    {nameOf ? `, found by ${nameOf(f.found_by)}` : ""}
                  </p>
                  {f.state === "here" ? (
                    <>
                      {f.kept_at ? <p className="text-[15px]">It is here: {f.kept_at}</p> : null}
                      {last.length > 0 ? (
                        <p className="text-[15px]">
                          Slept there:{" "}
                          {last.map((o, i) => (
                            <span key={o.guest_id}>
                              {i > 0 ? "; " : ""}
                              <Link
                                href={`/guests/${o.guest_id}`}
                                className="font-semibold text-primary underline underline-offset-4"
                              >
                                {o.name}
                              </Link>
                              {o.phone ? `, ${formatPhone(o.phone)}` : ""}
                            </span>
                          ))}
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <p className="flex flex-wrap items-center gap-2 text-[15px]">
                      <Badge variant={f.state === "back" ? "brand" : "neutral"}>
                        {f.state === "back" ? `Back with ${f.given_to}` : "Given away"}
                      </Badge>
                      <span className="wrap-anywhere">
                        {f.closed_note ? `${f.closed_note}. ` : ""}
                        {nameOf ? nameOf(f.closed_by) : ""},{" "}
                        {shortDay((f.closed_at ?? "").slice(0, 10))}
                      </span>
                    </p>
                  )}
                </div>
                {desk && f.state === "here" ? (
                  <div className="flex flex-wrap gap-2 md:justify-end">
                    <GiveBack
                      id={f.id}
                      what={f.what}
                      owners={last.map((o) => ({ id: o.guest_id, name: o.name }))}
                    />
                    <FormDialog
                      size="sm"
                      trigger={
                        <>
                          Where it is<span className="sr-only"> {f.what}</span>
                        </>
                      }
                      title="Where is it now?"
                      description={f.what}
                      action={setKeptAt}
                    >
                      <input type="hidden" name="id" value={f.id} />
                      <FormField name="kept_at" label="Place" required>
                        <Input
                          maxLength={80}
                          autoComplete="off"
                          defaultValue={f.kept_at ?? ""}
                          placeholder="For example: the safe"
                        />
                      </FormField>
                    </FormDialog>
                    {office ? (
                      <ConfirmAction
                        action={giveAway}
                        fields={{ id: f.id }}
                        triggerVariant="ghost"
                        triggerLabel={
                          <>
                            Nobody came<span className="sr-only"> for {f.what}</span>
                          </>
                        }
                        title="Nobody came for it?"
                        description="It leaves the list. Your name and what happened to it stay."
                        reasonLabel="What happened to it?"
                        confirmLabel="Write it down"
                        variant="primary"
                      />
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
