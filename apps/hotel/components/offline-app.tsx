import { SerwistProvider } from "@serwist/turbopack/react";
import type * as React from "react";

/**
 * Registers the service worker, for staff pages only. Records saved offline sync in place,
 * so reconnecting does not reload. No page is ever kept (lib/offline-pages.ts), so it does not
 * load every page a second time to keep it.
 */
export function OfflineApp({ children }: { children: React.ReactNode }) {
  return (
    <SerwistProvider
      swUrl="/serwist/sw.js"
      disable={process.env.NODE_ENV === "development"}
      reloadOnOnline={false}
      cacheOnNavigation={false}
    >
      {children}
    </SerwistProvider>
  );
}
