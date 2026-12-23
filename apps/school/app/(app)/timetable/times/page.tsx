import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Panel } from "@corex/ui/components/dashboard";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { requireEdition } from "@/lib/edition";
import { clock } from "@/lib/home";
import { rows } from "@/lib/queries";
import { REGISTRAR } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { removeTime, saveTime } from "../actions";
import { EditTime } from "./edit-time";

export const metadata: Metadata = { title: "Lesson times" };

/** When lessons and breaks start and end; the same for every class and day. */
export default async function LessonTimesPage() {
  requireEdition("highschool");
  const { supabase } = await requireRoles(REGISTRAR);
  const times = await supabase
    .from("school_periods")
    .select("id, name, starts_at, ends_at, is_break")
    .order("starts_at")
    .then(rows);
  return (
    <>
      <Link
        href="/timetable"
        className="mb-1 inline-flex min-h-11 items-center gap-2 font-semibold text-primary"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Timetable
      </Link>
      <PageHeader title="Lesson times" description="The same for every class and every day." />
      <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Panel id="times" title="The school day">
          {times.length === 0 ? (
            <p className="text-muted">Nothing yet. Start with the first lesson.</p>
          ) : (
            <ul className="-my-2 divide-y divide-border-subtle">
              {times.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <span className="font-semibold">{t.name}</span>
                    <span className="block text-sm text-muted">
                      {clock(t.starts_at)} to {clock(t.ends_at)}
                      {t.is_break ? ", no lessons" : ""}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <EditTime time={t} />
                    <ConfirmAction
                      action={removeTime}
                      fields={{ id: t.id }}
                      triggerLabel="Remove"
                      title={`Remove ${t.name}?`}
                      description="This works only when no class has a lesson at this time."
                      confirmLabel="Remove"
                    />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel id="add-time" title="Add a time">
          <ActionForm action={saveTime} aria-label="Add a time">
            <FormField name="name" label="Name" required>
              <Input placeholder="1st lesson" maxLength={40} />
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField name="starts_at" label="Starts" required>
                <Input type="time" />
              </FormField>
              <FormField name="ends_at" label="Ends" required>
                <Input type="time" />
              </FormField>
            </div>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="is_break" value="yes" className="size-5" />
              Break, no lessons
            </label>
            <SubmitButton className="self-start">Add time</SubmitButton>
          </ActionForm>
        </Panel>
      </div>
    </>
  );
}
