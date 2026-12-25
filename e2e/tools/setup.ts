import { test as setup } from "@playwright/test";
import { database } from "./accounts";

setup("make the empty accounts of Corex Tools", async ({ request, baseURL }) => {
  database("new");
  // The database API needs a moment before it knows a new schema.
  await setup.expect
    .poll(async () => {
      const answer = await request.post("/api/account/stop", {
        headers: { origin: baseURL ?? "" },
        data: { stop: "00000000-0000-4000-8000-000000000000" },
      });
      return answer.status();
    })
    .toBe(200);
});
