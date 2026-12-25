import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { cache } from "react";
import { FEATURE_IDS, type FeatureId, type FeatureState, featureStates } from "./features";
import { getSession } from "./session";

/** What this client bought and switched on, read once per request. */
export const getFeatures = cache(
  async (): Promise<{ states: Record<FeatureId, FeatureState>; on: ReadonlySet<FeatureId> }> => {
    const { supabase } = await getSession();
    const states = featureStates(
      rows(await supabase.from("features").select("id, bought, enabled, needs")),
    );
    return { states, on: new Set(FEATURE_IDS.filter((id) => states[id] === "on")) };
  },
);

/** Pages of an optional part: gone while it is off. The database refuses its actions too. */
export async function requireFeature(id: FeatureId): Promise<void> {
  if (!(await getFeatures()).on.has(id)) notFound();
}
