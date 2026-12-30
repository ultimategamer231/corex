import { ALL_CURRENCIES } from "@corex/core/money-any";
import { todayIso } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { LogoMark } from "@/components/logo-mark";
import { findBusiness } from "@/lib/business";
import { countries } from "@/lib/countries";
import { getSettings } from "@/lib/org";
import { hasAnyRole, OWNER } from "@/lib/roles";
import { getSession } from "@/lib/session";
import { showFor } from "@/lib/show";
import { words } from "@/words";
import { signOut } from "../(auth)/actions";
import { startBooks } from "./actions";

const W = words.start;
export const metadata: Metadata = { title: W.title };

/** The first page of a new client: until these questions are answered there are no books. */
export default async function StartPage() {
  const { member } = await getSession();
  if (await findBusiness()) redirect("/");
  const settings = await getSettings();
  const owner = hasAnyRole(member.roles, OWNER);
  const show = showFor("GB");
  return (
    <main id="main" tabIndex={-1} className="min-h-dvh bg-surface px-4 py-8 outline-none md:py-14">
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <div className="flex items-center gap-3">
          <LogoMark className="size-10 shrink-0" />
          <p className="font-display text-lg font-bold">{settings.orgName}</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[28px] leading-tight font-bold md:text-[32px]">
            {owner ? W.title : W.wait}
          </h1>
          <p className="text-muted">{owner ? W.about : W.waitAbout}</p>
        </div>
        {owner ? (
          <ActionForm
            action={startBooks}
            resetOnSuccess={false}
            aria-label={W.title}
            className={`${CARD} gap-5 p-4 sm:p-6`}
          >
            <FormField name="kind" label={W.kind} hint={W.kindHint} required>
              <Select defaultValue="">
                <option value="">{W.choose}</option>
                {Object.entries(W.kinds).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </FormField>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField name="country" label={W.country} required>
                <Select defaultValue="LR">
                  {countries().map(({ code, name }) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="time_zone" label={W.timeZone} required>
                <Select defaultValue={settings.timezone}>
                  {Intl.supportedValuesOf("timeZone").map((zone) => (
                    <option key={zone} value={zone}>
                      {zone.replaceAll("_", " ")}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <FormField name="currency" label={W.currency} hint={W.currencyHint} required>
              <Select defaultValue={settings.baseCurrency}>
                {ALL_CURRENCIES.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {`${code}, ${name}`}
                  </option>
                ))}
              </Select>
            </FormField>
            <div className="grid gap-5 sm:grid-cols-2">
              <FormField name="year_start" label={W.yearStart} required>
                <Select defaultValue="1">
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {show.monthName(`2026-${String(i + 1).padStart(2, "0")}-01`)}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="first_day" label={W.firstDay} hint={W.firstDayHint} required>
                <Input type="date" defaultValue={`${todayIso(settings.timezone).slice(0, 7)}-01`} />
              </FormField>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-border pt-5">
              <SubmitButton size="lg" pendingLabel={W.beginning}>
                {W.begin}
              </SubmitButton>
              <p className="max-w-sm text-sm text-muted">{W.fixed}</p>
            </div>
          </ActionForm>
        ) : null}
        <form action={signOut}>
          <Button type="submit" variant="ghost">
            {words.menu.signOut}
          </Button>
        </form>
      </div>
    </main>
  );
}
