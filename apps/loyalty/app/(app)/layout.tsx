import { DEMO_TOURS } from "@corex/core/demo-tours";
import { Opener } from "@corex/ui/components/opener";
import { DemoBar } from "@corex/product/components/demo-bar";
import { OfflineShell } from "@corex/product/components/offline-shell";
import { SubscriptionNotice } from "@corex/product/components/subscription-notice";
import { quoteUrl } from "@corex/product/demo";
import { GlobalSearch } from "@corex/ui/shell";
import type * as React from "react";
import { OfflineApp } from "@/components/offline-app";
import { demoInstance } from "@/lib/demo";
import { framed } from "@/lib/framed";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { MANAGER, roleLabel } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";
import { enterDemo, signOut } from "../(auth)/actions";
import { searchAll } from "./search-actions";
import { syncOutbox } from "./sync-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { member } = await getSession();
  const settings = await getSettings();
  const { words } = readOptions(settings.config);
  const demo = demoInstance();
  const inFrame = await framed();
  const account = demo?.accounts.find((a) => member.roles.includes(a.role));
  return (
    <>
      <Opener style="work" />
      <OfflineApp>
        <OfflineShell
          app="loyalty"
          userId={member.userId}
          sync={syncOutbox}
          signOut={signOut}
          banner={
            demo && account && !inFrame ? (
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
                isAdmin={member.roles.includes("owner")}
                orgName={settings.orgName}
              />
            )
          }
          org={{ name: settings.orgName, logoUrl: null, corexBrand: Boolean(demo) }}
          topBarActions={
            memberHas(member, MANAGER) ? (
              <GlobalSearch
                search={searchAll}
                groups={[
                  ["guest", "Guests"],
                  ["page", "Pages"],
                ]}
                description="Guests by name, code or phone number, and pages."
                placeholder="Name, code or number"
              />
            ) : undefined
          }
          nav={navFor(member.roles, words.menu)}
          user={{
            displayName: member.displayName,
            roleLabel: roleLabel(member.roles, words.staff),
          }}
        >
          {children}
        </OfflineShell>
      </OfflineApp>
    </>
  );
}
