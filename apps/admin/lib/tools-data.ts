import { likePattern } from "./activity";
import type { AdminDb } from "./supabase";
import { type PeopleFilters, TOOL_KEYS, type ToolPerson } from "./tools";

const COLUMNS = "id, name, email, news, news_at, stop_code, first_tool, created_at, last_seen_at";
/** The database answers with at most this many rows at once, without saying so. */
const STEP = 1000;

const quoted = (value: string) => `"${value.replace(/["\\]/g, (c) => `\\${c}`)}"`;

/** People matching the search and the tool; the tabs split them by their answer about news. */
function filtered(db: AdminDb, filters: PeopleFilters, head = false) {
  let query = db.from("tools_people").select(COLUMNS, { count: "exact", head });
  if (filters.q) {
    const pattern = quoted(likePattern(filters.q));
    query = query.or(`name.ilike.${pattern},email.ilike.${pattern}`);
  }
  if (filters.tool) query = query.eq("first_tool", filters.tool);
  if (filters.news) query = query.eq("news", filters.news === "yes");
  return query;
}

/** Newest first, one page. */
export async function fetchPeople(
  db: AdminDb,
  filters: PeopleFilters,
  range: { offset: number; limit: number },
): Promise<{ rows: ToolPerson[]; total: number }> {
  const { data, count, error } = await filtered(db, filters)
    .order("created_at", { ascending: false })
    .order("id")
    .range(range.offset, range.offset + range.limit - 1);
  // A page behind the end, after somebody was deleted.
  if (error?.code === "PGRST103") return { rows: [], total: await countOf(db, filters) };
  if (error) throw new Error(error.message);
  return { rows: data, total: count ?? 0 };
}

/** Everybody who matches, for the export. */
export async function allPeople(db: AdminDb, filters: PeopleFilters): Promise<ToolPerson[]> {
  const all: ToolPerson[] = [];
  // From one person to the next, so that nobody is missed or doubled when the list changes.
  for (let after = "00000000-0000-0000-0000-000000000000"; ;) {
    const { data, error } = await filtered(db, filters).gt("id", after).order("id").limit(STEP);
    if (error) throw new Error(error.message);
    all.push(...data);
    const last = data.at(-1);
    if (!last || data.length < STEP) break;
    after = last.id;
  }
  return all.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

async function countOf(db: AdminDb, filters: PeopleFilters): Promise<number> {
  const { count, error } = await filtered(db, filters, true);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** The numbers on the three tabs, with the search and the tool of this moment. */
export async function newsCounts(db: AdminDb, { q, tool }: PeopleFilters) {
  const [yes, no] = await Promise.all([
    countOf(db, { q, tool, news: "yes" }),
    countOf(db, { q, tool, news: "no" }),
  ]);
  return { all: yes + no, yes, no };
}

/** The four numbers at the top, over everybody. */
export async function peopleNumbers(db: AdminDb, now = new Date()) {
  const week = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const [all, news, fresh, ...perTool] = await Promise.all([
    countOf(db, {}),
    countOf(db, { news: "yes" }),
    filtered(db, {}, true).gte("created_at", week),
    ...TOOL_KEYS.map((tool) => countOf(db, { tool })),
  ]);
  if (fresh.error) throw new Error(fresh.error.message);
  const most = Math.max(...perTool);
  return {
    all,
    news,
    week: fresh.count ?? 0,
    firstTool: most > 0 ? (TOOL_KEYS[perTool.indexOf(most)] ?? null) : null,
  };
}
