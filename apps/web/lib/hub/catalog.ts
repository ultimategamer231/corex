import { cache } from "react";
import { codeTools } from "@/content/hub/tools";
import { hubStoreFromEnv } from "./store";
import type { HubFileTool, HubTool } from "./types";

/**
 * Templates and handbooks published in Corex Admin. While the website is being built the
 * database may be missing, so the pages are made without them and add them on the next
 * refresh. Later an error is passed on: Next.js then keeps showing the last good page.
 */
export const fileTools = cache(async (): Promise<HubFileTool[]> => {
  try {
    return await hubStoreFromEnv().published();
  } catch (error) {
    if (process.env.NEXT_PHASE === "phase-production-build") return [];
    throw error;
  }
});

/** Every published tool: files first, then guides and calculators. */
export async function hubTools(): Promise<HubTool[]> {
  const files = await fileTools();
  const taken = new Set(codeTools.map((tool) => tool.slug));
  return [...files.filter((tool) => !taken.has(tool.slug)), ...codeTools];
}
