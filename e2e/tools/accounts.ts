import { execFileSync } from "node:child_process";
import { expect, type APIRequestContext } from "@playwright/test";

/** Rebuilds the test accounts, or runs one statement on them ($S is the schema). */
export function database(job: "new"): void;
export function database(job: "run", statement: string): Record<string, unknown>[];
export function database(job: string, statement = "") {
  const out = execFileSync("node", ["e2e/tools/database.mjs", job, statement], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
  return job === "run" ? (JSON.parse(out) as Record<string, unknown>[]) : undefined;
}

let made = 0;
/** An address that no other test uses. */
export const newAddress = (label = "person") =>
  `${label}-${process.pid}-${Date.now()}-${(made += 1)}@example.com`;

type Mail = { to: string[]; from: string; subject: string; text: string; html: string };
export async function mailsTo(request: APIRequestContext, address: string): Promise<Mail[]> {
  const answer = await request.get(`http://127.0.0.1:4792/sent?to=${encodeURIComponent(address)}`);
  return (await answer.json()) as Mail[];
}

/** The newest code that this address got. */
export async function codeFor(request: APIRequestContext, address: string): Promise<string> {
  let code = "";
  await expect
    .poll(async () => {
      const mail = (await mailsTo(request, address)).at(-1);
      return (code = /^\d{6}/.exec(mail?.subject ?? "")?.[0] ?? "");
    })
    .not.toBe("");
  return code;
}
