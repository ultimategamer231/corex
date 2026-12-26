import { z } from "zod";
import { formatDay } from "./format";
import { websiteUrl } from "./hub";
import { toCsv } from "./csv";

// People with a free account of Corex Tools (SPEC-ADMIN.md 8.4, docs/tools-plan.md).

/** The tools, by the key that the first download is stored under. */
export const TOOLS = [
  ["qr", "QR codes"],
  ["invoices", "Invoices"],
  ["cv", "CV"],
  ["pdf", "PDF"],
] as const;
type ToolKey = (typeof TOOLS)[number][0];
export const TOOL_KEYS = TOOLS.map(([key]) => key) as [ToolKey, ...ToolKey[]];

export const toolLabel = (tool: string | null) =>
  TOOLS.find(([key]) => key === tool)?.[1] ?? "None yet";

export const peopleFiltersSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  news: z.enum(["yes", "no"]).optional().catch(undefined),
  tool: z.enum(TOOL_KEYS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});
export type PeopleFilters = z.infer<typeof peopleFiltersSchema>;

export function parsePeopleFilters(
  params: Record<string, string | string[] | undefined>,
): PeopleFilters {
  return peopleFiltersSchema.parse(
    Object.fromEntries(
      Object.entries(params).map(([k, v]) => [k, (Array.isArray(v) ? v[0] : v) || undefined]),
    ),
  );
}

/** The filters as a query string, for links that keep them. */
export function peopleQuery(filters: PeopleFilters, change: Partial<PeopleFilters> = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({ ...filters, ...change }))
    if (value) params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : "";
}

export type ToolPerson = {
  id: string;
  name: string;
  email: string;
  news: boolean;
  news_at: string;
  stop_code: string;
  first_tool: string | null;
  created_at: string;
  last_seen_at: string;
};

/** The one-tap link that ends the news (ACC-08). The code stands behind "#": no server logs it. */
export function stopLink(code: string, website = websiteUrl()): string {
  return `${website.replace("://", "://tools.")}/stop#${code}`;
}

/** The list for a newsletter. Only people who said yes have a stop link in it. */
export function peopleCsv(rows: ToolPerson[]): string {
  return toCsv(
    ["Name", "Email", "News", "Answered on", "Signed up", "Last used", "First tool", "Stop link"],
    rows.map((p) => [
      p.name,
      p.email,
      p.news ? "Yes" : "No",
      p.news_at.slice(0, 10),
      p.created_at.slice(0, 10),
      p.last_seen_at.slice(0, 10),
      toolLabel(p.first_tool),
      p.news ? stopLink(p.stop_code) : "",
    ]),
  );
}

export const newsLabel = (p: Pick<ToolPerson, "news" | "news_at">) =>
  p.news ? `Yes, ${formatDay(p.news_at)}` : "No";
