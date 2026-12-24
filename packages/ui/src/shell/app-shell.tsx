"use client";

import { usePathname } from "next/navigation";
import type * as React from "react";
import { cn } from "../lib/utils";
import { BottomNav } from "./bottom-nav";
import { NavigationProgress } from "./navigation-progress";
import { OnlineStatus } from "./online-status";
import { SidebarNav } from "./sidebar-nav";
import { SidebarUser } from "./sidebar-user";
import { SkipLink } from "./skip-link";
import { TabsNav } from "./tabs-nav";
import { TopBar } from "./top-bar";
import type { ShellNavItem, ShellOrg, ShellUser } from "./types";
import { useSidebarCollapsed } from "./use-sidebar-collapsed";
import { UserMenu } from "./user-menu";

export type AppShellProps = {
  org: ShellOrg;
  nav: ShellNavItem[];
  user: ShellUser;
  /** Records waiting in the offline outbox. */
  pendingSyncCount?: number;
  /** Show the online/offline badge (default true; apps without offline mode turn it off). */
  showConnection?: boolean;
  /** "tabs": a row of links under the top bar in place of the sidebar, for short menus. */
  layout?: "sidebar" | "tabs";
  /** Full-width notice above the top bar, for example the demo banner (SPEC.md 11.3). */
  banner?: React.ReactNode;
  /** Extra user-menu items. */
  userMenuItems?: React.ReactNode;
  /** A control beside the organization's name, from md up. */
  orgActions?: React.ReactNode;
  /** Controls in the top bar before the user menu, for example search and notifications. */
  topBarActions?: React.ReactNode;
  onSignOut?: () => void | Promise<void>;
  children: React.ReactNode;
};

/**
 * Layout for every Corex app (SPEC.md 5.4): sidebar on desktop with the person at its
 * foot, bottom bar on mobile, top bar with organization and connection status. The
 * account menu is in the top bar on phones and in the "tabs" layout.
 */
export function AppShell({
  org,
  nav,
  user,
  pendingSyncCount = 0,
  showConnection = true,
  layout = "sidebar",
  banner,
  userMenuItems,
  orgActions,
  topBarActions,
  onSignOut,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, toggleCollapsed] = useSidebarCollapsed();

  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <NavigationProgress />
      <SkipLink />
      {/* On paper only the page itself. */}
      <div className="contents print:hidden">
        {banner}
        <TopBar org={org} beside={orgActions}>
          {topBarActions}
          {showConnection ? <OnlineStatus pendingCount={pendingSyncCount} /> : null}
          <UserMenu
            user={user}
            onSignOut={onSignOut}
            className={layout === "sidebar" ? "md:hidden" : undefined}
          >
            {userMenuItems}
          </UserMenu>
        </TopBar>
        {layout === "tabs" ? <TabsNav items={nav} pathname={pathname} /> : null}
      </div>
      <div className="flex flex-1">
        {layout === "sidebar" ? (
          <div className="contents print:hidden">
            <SidebarNav
              items={nav}
              pathname={pathname}
              collapsed={collapsed}
              onToggleCollapsed={toggleCollapsed}
            >
              <SidebarUser user={user} onSignOut={onSignOut} collapsed={collapsed}>
                {userMenuItems}
              </SidebarUser>
            </SidebarNav>
          </div>
        ) : null}
        <main
          id="main"
          tabIndex={-1}
          className={cn(
            "min-w-0 flex-1 px-4 pt-6 pb-24 transition-opacity duration-200 outline-none aria-busy:opacity-50 motion-reduce:transition-none md:px-8 md:pt-8 md:pb-10",
            layout === "tabs" && "mx-auto max-w-6xl",
          )}
        >
          {children}
        </main>
      </div>
      <div className="contents print:hidden">
        <BottomNav items={nav} pathname={pathname} />
      </div>
    </div>
  );
}
