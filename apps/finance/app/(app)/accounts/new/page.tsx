import { todayIso } from "@corex/product/format";
import type { Metadata } from "next";
import { AccountForm } from "@/components/money/account-form";
import { PageHeader } from "@/components/page-head";
import { getBusiness } from "@/lib/business";
import { getSettings } from "@/lib/org";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.accounts;
export const metadata: Metadata = { title: W.add };

export default async function NewAccountPage() {
  await requireRoles(MANAGER);
  const [settings, business] = await Promise.all([getSettings(), getBusiness()]);
  const main = business.main_currency;
  return (
    <>
      <PageHeader
        title={W.add}
        description={W.addAbout}
        back={{ href: "/accounts", label: W.title }}
      />
      <AccountForm
        id={crypto.randomUUID()}
        main={main}
        currencies={[...new Set<string>([main, ...settings.enabledCurrencies])]}
        today={todayIso(settings.timezone)}
      />
    </>
  );
}
