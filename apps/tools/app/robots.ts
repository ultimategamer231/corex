import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/** Everything may be found except the address the pages talk to. Private pages say so themselves. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${siteUrl()}/sitemap.xml`,
    host: siteUrl(),
  };
}
