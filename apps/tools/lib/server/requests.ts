// What the account address accepts: small, typed answers from Corex's own pages. It is the
// only address of Corex Tools that takes anything at all (TOOL-01).
import { z } from "zod";

/** More than any answer needs, and far too little for a document. */
export const LIMIT = 4096;

const email = z
  .string()
  .max(254)
  .transform((value) => value.trim().toLowerCase())
  .pipe(z.email());
const code = z
  .string()
  .max(20)
  .transform((value) => value.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{6}$/));
const name = z.string().trim().min(1).max(80);
const nothing = z.strictObject({});

/** Every job, with everything it may be told. A field that is not here is refused. */
export const jobs = {
  /** `shared`: somebody said now that this computer is shared. */
  me: z.strictObject({ shared: z.literal(true).optional() }),
  code: z.strictObject({ email }),
  "sign-in": z.strictObject({
    email,
    code,
    name: name.optional(),
    news: z.boolean().default(false),
    tool: z.enum(["qr", "invoices", "cv", "pdf"]).nullable().default(null),
    shared: z.boolean().default(false),
  }),
  /** Without `news` that answer stays as it is. */
  change: z.strictObject({ name, news: z.boolean().optional() }),
  "change-email": z.strictObject({ email, code }),
  "sign-out": nothing,
  delete: nothing,
  stop: z.strictObject({ stop: z.uuid() }),
};

export type Job = keyof typeof jobs;
export const isJob = (value: string): value is Job => Object.hasOwn(jobs, value);

/** Another website must not be able to use the account of a visitor. */
export function fromOwnPage(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (!origin || !host || !URL.canParse(origin)) return false;
  return new URL(origin).host === host;
}

/** The answer in the request, or null when it is too big or not JSON. */
export async function readSmall(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  if (Number(request.headers.get("content-length") ?? 0) > LIMIT || !request.body) return null;
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMIT) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
  } catch {
    return null;
  }
}

/**
 * The internet address of the visitor, set by Vercel; only a keyed hash of it is stored.
 * One home or phone has a whole range of new addresses (IPv6), so the range counts as one.
 */
export function visitorOf(request: Request): string {
  const address = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim().toLowerCase();
  if (!address) return "unknown";
  if (!address.includes(":") || address.includes(".")) return address;
  const [start = "", end] = address.split("::");
  const parts = start.split(":").filter(Boolean);
  if (end !== undefined) {
    const last = end.split(":").filter(Boolean);
    while (parts.length + last.length < 8) parts.push("0");
    parts.push(...last);
  }
  return parts
    .slice(0, 4)
    .map((part) => part.replace(/^0+(?=.)/, ""))
    .join(":");
}
