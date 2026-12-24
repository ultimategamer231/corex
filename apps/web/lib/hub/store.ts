import { createHash } from "node:crypto";
import { HUB_ADDRESS, HUB_FILE_LINK_SECONDS, HUB_TOKEN, HUB_XLSX } from "@corex/core/hub";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { memoryHubStore } from "./memory-store";
import type { HubFileTool, HubLink } from "./types";

/** Where the templates and handbooks come from. Every method gives nothing for a guess. */
export type HubStore = {
  /** Published tools only, in the order set in Corex Admin. */
  published(): Promise<HubFileTool[]>;
  /** Any tool, as it is now, for the link an admin just made. */
  preview(token: string): Promise<HubFileTool | null>;
  /** A picture of a published tool, or of the tool a preview link is for. */
  picture(id: string, previewToken: string | null): Promise<Blob | null>;
  /** A short-lived address for the file of a free, published tool. Counts the download. */
  freeDownload(slug: string): Promise<string | null>;
  /** What a buyer's personal link stands for. Counts nothing. */
  link(token: string): Promise<HubLink | null>;
  /** A short-lived address for the buyer's file. Uses up one of the downloads. */
  spendLink(token: string): Promise<string | null>;
  /** Counts one request for `key`; false once over `limit` in the window. */
  allow(key: string, limit: number, windowSeconds: number): Promise<boolean>;
};

/** No database: the guides and calculators still work. */
const emptyStore: HubStore = {
  published: () => Promise.resolve([]),
  preview: () => Promise.resolve(null),
  picture: () => Promise.resolve(null),
  freeDownload: () => Promise.resolve(null),
  link: () => Promise.resolve(null),
  spendLink: () => Promise.resolve(null),
  allow: () => Promise.resolve(true),
};

const toolSchema = z
  .object({
    slug: z.string().regex(HUB_ADDRESS),
    type: z.enum(["template", "handbook"]),
    title: z.string().min(1),
    line: z.string(),
    description: z.string(),
    inside: z.array(z.string()),
    words: z.string(),
    job: z.enum(["susu", "currencies", "fees"]).nullable(),
    price_cents: z.number().int().min(0),
    demo: z.string().nullable(),
    updated: z.string(),
    file: z.object({ mime_type: z.string(), size_bytes: z.number() }).nullable(),
    pictures: z.array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        alt: z.string(),
        width: z.number().int().positive(),
        height: z.number().int().positive(),
      }),
    ),
  })
  .transform(({ price_cents, file, ...tool }): HubFileTool => ({
    ...tool,
    priceCents: price_cents,
    pictures: tool.pictures.map((p) => ({ ...p, src: `/hub/picture/${p.id}` })),
    // Publishing needs a picture; a preview may not have one yet.
    art: tool.pictures[0]
      ? { kind: "picture", src: `/hub/picture/${tool.pictures[0].id}` }
      : { kind: "currencies" },
    file: {
      extension: !file || file.mime_type === HUB_XLSX ? "xlsx" : "pdf",
      bytes: file?.size_bytes ?? 0,
    },
  }));

const linkSchema = z
  .object({
    state: z.enum(["ready", "used", "expired", "refunded"]),
    number: z.string(),
    title: z.string(),
    expires_at: z.string(),
    left: z.number().int(),
  })
  .transform(({ expires_at, ...link }): HubLink => ({ ...link, expiresAt: expires_at }));

const fileSchema = z
  .array(z.object({ storage_path: z.string().min(1), file_name: z.string().min(1) }))
  .max(1);
const pictureSchema = z.array(z.object({ storage_path: z.string().min(1) })).max(1);

/** The database keeps only this of a link's secret. */
const hash = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** A database that does not answer must not hold a visitor or a deployment up. */
const TIMEOUT_MS = 8000;
const fetchInTime: typeof fetch = (input, init) =>
  fetch(input, {
    ...init,
    signal: init?.signal
      ? AbortSignal.any([init.signal, AbortSignal.timeout(TIMEOUT_MS)])
      : AbortSignal.timeout(TIMEOUT_MS),
  });

/** Production: the functions the server may call in the website's own project (0018_hub.sql). */
export function supabaseHubStore(
  url: string,
  serviceRoleKey: string,
  schema = "corex_web",
): HubStore {
  const db = createClient(url, serviceRoleKey, {
    db: { schema },
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: fetchInTime },
  });
  const bucket = db.storage.from(`${schema}_hub`);

  async function call(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
    const result = await db.rpc(name, args);
    if (result.error) throw new Error(`Business Hub (${name}): ${result.error.message}`);
    return result.data as unknown;
  }

  async function signed(rows: unknown): Promise<string | null> {
    const [file] = fileSchema.parse(rows);
    if (!file) return null;
    const { data, error } = await bucket.createSignedUrl(file.storage_path, HUB_FILE_LINK_SECONDS, {
      download: file.file_name,
    });
    if (error) throw new Error(`Business Hub (file): ${error.message}`);
    return data.signedUrl;
  }

  return {
    async published() {
      return z.array(toolSchema).parse(await call("hub_published"));
    },
    async preview(token) {
      if (!HUB_TOKEN.test(token)) return null;
      const tool = toolSchema
        .nullable()
        .parse(await call("hub_preview", { p_token_hash: hash(token) }));
      if (!tool) return null;
      // A draft's pictures are private as well, so the link goes with them.
      return {
        ...tool,
        pictures: tool.pictures.map((p) => ({ ...p, src: `${p.src}?preview=${token}` })),
      };
    },
    async picture(id, previewToken) {
      if (!z.uuid().safeParse(id).success) return null;
      const token = previewToken && HUB_TOKEN.test(previewToken) ? hash(previewToken) : null;
      const [picture] = pictureSchema.parse(
        await call("hub_picture", { p_picture: id, p_token_hash: token }),
      );
      if (!picture) return null;
      const { data, error } = await bucket.download(picture.storage_path);
      if (error) throw new Error(`Business Hub (picture): ${error.message}`);
      return data;
    },
    async freeDownload(slug) {
      if (!HUB_ADDRESS.test(slug)) return null;
      return signed(await call("hub_free_download", { p_slug: slug }));
    },
    async link(token) {
      if (!HUB_TOKEN.test(token)) return null;
      return linkSchema.nullable().parse(await call("hub_link", { p_token_hash: hash(token) }));
    },
    async spendLink(token) {
      if (!HUB_TOKEN.test(token)) return null;
      return signed(await call("hub_link_download", { p_token_hash: hash(token) }));
    },
    async allow(key, limit, windowSeconds) {
      const allowed = await call("hit_rate_limit", {
        p_key: key,
        p_limit: limit,
        p_window_seconds: windowSeconds,
      });
      return allowed === true;
    },
  };
}

/**
 * The configured store: HUB_STORE=memory for tests (never on the live website), the website's Supabase project when
 * its settings are there (the same as for quote requests), otherwise no files at all.
 */
export function hubStoreFromEnv(env: Record<string, string | undefined> = process.env): HubStore {
  if (env.HUB_STORE === "memory" && env.VERCEL_ENV !== "production") return memoryHubStore();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) return supabaseHubStore(url, key, env.LEADS_SCHEMA || "corex_web");
  return emptyStore;
}
