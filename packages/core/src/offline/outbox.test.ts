import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { clearOutboxes, Outbox, outboxName, type Sender, waitingRecords } from "./outbox";

const outboxes: Outbox[] = [];
function newOutbox() {
  const outbox = new Outbox(outboxName("test", crypto.randomUUID()));
  outboxes.push(outbox);
  return outbox;
}

afterEach(async () => {
  await Promise.all(outboxes.splice(0).map((o) => o.destroy()));
});

describe("Outbox (SPEC.md 10.2)", () => {
  it("keeps new records with a client UUID until they are sent", async () => {
    const outbox = newOutbox();
    const item = await outbox.enqueue("attendance", { status: "present" });
    expect(item.payload.id).toBe(item.id);
    expect(await outbox.count()).toBe(1);
  });

  it("removes items the server stored now or earlier (OFF-02)", async () => {
    const outbox = newOutbox();
    await outbox.enqueue("vitals", { pulse: 72 });
    await outbox.enqueue("vitals", { pulse: 80 });
    let calls = 0;
    const send: Sender = () => Promise.resolve(calls++ === 0 ? "created" : "exists");
    expect(await outbox.sync(send)).toEqual({ sent: 2, failed: 0 });
    expect(await outbox.count()).toBe(0);
  });

  it("keeps failed items with the error for retry or discard (OFF-03)", async () => {
    const outbox = newOutbox();
    const item = await outbox.enqueue("transactions", { amount_minor: 500 });
    const reject: Sender = () =>
      Promise.reject(new Error("Your access to this organization was suspended"));
    expect(await outbox.sync(reject)).toEqual({ sent: 0, failed: 1 });
    const [failed] = await outbox.list();
    expect(failed).toMatchObject({
      id: item.id,
      status: "failed",
      attempts: 1,
      lastError: /suspended/,
    });
    await outbox.discard(item.id);
    expect(await outbox.count()).toBe(0);
  });

  it("sends items in the order they were created and shares one run between callers", async () => {
    const outbox = newOutbox();
    const a = await outbox.enqueue("attendance", { n: 1 });
    const b = await outbox.enqueue("attendance", { n: 2 });
    const seen: string[] = [];
    const send: Sender = (item) => {
      seen.push(item.id);
      return Promise.resolve("created");
    };
    await Promise.all([outbox.sync(send), outbox.sync(send)]);
    expect(seen).toEqual([a.id, b.id]);
  });

  it("keeps the order of records saved in the same millisecond", async () => {
    const outbox = newOutbox();
    const items = await Promise.all(
      Array.from({ length: 20 }, (_, n) => outbox.enqueue("attendance", { n })),
    );
    expect((await outbox.list()).map((i) => i.id)).toEqual(items.map((i) => i.id));
  });

  it("sends what is saved during a run, and not what is discarded", async () => {
    const outbox = newOutbox();
    const first = await outbox.enqueue("check_ins", { n: 1 });
    const second = await outbox.enqueue("check_ins", { n: 2 });
    const seen: string[] = [];
    let third = "";
    const send: Sender = async (item) => {
      seen.push(item.id);
      if (item.id === first.id) {
        await outbox.discard(second.id);
        third = (await outbox.enqueue("check_ins", { n: 3 })).id;
      }
      return "created";
    };
    expect(await outbox.sync(send)).toEqual({ sent: 2, failed: 0 });
    expect(seen).toEqual([first.id, third]);
    expect(await outbox.count()).toBe(0);
  });

  it("clears every outbox of an app, or keeps the ones with unsent records", async () => {
    const app = `app${crypto.randomUUID().slice(0, 8)}`;
    const [full, empty] = [new Outbox(outboxName(app, "a")), new Outbox(outboxName(app, "b"))];
    outboxes.push(full, empty);
    await full.enqueue("check_ins", { n: 1 });
    await empty.count();
    expect(await clearOutboxes(app, true)).toBe(1);
    const again = new Outbox(outboxName(app, "a"));
    outboxes.push(again);
    expect(await again.count()).toBe(1);
    expect(await clearOutboxes(app, false)).toBe(0);
    const gone = new Outbox(outboxName(app, "a"));
    outboxes.push(gone);
    expect(await gone.count()).toBe(0);
  });

  it("deletes the user's local data on logout (OFF-04)", async () => {
    const outbox = newOutbox();
    await outbox.enqueue("attendance", { n: 1 });
    await outbox.destroy();
    const reopened = new Outbox(outbox.name);
    outboxes.push(reopened);
    expect(await reopened.count()).toBe(0);
  });

  it("finds what waits on this device, of everybody who used it, oldest first", async () => {
    const app = `shared${crypto.randomUUID()}`;
    const [one, two] = [new Outbox(outboxName(app, "one")), new Outbox(outboxName(app, "two"))];
    outboxes.push(one, two, new Outbox(outboxName(`${app}-other`, "one")));
    const a = await one.enqueue("payment", { n: 1 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const b = await two.enqueue("payment", { n: 2 });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const c = await one.enqueue("payment", { n: 3 });
    expect((await waitingRecords(app)).map((i) => i.id)).toEqual([a.id, b.id, c.id]);
    await one.sync(() => Promise.resolve("created"));
    expect((await waitingRecords(app)).map((i) => i.id)).toEqual([b.id]);
  });
});
