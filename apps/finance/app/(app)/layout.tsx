import { DEMO_TOURS } from "@corex/core/demo-tours";
import { Opener } from "@corex/ui/components/opener";
import { GlobalSearch } from "@corex/ui/shell";
import type * as React from "react";
import { enterDemo, signOut } from "../(auth)/actions";
import { searchAll } from "./search-actions";
import { syncOutbox } from "./sync-actions";
import { DemoBar } from "@corex/product/components/demo-bar";
import { OfflineShell } from "@corex/product/components/offline-shell";
import { SubscriptionNotice } from "@corex/product/components/subscription-notice";
import { quoteUrl } from "@corex/product/demo";
import { demoInstance } from "@/lib/demo";
import { getSettings } from "@/lib/org";
import { roleLabel } from "@/lib/roles";
import { getSession } from "@/lib/session";
import { navFor } from "@/lib/shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { member } = await getSession();
  const settings = await getSettings();
  const demo = demoInstance();
  const nav = navFor(member.roles);
  const account = demo?.accounts.find((a) => member.roles.includes(a.role));
  return (
    <>
      <Opener style="work" />
      <OfflineShell
        app="finance"
        userId={member.userId}
        sync={syncOutbox}
        signOut={signOut}
        banner={
          demo && account ? (
            <DemoBar
              demo={demo.name}
              orgName={demo.orgName}
              accounts={demo.accounts.map(({ slug, label, name }) => ({ slug, label, name }))}
              current={account.slug}
              stops={DEMO_TOURS[demo.name][account.slug] ?? []}
              quoteUrl={quoteUrl(demo)}
              enter={enterDemo}
            />
          ) : (
            <SubscriptionNotice
              isAdmin={member.roles.some((r) => r === "owner" || r === "admin")}
              orgName={settings.orgName}
            />
          )
        }
        org={{ name: settings.orgName, logoUrl: null, corexBrand: Boolean(demo) }}
        nav={nav}
        topBarActions={
          <GlobalSearch
            search={searchAll}
            groups={[
              ["party", "Customers and vendors"],
              ["invoice", "Invoices"],
              ["page", "Pages"],
            ]}
            description="Customers, vendors, invoice numbers and pages."
            placeholder="Name, invoice number or page"
          />
        }
        user={{ displayName: member.displayName, roleLabel: roleLabel(member.roles) }}
      >
        {children}
      </OfflineShell>
    </>
  );
}
