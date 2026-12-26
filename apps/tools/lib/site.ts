/** The public address of Corex Tools, for search engines and share pictures. */
export function siteUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.NEXT_PUBLIC_SITE_URL?.trim() || "https://tools.corexlr.com").replace(/\/$/, "");
}

const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN?.trim() || "corexlr.com";

/** Pages on the Corex website. */
export const website = {
  home: `https://${root}`,
  hub: `https://${root}/hub`,
  contact: `https://${root}/contact`,
  finance: `https://${root}/software/finance`,
  loyalty: `https://${root}/software/loyalty`,
  terms: `https://${root}/legal/terms`,
} as const;
