import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Input } from "@corex/ui/components/input";
import type { Metadata } from "next";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { LookForm } from "@/components/settings/look-form";
import { getBusiness } from "@/lib/business";
import { demoInstance } from "@/lib/demo";
import type { PayDetail } from "@/lib/document";
import { logoData } from "@/lib/documents";
import { DOCUMENT_NUMBERS, exampleInvoice, loadLook } from "@/lib/look";
import { partState } from "@/lib/parts";
import { getSettings } from "@/lib/org";
import { OWNER } from "@/lib/roles";
import { daysAfter } from "@/lib/form-starts";
import { loadSellingSettings, loadTaxes } from "@/lib/selling";
import { requireRoles } from "@/lib/session";
import { rateOn } from "@/lib/tax-rates";
import { words } from "@/words";
import { saveNumbers } from "../selling-actions";

const W = words.setup;
const D = W.documents;
export const metadata: Metadata = { title: D.title };

export default async function DocumentsPage() {
  const { supabase } = await requireRoles(OWNER);
  const [look, business, settings, selling, taxes, seller, pay, numbers] = await Promise.all([
    loadLook(supabase),
    getBusiness(),
    getSettings(),
    loadSellingSettings(supabase),
    loadTaxes(supabase),
    supabase
      .from("settings")
      .select("org_name, address, phone, email, letterhead_text, logo_path")
      .single()
      .then(rows),
    supabase
      .from("pay_details")
      .select("kind, company, holder, number, note")
      .eq("state", "confirmed")
      .order("created_at")
      .then(rows),
    supabase.rpc("next_numbers").then(rows),
  ]);
  const orders =
    (await partState("stock")) === "on"
      ? (numbers.find((n) => n.kind === "order")?.next ?? 1)
      : null;
  const date = todayIso(settings.timezone);
  const tax = rateOn(
    taxes.find((t) => t.active),
    date,
  );
  const example = exampleInvoice({
    look,
    pay: pay as PayDetail[],
    seller: {
      name: seller.org_name,
      address: seller.address,
      phone: seller.phone,
      email: seller.email,
      tagline: seller.letterhead_text,
      logo: seller.logo_path,
      tax_number: null,
    },
    tax: tax && { name: tax.name, percent: Number(tax.percent) },
    currency: business.main_currency,
    country: business.country,
    date,
    due: daysAfter(date, selling.pay_days),
  });
  return (
    <>
      <PageHeader
        title={D.title}
        description={D.about}
        back={{ href: "/settings", label: W.back }}
      />
      {demoInstance() ? (
        <Alert tone="info" className="mb-5">
          {W.demo}
        </Alert>
      ) : null}
      <LookForm example={example} logo={await logoData(seller.logo_path)} />
      <section aria-labelledby="numbers" className={`${CARD} mt-6 max-w-3xl p-4 sm:p-6`}>
        <h2 id="numbers" className="font-display text-[19px] font-bold">
          {D.numbers}
        </h2>
        <p className="mt-1 mb-4 text-muted">{D.numbersAbout}</p>
        <ActionForm action={saveNumbers} resetOnSuccess={false} aria-label={D.numbers}>
          <div className="grid gap-5 sm:grid-cols-2">
            {DOCUMENT_NUMBERS.map((kind) => {
              const next = numbers.find((n) => n.kind === kind)?.next ?? 1;
              return (
                <fieldset key={kind} className="grid grid-cols-2 gap-3">
                  <legend className="mb-1.5 font-semibold">{D.kinds[kind]}</legend>
                  <input type="hidden" name={`${kind}_was`} value={next} />
                  <FormField name={`${kind}_prefix`} label={D.prefix}>
                    <Input
                      maxLength={10}
                      autoComplete="off"
                      defaultValue={look[`${kind}_prefix`]}
                      className="uppercase"
                    />
                  </FormField>
                  <FormField name={`${kind}_next`} label={D.next} required>
                    <Input
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={9}
                      defaultValue={next}
                      className="tabular-nums"
                    />
                  </FormField>
                </fieldset>
              );
            })}
            {orders ? (
              <fieldset className="grid grid-cols-2 gap-3">
                <legend className="mb-1.5 font-semibold">{D.kinds.order}</legend>
                <input type="hidden" name="order_was" value={orders} />
                <FormField name="order_next" label={D.next} required className="col-start-2">
                  <Input
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={9}
                    defaultValue={orders}
                    className="tabular-nums"
                  />
                </FormField>
              </fieldset>
            ) : null}
          </div>
          <div>
            <SubmitButton>{W.save}</SubmitButton>
          </div>
        </ActionForm>
      </section>
    </>
  );
}
