import { DEMO_TOURS } from "@corex/core/demo-tours";
import { Opener } from "@corex/ui/components/opener";
import { DemoBar } from "@corex/product/components/demo-bar";
import { OfflineShell } from "@corex/product/components/offline-shell";
import { SubscriptionNotice } from "@corex/product/components/subscription-notice";
import { quoteUrl } from "@corex/product/demo";
import { GlobalSearch } from "@corex/ui/shell";
import type * as React from "react";
import { BranchSwitcher } from "@/components/branch-switcher";
import { OfflineApp } from "@/components/offline-app";
import { getBranches } from "@/lib/branches";
import { demoInstance } from "@/lib/demo";
import { getSettings } from "@/lib/org";
import { allBranches, COUNTERS, OFFICE, roleLabel } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";
import { navFor } from "@/lib/shell";
import { menuWaiting } from "@/lib/waiting";
import { enterDemo, signOut } from "../(auth)/actions";
import { searchAll } from "./search-actions";
import { syncOutbox } from "./sync-actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { member } = await getSession();
  const [settings, waiting, branches] = await Promise.all([
    getSettings(),
    menuWaiting(),
    getBranches(),
  ]);
  const demo = demoInstance();
  const account = demo?.accounts.find((a) => member.roles.includes(a.role));
  const choice = {
    branches: branches.all,
    current: branches.current?.id ?? null,
    allLabel: allBranches(member.roles),
  };
  return (
    <>
      <Opener style="letters" name="Church Management" />
      <OfflineApp>
        <OfflineShell
          app="church"
          userId={member.userId}
          sync={syncOutbox}
          signOut={signOut}
          quietPaths={["/door"]}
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
                isAdmin={member.roles.includes("admin")}
                orgName={settings.orgName}
              />
            )
          }
          org={{ name: settings.orgName, logoUrl: null, corexBrand: Boolean(demo) }}
          orgActions={
            branches.several ? (
              <BranchSwitcher {...choice} className="md:max-w-44 xl:max-w-64" />
            ) : undefined
          }
          topBarActions={
            memberHas(member, COUNTERS) ? (
              <GlobalSearch
                search={searchAll}
                groups={[
                  ["member", "Members"],
                  ["page", "Pages"],
                ]}
                description={
                  memberHas(member, OFFICE)
                    ? "Members by name, number or phone, and pages."
                    : "Members by name or number, and pages."
                }
                placeholder={memberHas(member, OFFICE) ? "Name, number or phone" : "Name or number"}
              />
            ) : undefined
          }
          nav={navFor(member.roles, waiting)}
          user={{ displayName: member.displayName, roleLabel: roleLabel(member.roles) }}
        >
          {branches.several ? (
            <div className="-mt-2 mb-5 md:hidden print:hidden">
              <BranchSwitcher {...choice} className="w-full" />
            </div>
          ) : null}
          {children}
        </OfflineShell>
      </OfflineApp>
    </>
  );
}
