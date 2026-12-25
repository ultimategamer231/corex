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
import { schoolEnv } from "@/lib/env";
import { getSettings } from "@/lib/org";
import { roleLabel } from "@/lib/roles";
import { getSession } from "@/lib/session";
import { familyLayout, navFor } from "@/lib/shell";
import { getWaiting } from "@/lib/waiting";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { member } = await getSession();
  const [settings, waiting] = await Promise.all([getSettings(), getWaiting()]);
  const demo = demoInstance();
  const nav = navFor(member.roles, schoolEnv().edition, waiting);
  const account = demo?.accounts.find((a) => member.roles.includes(a.role));
  return (
    <>
      <Opener style="letters" name="School Management" />
      <OfflineShell
        app="school"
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
              isAdmin={member.roles.includes("super_admin")}
              orgName={settings.orgName}
            />
          )
        }
        org={{ name: settings.orgName, logoUrl: null, corexBrand: Boolean(demo) }}
        nav={nav}
        layout={familyLayout(member.roles, schoolEnv().edition) ? "tabs" : "sidebar"}
        topBarActions={
          <GlobalSearch
            search={searchAll}
            groups={[
              ["student", "Students"],
              ["page", "Pages"],
            ]}
            description="Students by name or number, and pages."
            placeholder="Name, student number or page"
          />
        }
        user={{
          displayName: member.displayName,
          roleLabel: roleLabel(member.roles, schoolEnv().edition),
        }}
      >
        {children}
      </OfflineShell>
    </>
  );
}
