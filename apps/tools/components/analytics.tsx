"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";

/**
 * Cloudflare Web Analytics: counts visits without cookies, and sees only the address of
 * the page. Never on account pages: a stop link's address is a secret.
 */
export function Analytics() {
  const token = process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN;
  const path = usePathname();
  if (!token || /^\/(account|stop)(\/|$)/.test(path)) return null;
  return (
    <Script
      src="https://static.cloudflareinsights.com/beacon.min.js"
      strategy="afterInteractive"
      data-cf-beacon={JSON.stringify({ token })}
    />
  );
}
