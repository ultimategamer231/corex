"use client";

import { usePathname } from "next/navigation";
import type * as React from "react";

/**
 * The website's header and footer around every page except the Business Hub's, which has
 * its own (components/hub/hub-frame.tsx). The root layout cannot do this itself: it does not know
 * the address.
 */
export function SiteChrome({
  header,
  footer,
  children,
}: {
  header: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (pathname === "/hub" || pathname.startsWith("/hub/")) return children;
  return (
    <>
      {header}
      <PageMain>{children}</PageMain>
      {footer}
    </>
  );
}

/** The page's main area, the target of "Skip to content". */
export function PageMain({ children }: { children: React.ReactNode }) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="flex-1 transition-opacity duration-200 outline-none aria-busy:opacity-50 motion-reduce:transition-none"
    >
      {children}
    </main>
  );
}
