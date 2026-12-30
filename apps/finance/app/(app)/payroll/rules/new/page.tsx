import { todayIso } from "@corex/product/format";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { RuleForm } from "@/components/payroll/rule-form";
import { getBusiness, getShow } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { requirePayroll } from "@/lib/payroll-access";
import { monthNames } from "@/lib/payroll";
import { loadCurrencies } from "@/lib/sale-form";
import { words } from "@/words";

const W = words.payroll;
export const metadata: Metadata = { title: W.ruleNew };

export default async function NewRulePage() {
  const { change } = await requirePayroll();
  if (!change) notFound();
  const [business, settings, currencies, show] = await Promise.all([
    getBusiness(),
    getSettings(),
    loadCurrencies(),
    getShow(),
  ]);
  return (
    <>
      <PageHeader
        title={W.ruleNew}
        description={W.rulesNote}
        back={{ href: "/payroll/components", label: W.rulesTitle }}
      />
      <Card className="max-w-3xl p-4 sm:p-6">
        <RuleForm
          id={crypto.randomUUID()}
          known={false}
          currencies={currencies}
          months={monthNames(show)}
          start={{
            name: "",
            authority: "",
            kind: "",
            owed: "",
            active: true,
            from: todayIso(settings.timezone).slice(0, 7),
            currency: business.main_currency,
            steps: [],
            period: "year",
            way: "month",
            first_month: business.year_first_month,
            settle: false,
            employee: "",
            employer: "",
            ceiling: "",
            counts_on: "all",
            lowers_tax: false,
            due_day: "",
            source: "",
          }}
        />
      </Card>
    </>
  );
}
