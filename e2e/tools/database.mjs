// The database of the free accounts in the tests, on the local Supabase stack only.
//   node e2e/tools/database.mjs new            rebuilds the schema e2e_tools
//   node e2e/tools/database.mjs run "<sql>"    runs one statement; $S is the schema
import { connect, LOCAL_DATABASE_URL, migrateSchema } from "../../packages/db/src/index.ts";
import { exposeSchemaLocally } from "../../packages/db/src/provision.ts";

const SCHEMA = "e2e_tools";
const [job, statement] = process.argv.slice(2);
const sql = connect(LOCAL_DATABASE_URL);
try {
  if (job === "new") {
    await sql.unsafe(`drop schema if exists ${SCHEMA} cascade`);
    await migrateSchema(sql, SCHEMA, "admin");
    await exposeSchemaLocally(sql, SCHEMA);
  } else if (job === "run" && statement) {
    const rows = await sql.unsafe(statement.replaceAll("$S", SCHEMA));
    process.stdout.write(JSON.stringify(rows));
  } else {
    throw new Error("Say new or run");
  }
} finally {
  await sql.end();
}
