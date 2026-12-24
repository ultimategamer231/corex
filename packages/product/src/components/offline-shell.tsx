"use client";

import { OfflineProvider, type SyncAction, useOffline } from "@corex/core/offline/react";
import { AppShell, type AppShellProps } from "@corex/ui/shell";
import { usePathname, useRouter } from "next/navigation";
import type { ProductApp } from "../server";
import { confirmLosing } from "./confirm-losing";

type Props = Omit<AppShellProps, "pendingSyncCount" | "onSignOut"> & {
  /** Names this product's records on the device. */
  app: ProductApp;
  userId: string;
  sync: SyncAction;
  signOut: () => Promise<void>;
  /**
   * Pages that keep themselves up to date. They are not loaded again after every synced
   * record, which would be slow and costly on mobile data.
   */
  quietPaths?: readonly string[];
};

/**
 * The app shell with this user's offline outbox (SPEC.md 10.2): the top bar counts
 * records waiting to sync, and signing out clears the device after a warning.
 */
export function OfflineShell({ app, userId, sync, signOut, quietPaths = [], ...shell }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const quiet = quietPaths.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return (
    <OfflineProvider
      app={app}
      userId={userId}
      send={sync}
      onSynced={() => {
        if (!quiet) router.refresh();
      }}
    >
      <ShellWithOutbox {...shell} signOut={signOut} />
    </OfflineProvider>
  );
}

function ShellWithOutbox({
  signOut,
  ...shell
}: Omit<AppShellProps, "pendingSyncCount" | "onSignOut"> & { signOut: () => Promise<void> }) {
  const { items, clear } = useOffline();
  return (
    <AppShell
      {...shell}
      pendingSyncCount={items.length}
      onSignOut={async () => {
        if (!confirmLosing(items.length, "Signing out")) return;
        await clear();
        await signOut();
      }}
    />
  );
}
