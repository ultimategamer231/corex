import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyInvoice, readBusiness, readStyle, type InvoicePaper } from "./invoice/draft";

vi.mock("./device", () => ({ isPhone: () => true }));

/** A phone of its own, with nothing saved. */
async function phone() {
  vi.resetModules();
  indexedDB = new IDBFactory();
  const store = await import("./store");
  const backup = { ...(await import("./backup")), ...(await import("./make-backup")) };
  await store.startStore();
  return { store, backup };
}

const { logo: _logo, ...business } = readBusiness({ name: "Golden Thread Tailoring" });
const paper = (id: string, saved: number, customer = "Riverside"): InvoicePaper => ({
  id,
  kind: "invoice",
  saved,
  business,
  style: readStyle(undefined),
  content: { ...emptyInvoice(), number: "0024", customer },
});
const everything = async (store: Awaited<ReturnType<typeof phone>>["store"]) => {
  const all = await store.readEverything();
  return {
    ...all,
    documents: all.documents.toSorted((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)),
  };
};
const made = (content: unknown) =>
  new Blob([typeof content === "string" ? content : JSON.stringify(content)]);
const empty = { corexTools: "backup", version: 1, drafts: {}, documents: [] };

beforeEach(() => localStorage.clear());

describe("TOOL-21: the backup", () => {
  it("brings back exactly what was saved, on another phone", async () => {
    const old = await phone();
    const logo = { name: "logo.png", data: "data:image/png;base64,AAAA", width: 40, height: 40 };
    await old.store.writeDraft("business", { ...business, logo });
    await old.store.writeDraft("invoice-numbers", { invoice: "0024" });
    await old.store.writeDraft("qr", { kind: "website", url: "https://palava.example" });
    await old.store.writeDocument(paper("invoice-1", 1000));
    await old.store.writeDocument(paper("invoice-2", 2000, "Ünïcode ɛɔŋ \u2028 “quotes”"));
    const before = await everything(old.store);
    const { blob, name } = await old.backup.makeBackup("2026-12-28");
    expect(name).toBe("Corex-Tools-backup-2026-12-28.txt");

    const fresh = await phone();
    expect(await everything(fresh.store)).toEqual({ drafts: {}, documents: [], whole: true });
    expect(await fresh.backup.putBack(blob)).toEqual({
      documents: 2,
      known: 0,
      unread: 0,
      other: 3,
    });
    expect(await everything(fresh.store)).toEqual(before);
    // Once more changes nothing.
    expect(await fresh.backup.putBack(blob)).toEqual({
      documents: 0,
      known: 2,
      unread: 0,
      other: 0,
    });
    expect(await everything(fresh.store)).toEqual(before);
  });

  it("leaves the sign-in out", async () => {
    const { store, backup } = await phone();
    await store.writeDraft("account", { name: "Mary", email: "mary@example.com" });
    await store.writeDraft("joining", { email: "mary@example.com" });
    const { blob } = await backup.makeBackup("2026-12-28");
    expect(await blob.text()).not.toMatch(/mary|account|joining/i);
    // Nor can a file somebody wrote put one there.
    await backup.putBack(made({ ...empty, drafts: { account: { name: "Eve" } } }));
    expect(await store.readDraft("account")).toEqual({ name: "Mary", email: "mary@example.com" });
  });

  it("never deletes, and never puts older work over newer", async () => {
    const { store, backup } = await phone();
    await store.writeDocument(paper("invoice-1", 5000, "Newer here"));
    await store.writeDocument(paper("invoice-2", 1000, "Older here"));
    await store.writeDocument(paper("invoice-3", 1000, "Only here"));
    await store.writeDraft("business", { name: "Mine" });
    const file = made({
      ...empty,
      drafts: { business: { name: "From the file" } },
      documents: [paper("invoice-1", 4000, "Old"), paper("invoice-2", 3000, "Newer in the file")],
    });
    expect(await backup.putBack(file)).toEqual({ documents: 1, known: 1, unread: 0, other: 0 });
    const customers = (await store.readDocuments()).map(
      (d) => (d as InvoicePaper).content.customer,
    );
    expect(customers.toSorted()).toEqual(["Newer here", "Newer in the file", "Only here"]);
    expect(await store.readDraft("business")).toEqual({ name: "Mine" });
  });

  it("refuses a wrong file and writes nothing", async () => {
    const { store, backup } = await phone();
    for (const wrong of [
      "",
      "not json",
      "[]",
      "null",
      "{}",
      { ...empty, corexTools: "cv" },
      { ...empty, version: 0 },
      { ...empty, documents: "all" },
      { documents: [paper("invoice-1", 1)] },
    ])
      await expect(backup.putBack(made(wrong)), JSON.stringify(wrong)).rejects.toMatchObject({
        code: "not-a-backup",
      });
    await expect(
      backup.putBack(made({ ...empty, version: 2, documents: {} })),
    ).rejects.toMatchObject({
      code: "backup-too-new",
    });
    const huge = { size: 60_000_001, text: () => Promise.reject(new Error("must not be read")) };
    await expect(backup.putBack(huge as unknown as Blob)).rejects.toMatchObject({
      code: "not-a-backup",
    });
    expect(await everything(store)).toEqual({ drafts: {}, documents: [], whole: true });
  });

  it("takes only real documents out of a harmful file", async () => {
    const { store, backup } = await phone();
    const file = made(
      JSON.stringify({ ...empty, documents: [paper("invoice-1", 1), 5, { id: "x" }] }).replace(
        '"kind"',
        '"__proto__":{"bad":1},"script":"<img onerror=alert(1)>","kind"',
      ),
    );
    expect(await backup.putBack(file)).toEqual({ documents: 1, known: 0, unread: 2, other: 0 });
    expect(await store.readDocuments()).toEqual([paper("invoice-1", 1)]);
    expect(({} as { bad?: number }).bad).toBeUndefined();
  });

  it("puts back the work it knows from a file with more in it", async () => {
    const { store, backup } = await phone();
    const heard = store.returnCount();
    const file = made({ ...empty, drafts: { business, plans: { a: 1 } }, extra: 1 });
    expect((await backup.putBack(file)).other).toBe(1);
    expect(await store.readDraft("business")).toEqual(business);
    expect(await store.readDraft("plans")).toBeUndefined();
    // Forms that are open look again.
    expect(store.returnCount()).toBe(heard + 1);
  });

  it("says when the browser cannot save or read, and overwrites nothing", async () => {
    const { store, backup } = await phone();
    await store.writeDraft("business", { name: "Mine" });
    await store.writeDocument(paper("invoice-1", 5000));
    const full = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    const file = made({ ...empty, drafts: { cv: {} }, documents: [paper("invoice-2", 1)] });
    await expect(backup.putBack(file)).rejects.toMatchObject({ code: "backup-no-room" });
    full.mockRestore();
    // The browser stopped saving on this page: older work must not win over newer.
    const older = made({ ...empty, drafts: { business: { name: "Old" } } });
    await expect(backup.putBack(older)).rejects.toMatchObject({ code: "backup-no-room" });
    expect((await store.readEverything()).drafts.business).toEqual({ name: "Mine" });

    const broken = vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(() => {
      throw new DOMException("Broken", "UnknownError");
    });
    expect((await backup.makeBackup("2026-12-28")).whole).toBe(false);
    broken.mockRestore();
    expect((await backup.makeBackup("2026-12-28")).whole).toBe(true);
  });

  it("remembers when the last one was made", async () => {
    const { backup } = await phone();
    expect(await backup.lastBackup()).toBeNull();
    await backup.rememberBackup(1_798_416_000_000);
    expect(await backup.lastBackup()).toBe(1_798_416_000_000);
  });
});
