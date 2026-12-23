import { ConfirmAction } from "@corex/product/components/confirm-action";
import { date } from "@corex/product/format";
import { buttonVariants } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { UserPlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { draftName, readDraft, STEP_LABEL, STEPS } from "@/lib/admission";
import { requireEdition } from "@/lib/edition";
import { getSettings } from "@/lib/org";
import { rows } from "@/lib/queries";
import { REGISTRAR } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { discardAdmission } from "./actions";

export const metadata: Metadata = { title: "Admissions" };

export default async function AdmissionsPage() {
  const { supabase } = await requireRoles(REGISTRAR);
  requireEdition("highschool");
  const [settings, drafts, latest] = await Promise.all([
    getSettings(),
    supabase
      .from("admission_drafts")
      .select("id, data, step, updated_at")
      .order("updated_at", { ascending: false })
      .order("id")
      .limit(50)
      .then(rows),
    supabase
      .from("student_directory")
      .select("id, student_number, first_name, last_name, class")
      .order("student_number", { ascending: false })
      .limit(10)
      .then(rows),
  ]);
  return (
    <>
      <PageHeader
        title="Admissions"
        description="Start an admission, or finish one that was started."
        actions={
          <Link href="/admissions/new" className={buttonVariants({ variant: "accent" })}>
            <UserPlus aria-hidden="true" />
            Admit a student
          </Link>
        }
      />
      <div className="grid items-start gap-4 md:gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Panel id="unfinished" title="Not finished yet">
          {drafts.length === 0 ? (
            <p className="text-muted">Every admission that was started is finished.</p>
          ) : (
            <ul className="-my-3 divide-y divide-border-subtle">
              {drafts.map((d) => {
                const draft = readDraft(d.data);
                const step = STEPS[d.step - 1] ?? "student";
                const name = draftName(draft);
                return (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold wrap-anywhere">{name}</span>
                      <span className="text-sm text-muted">
                        Step {d.step} of {STEPS.length}, {STEP_LABEL[step].toLowerCase()}. Last
                        saved {date(d.updated_at, settings.timezone)}
                      </span>
                    </span>
                    <span className="flex gap-2">
                      <ConfirmAction
                        action={discardAdmission}
                        fields={{ draft_id: d.id }}
                        triggerLabel="Remove"
                        title={`Remove the admission of ${name}?`}
                        description="What was typed is deleted. The student is not admitted."
                        confirmLabel="Remove"
                      />
                      <Link
                        href={`/admissions/${d.id}`}
                        className={buttonVariants({ variant: "primary", size: "sm" })}
                      >
                        Continue<span className="sr-only"> with {name}</span>
                      </Link>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel
          id="latest"
          title="Admitted last"
          link={{ href: "/students", label: "All students" }}
        >
          <ul className="-my-2 divide-y divide-border-subtle">
            {latest.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3">
                <Link
                  href={`/students/${s.id ?? ""}`}
                  className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
                >
                  {s.first_name} {s.last_name}
                </Link>
                <span className="text-sm whitespace-nowrap text-muted">{s.class ?? "-"}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </>
  );
}
