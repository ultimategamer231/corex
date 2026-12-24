import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/seo";

/**
 * Search engines and AI assistants are welcome on every public page; only the form
 * endpoints and the Business Hub's downloads are left out. The AI crawlers are named so the welcome is explicit.
 */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  const aiCrawlers = [
    "GPTBot",
    "OAI-SearchBot",
    "ChatGPT-User",
    "ClaudeBot",
    "Claude-SearchBot",
    "Claude-User",
    "PerplexityBot",
    "Google-Extended",
    "Applebot-Extended",
    "Bingbot",
  ];
  // Files of the Business Hub are for people; a crawler would only count as downloads.
  const disallow = ["/api/", "/hub/download/", "/hub/order/", "/hub/preview/"];
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow },
      { userAgent: aiCrawlers, allow: "/", disallow },
    ],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
