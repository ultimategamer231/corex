import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const phone = vi.hoisted(() => ({ is: true }));
vi.mock("./device", () => ({ isPhone: () => phone.is }));

/** A page of its own: the module remembers its state, as an open page does. */
async function openPage() {
  vi.resetModules();
  const store = await import("./store");
  await store.startStore();
  return store;
}

/** What another page, or a curious person, finds on the device. */
async function onDevice() {
  const found: unknown[] = Object.entries({ ...localStorage });
  for (const { name } of await indexedDB.databases()) {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open(name ?? "");
      request.onsuccess = () => resolve(request.result);
    });
    for (const shelf of db.objectStoreNames)
      found.push(
        ...(await new Promise<unknown[]>((resolve) => {
          const all = db.transaction(shelf).objectStore(shelf).getAll();
          all.onsuccess = () => resolve(all.result);
        })),
      );
    db.close();
  }
  return found;
}

beforeEach(async () => {
  phone.is = true;
  localStorage.clear();
  const { IDBFactory } = await import("fake-indexeddb");
  globalThis.indexedDB = new IDBFactory();
});

describe("saved on the device (TOOL-04)", () => {
  it("saves on a phone without asking, and finds the work in the next page", async () => {
    const first = await openPage();
    expect(first.currentKeeping()).toBe("keep");
    await first.writeDraft("cv", { name: "Mary Doe" });
    await first.writeDocument({ id: "a" });
    const next = await openPage();
    expect(await next.readDraft("cv")).toEqual({ name: "Mary Doe" });
    expect(await next.readDocuments()).toEqual([{ id: "a" }]);
  });

  it("writes nothing on a computer before somebody says whose it is", async () => {
    phone.is = false;
    const page = await openPage();
    expect(page.currentKeeping()).toBe("ask");
    await page.writeDraft("cv", { name: "Mary Doe" });
    expect(await page.readDraft("cv")).toEqual({ name: "Mary Doe" });
    expect(await onDevice()).toEqual([]);
  });

  it("saves what was typed before the answer 'It is mine'", async () => {
    phone.is = false;
    const page = await openPage();
    await page.writeDraft("cv", { name: "Mary Doe" });
    await page.answerOwn(true);
    const next = await openPage();
    expect(next.currentKeeping()).toBe("keep");
    expect(await next.readDraft("cv")).toEqual({ name: "Mary Doe" });
  });

  it("loses nothing that is typed while the answer is being saved", async () => {
    phone.is = false;
    const page = await openPage();
    await page.writeDraft("cv", "old");
    await page.writeDraft("qr", "typed before");
    const answer = page.answerOwn(true);
    await page.writeDraft("cv", "new");
    await answer;
    const next = await openPage();
    expect(await next.readDraft("cv")).toBe("new");
    expect(await next.readDraft("qr")).toBe("typed before");
    const shared = next.answerOwn(false);
    await next.writeDraft("cv", "newest");
    await shared;
    expect(await next.readDraft("cv")).toBe("newest");
    expect(await next.readDraft("qr")).toBe("typed before");
    expect(await onDevice()).toEqual([]);
  });

  it("writes nothing at all on a shared computer, and forgets it with the page", async () => {
    phone.is = false;
    const page = await openPage();
    await page.answerOwn(false);
    await page.writeDraft("cv", { name: "Mary Doe" });
    await page.writeDocument({ id: "a" });
    expect(await page.readDocuments()).toEqual([{ id: "a" }]);
    expect(await onDevice()).toEqual([]);
    const next = await openPage();
    expect(next.currentKeeping()).toBe("ask");
    expect(await next.readDraft("cv")).toBeUndefined();
  });

  it("removes earlier saved work when a computer turns out to be shared", async () => {
    phone.is = false;
    const page = await openPage();
    await page.answerOwn(true);
    await page.writeDocument({ id: "a" });
    await page.answerOwn(false);
    expect(await onDevice()).toEqual([]);
    // The open page still has it, so nothing is lost by the answer itself.
    expect(await page.readDocuments()).toEqual([{ id: "a" }]);
  });

  it("removes it also when the browser cannot read or empty it any more", async () => {
    phone.is = false;
    const page = await openPage();
    await page.answerOwn(true);
    await page.writeDocument({ id: "a" });
    vi.spyOn(IDBObjectStore.prototype, "getAll").mockImplementation(() => {
      throw new DOMException("Broken", "UnknownError");
    });
    vi.spyOn(IDBObjectStore.prototype, "clear").mockImplementation(() => {
      throw new DOMException("Broken", "UnknownError");
    });
    await page.answerOwn(false);
    vi.restoreAllMocks();
    expect(page.currentKeeping()).toBe("memory");
    expect(localStorage).toHaveLength(0);
    expect(await onDevice()).toEqual([]);
  });

  it("clears everything, and the page starts empty", async () => {
    const page = await openPage();
    await page.writeDraft("qr", { text: "secret" });
    await page.writeDocument({ id: "a" });
    const before = page.clearCount();
    await page.clearEverything();
    expect(await onDevice()).toEqual([]);
    expect(await page.readDraft("qr")).toBeUndefined();
    expect(await page.readDocuments()).toEqual([]);
    expect(page.clearCount()).toBe(before + 1);
    // And it can be used again.
    await page.writeDraft("qr", { text: "new" });
    expect(await (await openPage()).readDraft("qr")).toEqual({ text: "new" });
  });

  it("goes on in the page when the browser refuses to save, and says so", async () => {
    const page = await openPage();
    vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    await expect(page.writeDraft("cv", { name: "Mary Doe" })).rejects.toThrow();
    expect(page.currentKeeping()).toBe("failed");
    expect(await page.readDraft("cv")).toEqual({ name: "Mary Doe" });
    expect((await page.readEverything()).drafts).toEqual({ cv: { name: "Mary Doe" } });
  });

  it("reads and removes older work on a full device, so that there is room again", async () => {
    const page = await openPage();
    await page.writeDraft("cv", "older");
    await page.writeDocument({ id: "a" });
    await page.writeDocument({ id: "b" });
    const put = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("Full", "QuotaExceededError");
    });
    await expect(page.writeDraft("qr", "new")).rejects.toThrow();
    expect(await page.readDraft("cv")).toBe("older");
    await page.removeDocument("a");
    expect(await page.readDocuments()).toEqual([{ id: "b" }]);
    await page.removeDraft("cv");
    expect(await page.readDraft("cv")).toBeUndefined();
    put.mockRestore();
    expect(await onDevice()).toEqual([{ id: "b" }]);
  });

  it("stops saving in every open tab when one says the computer is shared", async () => {
    phone.is = false;
    const first = await openPage();
    await first.answerOwn(true);
    const second = await openPage();
    await second.writeDraft("qr", "typed in the second tab");
    await first.answerOwn(false);
    await vi.waitFor(() => expect(second.currentKeeping()).toBe("memory"));
    await second.writeDraft("qr", "typed later");
    expect(await second.readDraft("qr")).toBe("typed later");
    await vi.waitFor(async () => expect(await onDevice()).toEqual([]));
  });

  it("clears the open page also where the browser cannot save", async () => {
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("Denied", "SecurityError");
    });
    const page = await openPage();
    await page.writeDraft("cv", "private");
    await page.clearEverything();
    expect(await page.readDraft("cv")).toBeUndefined();
  });

  it("works without any storage, as in some private windows", async () => {
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("Denied", "SecurityError");
    });
    const page = await openPage();
    expect(page.currentKeeping()).toBe("failed");
    await page.writeDraft("cv", 1);
    expect(await page.readDraft("cv")).toBe(1);
  });
});
