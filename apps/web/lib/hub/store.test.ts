// @vitest-environment node
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hubStoreFromEnv, supabaseHubStore } from "./store";

const TOKEN = "A".repeat(43);
const ID = "3e1f7f0a-7a54-4a5e-9a1c-0f6f0d9d1b11";
const TOOL = {
  slug: "susu-tracker",
  type: "template",
  title: "Susu tracker",
  line: "One line",
  description: "What it does",
  inside: ["A sheet"],
  words: "",
  job: "susu",
  price_cents: 900,
  demo: null,
  updated: "2026-12-24",
  file: { mime_type: "application/pdf", size_bytes: 10 },
  pictures: [{ id: ID, name: "Round", alt: "The round", width: 1200, height: 800 }],
};

type Call = { url: string; body: string };
let calls: Call[] = [];
let answers: Record<string, unknown> = {};

beforeEach(() => {
  calls = [];
  answers = {};
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    calls.push({ url, body: typeof init?.body === "string" ? init.body : "" });
    const name = Object.keys(answers).find((key) => url.includes(key));
    return Promise.resolve(
      name
        ? Response.json(answers[name])
        : Response.json({ message: "database is down" }, { status: 500 }),
    );
  });
});
afterEach(() => vi.unstubAllGlobals());

const store = supabaseHubStore("https://project.test", "server-key", "corex_web");

describe("the Business Hub's store", () => {
  it("shows published tools with pictures at this website's own address", async () => {
    answers = { hub_published: [TOOL] };
    const [tool] = await store.published();
    expect(tool).toMatchObject({ priceCents: 900, file: { extension: "pdf" } });
    expect(tool?.pictures[0]?.src).toBe(`/hub/picture/${ID}`);
    expect(tool?.art).toEqual({ kind: "picture", src: `/hub/picture/${ID}` });
  });

  it("passes an error on, so the last good page stays", async () => {
    await expect(store.published()).rejects.toThrow("database is down");
    answers = { hub_published: [{ ...TOOL, price_cents: "9" }] };
    await expect(store.published()).rejects.toThrow();
  });

  it("signs a file for ten minutes, and only when the database gives one", async () => {
    answers = {
      hub_free_download: [{ storage_path: "t/files/f.xlsx", file_name: "susu-tracker.xlsx" }],
      "object/sign": { signedURL: "/object/sign/corex_web_hub/t/files/f.xlsx?token=x" },
    };
    expect(await store.freeDownload("susu-tracker")).toContain("download=susu-tracker.xlsx");
    expect(calls[1]?.url).toContain("/object/sign/corex_web_hub/t/files/f.xlsx");
    expect(JSON.parse(calls[1]?.body ?? "{}")).toMatchObject({ expiresIn: 600 });

    calls = [];
    answers = { hub_free_download: [], hub_link_download: [] };
    expect(await store.freeDownload("paid-tool")).toBeNull();
    expect(await store.spendLink(TOKEN)).toBeNull();
    expect(calls.some((call) => call.url.includes("sign"))).toBe(false);
  });

  it("never sends a link's secret to the database, only its hash", async () => {
    answers = { hub_link: null, hub_preview: null };
    expect(await store.link(TOKEN)).toBeNull();
    expect(await store.preview(TOKEN)).toBeNull();
    const hash = createHash("sha256").update(TOKEN).digest("hex");
    for (const call of calls) {
      expect(call.body).toContain(hash);
      expect(call.body + call.url).not.toContain(TOKEN);
    }
  });

  it("does not even ask the database about a malformed address, link or picture", async () => {
    for (const guess of ["", "../secret", "a b", "UPPER", "x'--"])
      expect(await store.freeDownload(guess)).toBeNull();
    for (const guess of ["", "short", `${TOKEN}A`, `${TOKEN.slice(1)}/`]) {
      expect(await store.link(guess)).toBeNull();
      expect(await store.spendLink(guess)).toBeNull();
      expect(await store.preview(guess)).toBeNull();
    }
    expect(await store.picture("1", null)).toBeNull();
    expect(calls).toEqual([]);
  });

  it("has no files when there is no database", async () => {
    // The test files never show on the live website, whatever its settings say.
    const live = hubStoreFromEnv({ HUB_STORE: "memory", VERCEL_ENV: "production" });
    expect(await live.published()).toEqual([]);
    const empty = hubStoreFromEnv({});
    expect(await empty.published()).toEqual([]);
    expect(await empty.freeDownload("susu-tracker")).toBeNull();
    expect(await empty.spendLink(TOKEN)).toBeNull();
  });
});
