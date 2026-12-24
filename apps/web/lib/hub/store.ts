import { memoryHubStore } from "./memory-store";
import type { HubFileTool } from "./types";

/** Where the published templates and handbooks come from. */
export type HubStore = {
  /** Published tools only, in the order set in Corex Admin. */
  published(): Promise<HubFileTool[]>;
};

/** No database: the guides and calculators still work. */
const emptyStore: HubStore = { published: () => Promise.resolve([]) };

export function hubStoreFromEnv(env: Record<string, string | undefined> = process.env): HubStore {
  if (env.HUB_STORE === "memory") return memoryHubStore();
  return emptyStore;
}
