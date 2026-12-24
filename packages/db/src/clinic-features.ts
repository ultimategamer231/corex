// What a hospital or clinic has bought (docs/clinic-plan.md, CLN-09). Only Corex changes
// this; the client's Admin switches bought features on and off in Settings.
import type { Sql } from "postgres";
import { assertSchemaName } from "./schema-name.ts";

export type ClinicFeature = {
  id: string;
  bought: boolean;
  enabled: boolean;
  needs: string | null;
};

export async function clinicFeatures(sql: Sql, schemaName: string): Promise<ClinicFeature[]> {
  const s = assertSchemaName(schemaName);
  return sql.unsafe<ClinicFeature[]>(
    `select id, bought, enabled, needs from ${s}.features order by id`,
  );
}

/**
 * Adds and removes bought features. Adding one also adds what it needs; removing one also
 * removes what needs it. Records stay either way. Unknown names change nothing.
 */
export async function setBoughtFeatures(
  sql: Sql,
  schemaName: string,
  change: { add?: readonly string[] | "all"; remove?: readonly string[] },
): Promise<ClinicFeature[]> {
  const s = assertSchemaName(schemaName);
  const known = await clinicFeatures(sql, s);
  const byId = new Map(known.map((f) => [f.id, f]));
  const add = new Set(change.add === "all" ? byId.keys() : (change.add ?? []));
  const remove = new Set(change.remove ?? []);
  const unknown = [...add, ...remove].filter((id) => !byId.has(id));
  if (unknown.length)
    throw new Error(
      `Unknown feature: ${unknown.join(", ")}. Choose from ${[...byId.keys()].join(", ")}.`,
    );
  for (const id of remove) {
    for (const f of known) if (f.needs === id) remove.add(f.id);
  }
  for (const id of add) {
    const needs = byId.get(id)?.needs;
    if (needs) add.add(needs);
  }
  for (const id of remove) add.delete(id);
  await sql.unsafe(
    `update ${s}.features set bought = (id = any($1)) where id = any($1) or id = any($2)`,
    [[...add], [...remove]],
  );
  return clinicFeatures(sql, s);
}
