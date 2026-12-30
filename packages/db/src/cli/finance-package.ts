// pnpm finance:package --schema <name> [--set basic|business|ngo] [--devices <number>] [--project <label>]
// Shows what a client of Finance bought, after changing it. Nothing is deleted or moved: a larger
// package works at once, and what belongs to it can still be read after going back to a smaller one.
import { z } from "zod";
import { connect } from "../db.ts";
import { databaseUrl } from "../env.ts";
import { assertSchemaName } from "../schema-name.ts";
import { parseOptions, run } from "./args.ts";

const options = parseOptions(
  "finance:package --schema <name> [--set basic|business|ngo] [--devices <number>] [--project <label>]",
  {
    schema: z.string(),
    set: z.enum(["basic", "business", "ngo"]).optional(),
    devices: z.coerce.number().int().min(0).max(500).optional(),
    project: z.string().optional(),
  },
);

run(async () => {
  const s = assertSchemaName(options.schema);
  const sql = connect(databaseUrl(options.project));
  try {
    const state = async () => {
      const [row] = await sql.unsafe<{ name: string; most: number; used: number }[]>(
        `select p.name, r.most, (select count(*)::int from ${s}.devices
           where state = 'allowed' and blocked_at is null) as used
         from ${s}.package p cross join ${s}.device_rules r`,
      );
      if (!row) throw new Error(`${s} has no package yet. Run the migrations first.`);
      return row;
    };
    const before = await state();
    if (options.set || options.devices !== undefined)
      await sql.unsafe(`select ${s}.set_package($1, $2)`, [
        options.set ?? before.name,
        options.devices ?? null,
      ]);
    const now = await state();
    console.log(`Package: ${now.name}`);
    console.log(`Devices: ${now.used} of ${now.most} in use`);
    const parts = await sql.unsafe<{ id: string; bought: boolean; enabled: boolean }[]>(
      `select id, bought, enabled from ${s}.features order by id`,
    );
    for (const f of parts)
      console.log(
        `${f.id.padEnd(24)} ${!f.bought ? "not in the package" : f.enabled ? "on" : "in the package, switched off"}`,
      );
  } finally {
    await sql.end();
  }
});
