import { PAGE_SIZE } from "@corex/ui/components/pagination";
import { adminEnv } from "./env";
import type { HubStatus, HubToolType } from "./hub";
import type { AdminDb } from "./supabase";

/** The private bucket with the hub's files and pictures. */
export function hubBucket(): string {
  return `${adminEnv().schema}_hub`;
}

export type HubTotals = {
  downloads: number;
  downloads30: number;
  orders: number;
  orders30: number;
  receivedCents: number;
  received30Cents: number;
  refundedCents: number;
};

export type HubListItem = {
  id: string;
  slug: string;
  type: HubToolType;
  title: string;
  priceCents: number;
  status: HubStatus;
  wasPublished: boolean;
  /** The current version of its file, or null. */
  version: number | null;
  totals: HubTotals;
};

const NO_TOTALS: HubTotals = {
  downloads: 0,
  downloads30: 0,
  orders: 0,
  orders30: 0,
  receivedCents: 0,
  received30Cents: 0,
  refundedCents: 0,
};

async function totalsByTool(db: AdminDb): Promise<Map<string, HubTotals>> {
  const { data, error } = await db.rpc("hub_totals");
  if (error) throw new Error(error.message);
  return new Map(
    data.map((row) => [
      row.tool_id,
      {
        downloads: row.downloads,
        downloads30: row.downloads_30,
        orders: row.orders,
        orders30: row.orders_30,
        receivedCents: row.received_cents,
        received30Cents: row.received_30_cents,
        refundedCents: row.refunded_cents,
      },
    ]),
  );
}

/** Every tool, in the order of the website. */
export async function hubTools(db: AdminDb): Promise<HubListItem[]> {
  const [tools, totals] = await Promise.all([
    db
      .from("hub_tools")
      .select(
        "id, slug, type, title, price_cents, status, published_at, position, hub_files (version, is_current)",
      )
      .eq("hub_files.is_current", true)
      .order("position")
      .order("created_at")
      .order("id"),
    totalsByTool(db),
  ]);
  if (tools.error) throw new Error(tools.error.message);
  return tools.data.map((tool) => ({
    id: tool.id,
    slug: tool.slug,
    type: tool.type as HubToolType,
    title: tool.title,
    priceCents: tool.price_cents,
    status: tool.status as HubStatus,
    wasPublished: tool.published_at !== null,
    version: tool.hub_files[0]?.version ?? null,
    totals: totals.get(tool.id) ?? NO_TOTALS,
  }));
}

export function sumTotals(items: { totals: HubTotals }[]): HubTotals {
  const sum = { ...NO_TOTALS };
  for (const { totals } of items)
    for (const key of Object.keys(sum) as (keyof HubTotals)[]) sum[key] += totals[key];
  return sum;
}

/** One tool with its versions, pictures and the buyers who still have an older version. */
export async function hubTool(db: AdminDb, id: string) {
  const [tool, files, pictures, orders, downloads] = await Promise.all([
    db.from("hub_tools").select("*").eq("id", id).maybeSingle(),
    db
      .from("hub_files")
      .select("id, version, note, size_bytes, mime_type, is_current, uploaded_at")
      .eq("tool_id", id)
      .not("uploaded_at", "is", null)
      .order("version", { ascending: false }),
    db
      .from("hub_pictures")
      .select("id, name, alt, position, width, height")
      .eq("tool_id", id)
      .not("uploaded_at", "is", null)
      .order("position")
      .order("created_at"),
    db.from("hub_orders").select("id", { count: "exact", head: true }).eq("tool_id", id),
    totalsByTool(db),
  ]);
  for (const result of [tool, files, pictures, orders])
    if (result.error) throw new Error(result.error.message);
  if (!tool.data) return null;
  const current = files.data?.find((file) => file.is_current) ?? null;
  return {
    tool: tool.data,
    files: files.data ?? [],
    pictures: pictures.data ?? [],
    current,
    orders: orders.count ?? 0,
    totals: downloads.get(id) ?? NO_TOTALS,
  };
}

const ORDER_COLUMNS = `id, number, buyer_name, buyer_phone, price_cents, paid_with, reference, paid_on,
  status, refund_reason, created_at, hub_tools!inner (id, title), hub_links (expires_at, downloads, file_id, hub_files (version, is_current))`;

/** Buyers whose newest link gave them an older version, at most `limit` at a time. */
export async function buyersBehind(db: AdminDb, toolId: string, limit = 50) {
  const { data, error, count } = await db
    .from("hub_orders")
    .select(
      "id, number, buyer_name, buyer_phone, price_cents, hub_links!inner (hub_files!inner (version, is_current))",
      { count: "exact" },
    )
    .eq("tool_id", toolId)
    .eq("status", "sent")
    .not("buyer_name", "is", null)
    .eq("hub_links.hub_files.is_current", false)
    .order("created_at")
    .order("id")
    .limit(limit);
  if (error) throw new Error(error.message);
  return { buyers: data, count: count ?? 0 };
}

export async function hubOrders(db: AdminDb, page: number, search?: string) {
  let query = db.from("hub_orders").select(ORDER_COLUMNS, { count: "exact" });
  if (search) {
    // Letters, numbers and spaces only: the rest has a meaning in the filter itself.
    const words = search.replace(/[^\p{L}\p{N} ]/gu, " ").trim();
    const digits = search.replace(/\D/g, "").replace(/^0+/, "");
    const like = words.replace(/ +/g, "*");
    const parts = [`buyer_name.ilike.*${like}*`, `number.ilike.*${like}*`];
    parts.push(`reference.ilike.*${like}*`);
    if (digits.length >= 4) parts.push(`buyer_phone.like.*${digits}*`);
    query = query.or(parts.join(","));
  }
  const from = (page - 1) * PAGE_SIZE;
  const { data, error, count } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  // A page past the end is an empty list, not a failure.
  if (error && error.code !== "PGRST103") throw new Error(error.message);
  return { orders: data ?? [], total: count ?? 0 };
}

export type HubOrderRow = Awaited<ReturnType<typeof hubOrders>>["orders"][number];
