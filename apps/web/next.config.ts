import { join } from "node:path";
import { withCorex } from "@corex/config/next";
import { refuseUnfinishedRelease } from "./lib/placeholders";

refuseUnfinishedRelease(join(process.cwd(), "content"));

export default withCorex(
  {
    // A guide's page is made again every 2 minutes, so its text must travel with it.
    outputFileTracingIncludes: { "/hub/[[]slug[]]": ["./content/hub/guides/*.mdx"] },
  },
  {
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    // Cloudflare Web Analytics beacon and its reporting endpoint (components/analytics.tsx).
    scriptSrc: ["https://static.cloudflareinsights.com"],
    connectSrc: ["https://cloudflareinsights.com"],
  },
);
