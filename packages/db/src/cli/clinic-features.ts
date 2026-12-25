// pnpm clinic:features --schema <name> [--add wards,lab_tests|all] [--remove <list>] [--project <label>]
// Shows what a hospital or clinic has bought, after adding or removing features. Hotels keep
// their features the same way, so `pnpm hotel:features` is this command too.
import { z } from "zod";
import { clinicFeatures, setBoughtFeatures } from "../clinic-features.ts";
import { connect } from "../db.ts";
import { databaseUrl } from "../env.ts";
import { parseOptions, run } from "./args.ts";

const list = z
  .string()
  .transform((v) =>
    v
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  )
  .optional();

const options = parseOptions(
  "clinic:features --schema <name> [--add <list|all>] [--remove <list>] [--project <label>]",
  { schema: z.string(), add: list, remove: list, project: z.string().optional() },
);

run(async () => {
  const sql = connect(databaseUrl(options.project));
  try {
    const features =
      options.add || options.remove
        ? await setBoughtFeatures(sql, options.schema, {
            add: options.add?.join() === "all" ? "all" : options.add,
            remove: options.remove,
          })
        : await clinicFeatures(sql, options.schema);
    for (const f of features) {
      const state = !f.bought ? "not bought" : f.enabled ? "on" : "bought, switched off";
      console.log(`${f.id.padEnd(24)} ${state}${f.needs ? ` (needs ${f.needs})` : ""}`);
    }
  } finally {
    await sql.end();
  }
});
