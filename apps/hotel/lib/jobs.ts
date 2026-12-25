import type { Database } from "@corex/db/types/hotel";

/** One room on the housekeeper's list; no names (HOT-10). */
export type Job = Omit<
  Database["hotel"]["Functions"]["cleaning_list"]["Returns"][number],
  "needed_by"
> & { needed_by: string | null };
