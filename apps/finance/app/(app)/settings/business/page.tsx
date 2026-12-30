import { currencyInfo } from "@corex/core/money-any";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { DemoNote } from "@/components/settings/demo-note";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { MANAGER, OWNER } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";
import { saveBasis, saveSettings, saveYear } from "../actions";

const W = words.setup;
const B = W.business;
export const metadata: Metadata = { title: B.title };

/** Name and address, how reports count, and what was set at the start. */
export default async function BusinessPage() {
  const { member } = await requireRoles(MANAGER);
  const [business, settings, show] = await Promise.all([getBusiness(), getSettings(), getShow()]);
  const facts = [
    [
      B.country,
      new Intl.DisplayNames("en", { type: "region" }).of(business.country) ?? business.country,
    ],
    [B.currency, `${currencyInfo(business.main_currency).name} (${business.main_currency})`],
    [B.firstDay, show.day(business.books_start)],
  ] as const;
  return (
    <>
      <PageHeader
        title={B.title}
        description={B.about}
        back={{ href: "/settings", label: W.back }}
      />
      <DemoNote />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        {memberHas(member, OWNER) ? (
          <Card className="p-4 sm:p-6" aria-labelledby="details">
            <h2 id="details" className="mb-4 font-display text-[19px] font-bold">
              {B.details}
            </h2>
            <ActionForm action={saveSettings} resetOnSuccess={false} aria-label={B.details}>
              <FormField name="org_name" label={B.name} required>
                <Input defaultValue={settings.orgName} maxLength={160} />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField name="phone" label={B.phone}>
                  <Input type="tel" defaultValue={settings.phone ?? ""} />
                </FormField>
                <FormField name="email" label={B.email}>
                  <Input type="email" defaultValue={settings.email ?? ""} />
                </FormField>
              </div>
              <FormField name="address" label={B.address}>
                <Input defaultValue={settings.address ?? ""} />
              </FormField>
              <FormField name="letterhead_text" label={B.line} hint={B.lineHint}>
                <Input defaultValue={settings.letterheadText ?? ""} />
              </FormField>
              <div>
                <SubmitButton>{W.save}</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        ) : null}
        <div className="flex flex-col gap-5">
          <Card className="gap-5 p-4 sm:p-6" aria-labelledby="counting">
            <h2 id="counting" className="font-display text-[19px] font-bold">
              {B.counting}
            </h2>
            <ActionForm action={saveBasis} resetOnSuccess={false} aria-label={B.basis}>
              <FormField name="basis" label={B.basis} hint={B.basisHint} required>
                <Select defaultValue={business.report_basis}>
                  <option value="billed">{words.reports.bases.billed}</option>
                  <option value="paid">{words.reports.bases.paid}</option>
                </Select>
              </FormField>
              <div>
                <SubmitButton variant="secondary">{W.save}</SubmitButton>
              </div>
            </ActionForm>
            {memberHas(member, ["owner"]) ? (
              <ActionForm action={saveYear} resetOnSuccess={false} aria-label={B.year}>
                <FormField name="month" label={B.year} hint={B.yearHint} required>
                  <Select defaultValue={String(business.year_first_month)}>
                    {Array.from({ length: 12 }, (_x, i) => (
                      <option key={i} value={i + 1}>
                        {show.monthName(`2026-${String(i + 1).padStart(2, "0")}-01`)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <div>
                  <SubmitButton variant="secondary">{W.save}</SubmitButton>
                </div>
              </ActionForm>
            ) : null}
          </Card>
          <Card className="p-4 sm:p-6" aria-labelledby="fixed">
            <h2 id="fixed" className="font-display text-[19px] font-bold">
              {B.fixed}
            </h2>
            <dl className="mt-2 divide-y divide-border">
              {facts.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4 py-2.5">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-right font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
