import { ConfirmAction } from "@corex/product/components/confirm-action";
import { rows } from "@corex/product/queries";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Select } from "@corex/ui/components/select";
import { cn } from "@corex/ui/lib/utils";
import { FlaskConical } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { LabFieldsForm } from "@/components/lab-fields-form";
import { requireFeature } from "@/lib/feature-state";
import { draftOf, FIELD_COLUMNS } from "@/lib/lab";
import { ADMIN, LAB, LAB_SETUP } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { setLabTest } from "../actions";

export const metadata: Metadata = { title: "Tests and normal values" };

type Props = { searchParams: Promise<{ test?: string }> };

/** What each test on the price list measures. The price itself is in Settings. */
export default async function LabTestsPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(LAB_SETUP);
  await requireFeature("lab_tests");
  const { test } = await searchParams;
  const admin = memberHas(member, ADMIN);
  const services = await supabase
    .from("services")
    .select(`id, name, active, kind, lab_fields(${FIELD_COLUMNS}, position)`)
    .in("kind", admin ? ["lab", "service"] : ["lab"])
    .order("name")
    .order("position", { referencedTable: "lab_fields" })
    .then(rows);
  const tests = services.filter((s) => s.kind === "lab");
  const others = services.filter((s) => s.kind === "service" && s.active);
  const open = tests.find((t) => t.id === test) ?? tests[0];
  return (
    <>
      <PageHeader
        title="Tests and normal values"
        description="What the lab fills in for each test, and what is normal."
        actions={
          <Link
            className={buttonVariants({ variant: "secondary" })}
            href={memberHas(member, LAB) ? "/lab" : "/settings?tab=prices"}
          >
            {memberHas(member, LAB) ? "Back to the tests" : "Back to the price list"}
          </Link>
        }
      />
      <div className="grid items-start gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          {tests.length ? (
            <nav aria-label="Lab tests">
              <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-background">
                {tests.map((t) => (
                  <li key={t.id}>
                    <Link
                      className={cn(
                        "flex min-h-11 flex-col justify-center px-4 py-2",
                        t.id === open?.id && "bg-tint",
                      )}
                      href={`/lab/tests?test=${t.id}#rows`}
                      aria-current={t.id === open?.id ? "page" : undefined}
                    >
                      <span className="font-semibold text-primary">{t.name}</span>
                      <span className="text-sm text-muted">
                        {t.lab_fields.length === 0
                          ? "In words"
                          : `${t.lab_fields.length} ${t.lab_fields.length === 1 ? "row" : "rows"}`}
                        {t.active ? "" : ", hidden"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ) : null}
          {admin && others.length ? (
            <ActionForm
              action={setLabTest}
              aria-label="Move a service to the lab"
              className="rounded-xl border border-border bg-background p-5"
            >
              <input type="hidden" name="kind" value="lab" />
              <FormField
                name="id"
                label="Move a service to the lab"
                hint="Doctors then ask for it under Lab tests."
                required
              >
                <Select defaultValue="">
                  <option value="">Choose from the price list</option>
                  {others.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <div>
                <SubmitButton variant="secondary">Move</SubmitButton>
              </div>
            </ActionForm>
          ) : null}
        </div>
        {open ? (
          <section
            id="rows"
            aria-labelledby="rows-title"
            className="flex min-w-0 scroll-mt-24 flex-col gap-5 rounded-xl border border-border bg-background p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="rows-title" className="font-display text-xl font-bold">
                {open.name}
              </h2>
              {admin ? (
                <ConfirmAction
                  action={setLabTest}
                  fields={{ id: open.id, kind: "service" }}
                  triggerLabel="Not a lab test"
                  title={`Take ${open.name} out of the lab?`}
                  description="It stays on the price list as an ordinary service. Tests that were asked for and results stay."
                  confirmLabel="Take out"
                />
              ) : null}
            </div>
            <LabFieldsForm
              key={open.id}
              serviceId={open.id}
              fields={open.lab_fields.map(draftOf)}
            />
          </section>
        ) : (
          <EmptyState
            icon={<FlaskConical />}
            title="No lab tests yet"
            description={
              admin
                ? "Add them to the price list with the kind Lab test, or move a service here."
                : "The Admin adds them to the price list, with their prices."
            }
          />
        )}
      </div>
    </>
  );
}
